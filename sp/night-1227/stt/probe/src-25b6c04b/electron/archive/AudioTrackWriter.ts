import { performance } from 'perf_hooks';
import { resampleTo16kMono } from '../audio/GeminiLiveRouter';
import { wavHeader, fixWavHeader } from './wav';

// One audio track of an archived interview: 16 kHz mono 16-bit WAV on the meeting's own timeline.
// The native capture suppresses silence (one 20 ms zero keepalive per 100 ms instead of 5 frames), so plain
// concatenation would shrink every silence; the writer re-builds the timeline from arrival time. No await and no
// sync fs call on the write() path: the stream's I/O runs on libuv's pool, write() only queues.

const RATE = 16000;
// One 20 ms frame (320 samples): arrival jitter below this is ignored, not padded.
const PAD_MIN_SAMPLES = 320;
// Speech arrives every 20 ms; a 2 s hole after speech is a capture restart, not jitter (silence is keepalive zeros).
const GAP_ALWAYS_PAD_MS = 2000;
// Never allocate or queue one huge buffer for a clock step, a sleep or a dead device: at most 2 s per write() call,
// the rest is carried to later chunks.
const MAX_PAD_SAMPLES_PER_WRITE = 32_000;
const ZERO = Buffer.alloc(2 * MAX_PAD_SAMPLES_PER_WRITE); // shared, never mutated
const PAD_SLICE_BYTES = 32_000; // 1 s
// A hole this long is a sleep or a dead device, not jitter: padding it 2 s per chunk would cut the first speech after it
// into 20 ms pieces (1 h gap = the first ~36 s). The silence is written first, off the audio path, and chunks wait.
const LONG_GAP_SAMPLES = 10 * RATE;
// 8 MiB = 262 s of 16 kHz audio queued: the disk has stopped.
const BACKLOG_MAX_BYTES = 8 * 1024 * 1024;

// The part of fs.WriteStream the writer uses (so tests can inject a stream).
export interface TrackStream {
    write(chunk: Buffer | string): boolean;
    end(): unknown;
    on(event: string, cb: (...args: any[]) => void): unknown;
    once(event: string, cb: (...args: any[]) => void): unknown;
    removeListener(event: string, cb: (...args: any[]) => void): unknown;
    readonly writableLength: number;
}

export interface TrackStats {
    chunks: number;
    realSamples: number;
    paddedSamples: number;
    droppedZeroSamples: number;
    writtenSamples: number;
    syncMsTotal: number;
    syncMsMax: number;
    backlogMaxBytes: number;
    sampleRate: number | null;   // the capture's rate at the last chunk (the file itself is always 16 kHz)
    error: string | null;
}

interface Held { s: Buffer; zero: boolean; atMs: number }

export class AudioTrackWriter {
    private stream: TrackStream | null = null;
    private failed = false;
    private error: string | null = null;
    private written = 0;
    private chunks = 0;
    private realSamples = 0;
    private paddedSamples = 0;
    private droppedZeroSamples = 0;
    private syncMsTotal = 0;
    private syncMsMax = 0;
    private backlogMax = 0;
    private prevZero = false;
    private carrying = false;
    private streamClosed: Promise<void> | null = null;
    lastAtMs: number | null = null;
    lastRealAtMs: number | null = null;
    private sampleRate: number | null = null;
    private held: Held[] | null = null;   // chunks waiting behind a long silence that is still being written
    private heldBytes = 0;
    private catching: Promise<void> | null = null;

    constructor(
        private readonly file: string,
        private readonly startMs: number,
        private readonly openStream: (file: string) => TrackStream,
        private readonly label: { meetingId: string; track: string },
    ) {}

    /** Audio accepted but not on disk yet. */
    get queuedBytes(): number {
        return (this.stream?.writableLength ?? 0) + this.heldBytes;
    }

    write(chunk: Buffer, sampleRate: number, atMs: number): void {
        if (this.failed) return;
        const t0 = performance.now();
        try {
            this.writeInner(chunk, sampleRate, atMs);
        } catch (err) {
            this.fail(err);
        }
        const dt = performance.now() - t0;
        this.syncMsTotal += dt;
        if (dt > this.syncMsMax) this.syncMsMax = dt;
    }

    private writeInner(chunk: Buffer, sampleRate: number, atMs: number): void {
        const s = resampleTo16kMono(chunk, sampleRate, 1);
        let zero = true;
        for (let i = 0; i < s.length; i++) if (s[i] !== 0) { zero = false; break; }
        this.chunks++;
        this.lastAtMs = atMs;
        if (!zero) this.lastRealAtMs = atMs;
        this.sampleRate = sampleRate;
        if (this.held) {
            this.held.push({ s, zero, atMs });
            this.heldBytes += s.length;
            if (this.heldBytes > BACKLOG_MAX_BYTES) this.fail(new Error(`${this.heldBytes} bytes waiting behind a silence exceed ${BACKLOG_MAX_BYTES}`));
            return;
        }
        this.place({ s, zero, atMs });
    }

    /** The capture is about to restart: pad whatever hole the next chunk leaves, not only one over GAP_ALWAYS_PAD_MS. */
    markGap(): void {
        this.carrying = true;
    }

