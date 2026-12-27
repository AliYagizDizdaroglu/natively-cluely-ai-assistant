import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { EventEmitter } from 'events';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { AudioTrackWriter, TrackStream } from './AudioTrackWriter';
import { wavHeader } from './wav';

let dir: string;
let n = 0;
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'track-')); });
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
afterEach(() => vi.restoreAllMocks());

const START = 1_000_000;
const label = { meetingId: 'M', track: 'interviewer' };
const realStream = (f: string): TrackStream => fs.createWriteStream(f) as unknown as TrackStream;
const newFile = () => path.join(dir, `t${n++}.wav`);
const tick = () => new Promise<void>((r) => setImmediate(r));

/** A chunk of `ms` milliseconds at `rate`, every sample = value (0 = keepalive silence). */
function chunk(rate: number, ms: number, value: number): Buffer {
    const samples = Math.round(rate * ms / 1000);
    const b = Buffer.alloc(samples * 2);
    for (let i = 0; i < samples; i++) b.writeInt16LE(value, i * 2);
    return b;
}
const c48 = (value: number) => chunk(48000, 20, value); // 1920 bytes, as the native module sends

function readWav(file: string): { header: Buffer; samples: Int16Array; bytes: number } {
    const b = fs.readFileSync(file);
    const data = b.subarray(44);
    const samples = new Int16Array(data.length / 2);
    for (let i = 0; i < samples.length; i++) samples[i] = data.readInt16LE(i * 2);
    return { header: b.subarray(0, 44), samples, bytes: b.length };
}
const sec = (file: string) => readWav(file).samples.length / 16000;

/** In-memory stream: queues, drains on the next macrotask, records every write size. */
class FakeStream extends EventEmitter implements TrackStream {
    writableLength = 0;
    peak = 0;
    sizes: number[] = [];
    private needDrain = false;
    private scheduled = false;
    constructor(private readonly opts: { drain?: boolean; errorAfter?: number } = {}) { super(); }
    write(b: Buffer): boolean {
        this.sizes.push(b.length);
        this.writableLength += b.length;
        this.peak = Math.max(this.peak, this.writableLength);
        if (this.opts.errorAfter !== undefined && this.sizes.length === this.opts.errorAfter) {
            this.emit('error', Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }));
        }
        if (this.opts.drain !== false && !this.scheduled) {
            this.scheduled = true;
            setImmediate(() => {
                this.scheduled = false;
                this.writableLength = 0;
                if (this.needDrain) { this.needDrain = false; this.emit('drain'); }
            });
        }
        const ok = this.writableLength < 16384;
        if (!ok) this.needDrain = true;
        return ok;
    }
    end(): void { setImmediate(() => this.emit('close')); }
}