    /** Puts one 16 kHz chunk on the timeline. */
    private place({ s, zero, atMs }: Held): void {
        const n = s.length / 2;
        const target = Math.round((atMs - this.startMs) * 16);
        const deficit = target - this.written - n;

        // A zero chunk when the track is already ahead of the clock by at least this chunk: drop it (never a real one).
        if (zero && this.written >= target) {
            this.droppedZeroSamples += n;
            this.prevZero = true;
            return;
        }

        const first = this.stream === null;
        const stream = this.ensureStream();
        const pad = (first || this.prevZero || this.carrying) ? deficit > PAD_MIN_SAMPLES : deficit > GAP_ALWAYS_PAD_MS * 16;
        if (pad && deficit > LONG_GAP_SAMPLES) {
            this.held = [{ s, zero, atMs }];
            this.heldBytes = s.length;
            this.catching = this.catchUp(stream, deficit);
            return;
        }
        if (pad) {
            const p = Math.min(deficit, MAX_PAD_SAMPLES_PER_WRITE);
            stream.write(ZERO.subarray(0, 2 * p));
            this.written += p;
            this.paddedSamples += p;
            this.carrying = deficit - p > PAD_MIN_SAMPLES;
        } else {
            this.carrying = false;
        }
        if (n > 0) {
            stream.write(s);
            this.written += n;
            if (!zero) this.realSamples += n;
        }
        this.prevZero = zero;
        this.checkBacklog(stream);
    }

    private async catchUp(stream: TrackStream, samples: number): Promise<void> {
        try {
            await new Promise<void>((resolve) => setImmediate(resolve)); // leave the audio path first
            await this.writeSilence(stream, samples);
            const waiting = this.held ?? [];
            this.held = null;
            this.heldBytes = 0;
            for (const h of waiting) {
                if (this.failed) break;
                // another long hole among the waiting chunks starts a new catch-up; the rest wait behind it
                if (this.held) { (this.held as Held[]).push(h); this.heldBytes += h.s.length; }
                else this.place(h);
            }
        } catch (err) {
            this.fail(err);
        }
    }

    /** Writes `samples` of silence in 1 s slices, waiting for the disk between them. */
    private async writeSilence(stream: TrackStream, samples: number): Promise<void> {
        let remaining = samples * 2;
        // One listener set per call, not per slice (a listener per slice would trip MaxListeners).
        let wake: (() => void) | null = null;
        const onWake = () => { const w = wake; wake = null; w?.(); };
        stream.on('drain', onWake);
        stream.on('close', onWake);
        stream.on('error', onWake);
        try {
            while (remaining > 0 && !this.failed) {
                const bytes = Math.min(remaining, PAD_SLICE_BYTES);
                const ok = stream.write(ZERO.subarray(0, bytes));
                this.written += bytes / 2;
                this.paddedSamples += bytes / 2;
                remaining -= bytes;
                if (!ok && !this.failed) await new Promise<void>((resolve) => { wake = resolve; });
            }
        } finally {
            stream.removeListener('drain', onWake);
            stream.removeListener('close', onWake);
            stream.removeListener('error', onWake);
        }
    }

    private ensureStream(): TrackStream {
        if (this.stream) return this.stream;
        const stream = this.openStream(this.file);
        stream.on('error', (err: unknown) => this.fail(err));
        this.streamClosed = new Promise<void>((resolve) => stream.once('close', () => resolve()));
        this.stream = stream;
        stream.write(wavHeader(0));
        return stream;
    }

    private checkBacklog(stream: TrackStream): void {
        const len = stream.writableLength;
        if (len > this.backlogMax) this.backlogMax = len;
        if (len > BACKLOG_MAX_BYTES) {
            this.fail(new Error(`disk backlog ${len} bytes exceeds ${BACKLOG_MAX_BYTES}`));
        }
    }

    private fail(err: unknown): void {
        if (this.failed) return;
        this.failed = true;
        this.error = err instanceof Error ? err.message : String(err);
        console.error(`[Archive] FAILED meeting=${this.label.meetingId} step=track:${this.label.track} reason=${this.error} (meeting unaffected; staging kept)`);
    }

    /** Pads the tail to the meeting's duration, closes the file and fixes its header. Off the audio path. */
    async close(durationMs: number): Promise<void> {
        const stream = this.stream;
        if (!stream) return;
        while (this.catching) {
            const c = this.catching;
            this.catching = null;
            await c;
        }
        if (!this.failed) {
            try {
                await this.writeSilence(stream, Math.round(durationMs * RATE / 1000) - this.written);
            } catch (err) {
                this.fail(err);
            }
        }
        stream.end();
        await this.streamClosed;
        if (!this.failed) {
            try { await fixWavHeader(this.file); } catch (err) { this.fail(err); }
        }
    }

    /** Ends the stream without waiting (quit, discard). The returned promise resolves when it is closed; never rejects. */
    abandon(): Promise<void> {
        const stream = this.stream;
        if (!stream) return Promise.resolve();
        // Speech still waiting behind a silence: queue it now (its place on the timeline is lost, the audio is not).
        const waiting = this.failed ? null : this.held;
        this.held = null;
        try {
            for (const h of waiting ?? []) { stream.write(h.s); this.written += h.s.length / 2; if (!h.zero) this.realSamples += h.s.length / 2; }
        } catch { /* process is exiting */ }
        this.failed = true; // no further writes
        try { stream.end(); } catch { /* process is exiting */ }
        return (this.streamClosed ?? Promise.resolve()).then(() => fixWavHeader(this.file)).then((): void => undefined, (): void => undefined);
    }

    stats(): TrackStats {
        return {
            chunks: this.chunks,
            realSamples: this.realSamples,
            paddedSamples: this.paddedSamples,
            droppedZeroSamples: this.droppedZeroSamples,
            writtenSamples: this.written,
            syncMsTotal: this.syncMsTotal,
            syncMsMax: this.syncMsMax,
            backlogMaxBytes: this.backlogMax,
            sampleRate: this.sampleRate,
            error: this.error,
        };
    }
}