describe('AudioTrackWriter', () => {
    it('1. exact 20 ms steps -> 160 000 data bytes, no padding, 5.0 s real', async () => {
        const f = newFile();
        const w = new AudioTrackWriter(f, START, realStream, label);
        for (let k = 1; k <= 250; k++) w.write(c48(1000), 48000, START + 20 * k);
        await w.close(5000);
        expect(readWav(f).bytes - 44).toBe(160_000);
        const s = w.stats();
        expect(s.paddedSamples).toBe(0);
        expect(s.realSamples / 16000).toBeCloseTo(5.0, 5);
    });

    it('2. silence keepalives (one zero chunk per 100 ms) -> 5 s on the timeline, no real audio', async () => {
        const f = newFile();
        const w = new AudioTrackWriter(f, START, realStream, label);
        for (let k = 1; k <= 50; k++) w.write(c48(0), 48000, START + 100 * k);
        await w.close(5000);
        expect(Math.abs(sec(f) - 5.0)).toBeLessThanOrEqual(0.02);
        expect(w.stats().realSamples).toBe(0);
    });

    it('3. stall: late non-zero chunks stay contiguous (no zero inserted)', async () => {
        const f = newFile();
        const w = new AudioTrackWriter(f, START, realStream, label);
        for (let k = 1; k <= 10; k++) w.write(c48(k), 48000, START + 20 * k);
        for (let k = 11; k <= 25; k++) w.write(c48(k), 48000, START + 200 + 500);
        await w.close(0);
        const { samples } = readWav(f);
        expect(samples.length).toBe(25 * 320);
        for (let i = 0; i < samples.length; i++) if (samples[i] !== Math.floor(i / 320) + 1) throw new Error(`sample ${i} = ${samples[i]}`);
    });

    it('4. ahead: zero chunks are dropped until the clock catches up; close lands on the elapsed time', async () => {
        const f = newFile();
        const w = new AudioTrackWriter(f, START, realStream, label);
        for (let k = 1; k <= 25; k++) w.write(c48(k), 48000, START + 300); // 500 ms of audio arrived within 300 ms
        for (let t = 400; t <= 3000; t += 100) w.write(c48(0), 48000, START + t);
        await w.close(3000);
        expect(w.stats().droppedZeroSamples).toBeGreaterThan(0);
        expect(Math.abs(sec(f) - 3.0)).toBeLessThanOrEqual(0.02);
    });

    it('5. first chunk 1.5 s in -> the 24 000 samples before it are zero', async () => {
        const f = newFile();
        const w = new AudioTrackWriter(f, START, realStream, label);
        w.write(c48(900), 48000, START + 1520); // a 20 ms chunk that began at 1.5 s
        await w.close(0);
        const { samples } = readWav(f);
        expect(samples.length).toBe(24_320);
        expect(samples.subarray(0, 24_000).every((v) => v === 0)).toBe(true);
        expect(samples[24_000]).toBe(900);
    });

    it('6. 44.1 kHz input for 5 s -> 5 s', async () => {
        const f = newFile();
        const w = new AudioTrackWriter(f, START, realStream, label);
        for (let k = 1; k <= 250; k++) w.write(chunk(44100, 20, 700), 44100, START + 20 * k);
        await w.close(5000);
        expect(Math.abs(sec(f) - 5.0)).toBeLessThanOrEqual(0.02);
    });

    it('7. capture restart: a 3 s hole after speech is padded over two writes (2 s + 1 s)', () => {
        const fake = new FakeStream();
        const w = new AudioTrackWriter('x', START, () => fake, label);
        for (let k = 1; k <= 50; k++) w.write(c48(500), 48000, START + 20 * k);
        const before = fake.sizes.length;
        w.write(c48(500), 48000, START + 1000 + 3000 + 20);
        w.write(c48(500), 48000, START + 1000 + 3000 + 40);
        const after = fake.sizes.slice(before);
        expect(after).toEqual([64_000, 640, 32_000, 640]); // 2 s pad, chunk, 1 s pad, chunk (bytes)
        expect(Math.abs(w.stats().paddedSamples / 16000 - 3.0)).toBeLessThanOrEqual(0.02);
    });

    it('8. ENOSPC: exactly one FAILED line, later writes do not throw', () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const fake = new FakeStream({ errorAfter: 5 });
        const w = new AudioTrackWriter('x', START, () => fake, label);
        for (let k = 1; k <= 20; k++) expect(() => w.write(c48(500), 48000, START + 20 * k)).not.toThrow();
        const lines = err.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('[Archive] FAILED'));
        expect(lines.length).toBe(1);
        expect(lines[0]).toContain('meeting=M step=track:interviewer');
        expect(w.stats().error).toContain('ENOSPC');
        expect(fake.sizes.length).toBe(5);
    });

    it('9. a disk that never drains fails at the 8 MiB cap, naming the backlog', () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const fake = new FakeStream({ drain: false });
        const w = new AudioTrackWriter('x', START, () => fake, label);
        const big = chunk(16000, 1000, 800); // 32 000 bytes
        for (let k = 1; k <= 400; k++) w.write(big, 16000, START + 1000 * k);
        const lines = err.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('[Archive] FAILED'));
        expect(lines.length).toBe(1);
        expect(lines[0]).toContain('step=track:');
        expect(lines[0]).toContain('backlog');
        expect(fake.writableLength).toBeLessThan(8 * 1024 * 1024 + 70_000);
    });

    it('10. header passes the field checks; stats populated', async () => {
        const f = newFile();
        const w = new AudioTrackWriter(f, START, realStream, label);
        for (let k = 1; k <= 25; k++) w.write(c48(1000), 48000, START + 20 * k);
        await w.close(500);
        const { header, bytes } = readWav(f);
        expect(header.toString('ascii', 0, 4)).toBe('RIFF');
        expect(header.readUInt32LE(4)).toBe(bytes - 8);
        expect(header.readUInt32LE(40)).toBe(bytes - 44);
        expect(header.readUInt32LE(24)).toBe(16000);
        const s = w.stats();
        expect(s.chunks).toBe(25);
        expect(s.syncMsTotal).toBeGreaterThan(0);
        expect(s.syncMsMax).toBeGreaterThan(0);
        expect(s.error).toBeNull();
    });

    it('11. close() pads an hour in 1 s slices: no FAILED, bounded backlog, no write over 64 000 bytes', async () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const fake = new FakeStream();
        const f = newFile();
        fs.writeFileSync(f, wavHeader(0)); // the fake stream writes nothing; close() still repairs the header of this file
        const w = new AudioTrackWriter(f, START, () => fake, label);
        for (let k = 1; k <= 500; k++) w.write(c48(500), 48000, START + 20 * k); // 10 s of speech
        // M1: one wait per close(), not one 'close' listener per pad slice (11 live listeners print MaxListenersExceededWarning)
        let maxClose = 0;
        const origOn = fake.on.bind(fake);
        const origOnce = fake.once.bind(fake);
        const track = () => { maxClose = Math.max(maxClose, fake.listenerCount('close')); };
        fake.on = ((e: string, cb: any) => { const r = origOn(e, cb); track(); return r; }) as any;
        fake.once = ((e: string, cb: any) => { const r = origOnce(e, cb); track(); return r; }) as any;
        await w.close(3_600_000);
        expect(maxClose).toBeLessThanOrEqual(3);
        expect(err).not.toHaveBeenCalled();
        expect(w.stats().writtenSamples / 16000).toBeCloseTo(3600, 1);
        expect(fake.peak).toBeLessThanOrEqual(8 * 1024 * 1024);
        expect(Math.max(...fake.sizes)).toBeLessThanOrEqual(64_000);
    });

    it('12. clock jump (sleep): the silence is written in slices off the write() call, never a big write, no FAILED', async () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const fake = new FakeStream();
        const w = new AudioTrackWriter('x', START, () => fake, label);
        for (let k = 1; k <= 50; k++) w.write(c48(500), 48000, START + 20 * k);
        await tick();
        const before = fake.sizes.length;
        w.write(c48(500), 48000, START + 1_200_000);
        expect(fake.sizes.length).toBe(before); // nothing is written on the audio path
        for (let i = 0; i < 100_000 && w.stats().writtenSamples < 1_200_000 * 16; i++) await tick();
        expect(w.stats().writtenSamples).toBe(1_200_000 * 16);
        expect(Math.max(...fake.sizes)).toBeLessThanOrEqual(64_000);
        expect(fake.peak).toBeLessThanOrEqual(8 * 1024 * 1024);
        expect(err).not.toHaveBeenCalled();
    });

    /** 1 s of speech, a 5 min sleep, then 100 numbered 20 ms chunks arriving while the silence is still being written. */
    const afterSleep = (w: AudioTrackWriter) => {
        for (let k = 1; k <= 50; k++) w.write(c48(500), 48000, START + 20 * k);
        for (let k = 1; k <= 100; k++) w.write(c48(k), 48000, START + 301_000 + 20 * k);
    };

    it('13. after a sleep the first speech is in one piece: exact content at its place on the timeline', async () => {
        const f = newFile();
        const w = new AudioTrackWriter(f, START, realStream, label);
        afterSleep(w);
        await w.close(303_000);
        const { samples } = readWav(f);
        expect(samples.length).toBe(303_000 * 16);
        const at = 301_000 * 16;
        expect(samples.subarray(16_000, at).every((v) => v === 0)).toBe(true);
        for (let i = 0; i < 100 * 320; i++) if (samples[at + i] !== Math.floor(i / 320) + 1) throw new Error(`sample ${at + i} = ${samples[at + i]}`);
        expect(w.stats().realSamples).toBe(150 * 320);
    });

    it('14. quit while the silence is still being written keeps the speech that was waiting', async () => {
        const f = newFile();
        const w = new AudioTrackWriter(f, START, realStream, label);
        afterSleep(w);
        await w.abandon();
        const { samples } = readWav(f);
        const tail = samples.subarray(samples.length - 100 * 320);
        for (let i = 0; i < tail.length; i++) if (tail[i] !== Math.floor(i / 320) + 1) throw new Error(`tail sample ${i} = ${tail[i]}`);
    });

    it('15. a disk error during the catch-up fails the track once and close() still returns', async () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const fake = new FakeStream({ errorAfter: 60 });
        const w = new AudioTrackWriter('x', START, () => fake, label);
        afterSleep(w);
        await w.close(303_000);
        expect(err.mock.calls.filter((c) => String(c[0]).includes('[Archive] FAILED'))).toHaveLength(1);
        expect(w.stats().error).toContain('ENOSPC');
    });

    it('16. stats carry the last capture sample rate and when real sound last arrived', () => {
        const w = new AudioTrackWriter('x', START, () => new FakeStream(), label);
        expect(w.stats().sampleRate).toBeNull();
        expect(w.lastRealAtMs).toBeNull();
        w.write(c48(5), 48000, START + 20);
        w.write(chunk(44100, 20, 0), 44100, START + 40);
        expect(w.stats().sampleRate).toBe(44100);
        expect(w.lastRealAtMs).toBe(START + 20);
        expect(w.lastAtMs).toBe(START + 40);
    });

    it('17. a second long hole among the waiting chunks keeps their order', async () => {
        const f = newFile();
        const w = new AudioTrackWriter(f, START, realStream, label);
        w.write(c48(500), 48000, START + 20);
        w.write(c48(1), 48000, START + 300_020);
        w.write(c48(2), 48000, START + 600_020);
        w.write(c48(3), 48000, START + 600_040);
        await w.close(601_000);
        const { samples } = readWav(f);
        expect(samples.length).toBe(601_000 * 16);
        expect([samples[300_000 * 16], samples[600_000 * 16], samples[600_020 * 16]]).toEqual([1, 2, 3]);
    });

    it('18. speech waiting behind a silence is capped like the disk backlog', () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const w = new AudioTrackWriter('x', START, () => new FakeStream(), label);
        w.write(c48(500), 48000, START + 20);
        const big = chunk(16000, 1000, 800);
        for (let k = 1; k <= 300; k++) w.write(big, 16000, START + 600_000 + 1000 * k);
        expect(w.stats().error).toContain('waiting behind a silence');
        expect(err).toHaveBeenCalledTimes(1);
        void w.abandon();
    });
});

describe('AudioTrackWriter.markGap', () => {
    it('pads a marked hole under 2 s at the next chunk, so what follows stays on the clock', async () => {
        const file = newFile();
        const w = new AudioTrackWriter(file, START, realStream, label);
        for (let t = 20; t <= 1000; t += 20) w.write(c48(1000), 48000, START + t);
        w.markGap();
        w.write(c48(1000), 48000, START + 2200);
        await w.close(2200);
        expect(sec(file)).toBeCloseTo(2.2, 2);
        const { samples } = readWav(file);
        expect(samples[1500 * 16]).toBe(0);
        expect(samples[2190 * 16]).not.toBe(0);
    });
});
