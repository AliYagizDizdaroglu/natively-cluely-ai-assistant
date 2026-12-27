import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { pipeline } from 'stream/promises';
import { performance } from 'perf_hooks';
import type { MeetingLifecycleListener } from '../MeetingPersistence';
import { setPromptArchiveSink, type CapturedPrompt } from '../llm/promptCapture';
import { AudioTrackWriter, TrackStream, TrackStats } from './AudioTrackWriter';
import { fixWavHeader } from './wav';
import {
    DIAG_AFTER_MS, diagLineTime, interviewFolderName, localStamp, renderInterviewJson, renderInterviewMarkdown,
} from './interviewFormat';

// Local, automatic archive of every interview the user starts: both audio tracks, the prompts sent to the answer
// model, the session debug log, the meeting's slice of verbal-diag.log, interview.md/json (export-interview format)
// and a manifest saying what is there and what is missing. Recording or archiving can fail; the meeting never does:
// every entry point is guarded, nothing is awaited on the audio or prompt path.

const CHECKPOINT_MS = 60_000;
const STATUS_MS = 2000;
// The mic sends about 9 chunks a second even in silence, so none for this long is a dead mic. The interviewer's loopback
// sends nothing at all while nothing plays: its silence says nothing, and only a known error is shown.
export const MIC_STALL_MS = 15_000;   // these two also drive the mic's restart (audio/micRecovery)
export const MIC_START_MS = 30_000;   // before the first chunk: the device is still opening
const BEHIND_BYTES = 1024 * 1024; // about 30 s of one track not on disk yet (the track itself gives up at 8 MiB)
const WHO: Record<Track, string> = { interviewer: 'the interviewer', me: 'you' };
const MIN_REAL_SEC_TO_KEEP = 30; // D10: a meeting with no lines and no answers is kept only with this much real audio
const RENAME_RETRY_MS = [200, 400, 800];
// Same cap as an audio track: 8 MiB queued means the disk has stopped (prompts are ~32 MB/h, so this is minutes of backlog).
const PROMPT_BACKLOG_MAX_BYTES = 8 * 1024 * 1024;
const DISCARD_SUFFIX = '.discard';
const MAX_NAME_SUFFIX = 99;
const PLACEHOLDER_TITLE = 'Processing...';
export const ARCHIVE_STEPS = ['wav', 'db', 'gzip', 'logs', 'diag', 'md+json', 'manifest', 'rename'] as const;
type Track = 'interviewer' | 'me';
const TRACKS: Track[] = ['interviewer', 'me'];

export type ExportRows =
    | { ok: true; meeting: any; transcripts: any[]; interactions: any[] }
    | { ok: false; reason: string };

/** What the overlay's dot shows. "recording" means sound is really arriving on both tracks, not merely "started". */
export interface ArchiveStatus { state: 'off' | 'recording' | 'silent' | 'failed'; detail: string }

export interface InterviewArchiveDeps {
    root: string;
    recording: boolean;
    modeReason: string;
    debugLogPath: string;
    diagLogPath: string;
    readMeeting(id: string): ExportRows;
    integrity(): string;
    appInfo: { commit: string; distBuiltAt: string | null };
    now(): number;
    /** The run's setup (switches, models, devices) for the manifest; read at the start, each checkpoint and the close. */
    setup?(): Record<string, unknown>;
    openStream(file: string): TrackStream;
    /** Called when status() changes. */
    onStatus?(status: ArchiveStatus): void;
    /** Test hook: called after each archive-job step; a throw aborts the job (simulates a kill). */
    onStep?(meetingId: string, step: string): void;
}

type JobResult = 'archived' | 'skipped' | 'failed';

/** Wraps an onStep throw so it propagates out of the job instead of being recorded as a step failure. */
class JobAborted extends Error {
    constructor(readonly original: unknown) { super('archive job aborted'); }
}

interface TrackMeta {
    chunks: number; wavSec: number; realSec: number; paddedSec: number; droppedZeroSec: number;
    syncMsTotal: number; syncMsMax: number; backlogMaxKB: number; sampleRate: number | null; error: string | null;
}

interface Recording {
    id: string;
    dir: string;
    meta: any; // the recording.json content
    tracks: Record<Track, AudioTrackWriter>;
    promptStream: TrackStream | null;
    promptClosed: Promise<void> | null;
    promptLines: number;
    promptSyncTotal: number;
    promptSyncMax: number;
    promptFailed: boolean;
    openedAtMs: number;
    checkpointRunning: boolean;
    checkpointFailedLogged: boolean;
    metaChain: Promise<void>;
}

/** Sums the time spent in synchronous code: reading stops across every await (I/O on the thread pool is excluded). */
class SyncMeter {
    total = 0;
    private mark = 0;
    start(): void { this.mark = performance.now(); }
    /** Adds a synchronous segment measured while the meter was stopped (inside an awaited I/O). */
    add(ms: number): void { this.total += ms; }
    stop(): void { this.total += performance.now() - this.mark; }
    async io<T>(p: Promise<T>): Promise<T> {
        this.stop();
        try { return await p; } finally { this.start(); }
    }
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const errMsg = (e: any): string => (e?.message ?? String(e));
const fmtTrackLine = (id: string, kind: 'stats' | 'closed', track: Track, t: TrackMeta): string =>
    `[Archive] track ${kind} meeting=${id} track=${track} wavSec=${t.wavSec.toFixed(2)} realSec=${t.realSec.toFixed(1)} chunks=${t.chunks} ` +
    `paddedSec=${t.paddedSec.toFixed(2)} droppedZeroSec=${t.droppedZeroSec.toFixed(2)} syncMsTotal=${t.syncMsTotal.toFixed(1)} ` +
    `syncMsMax=${t.syncMsMax.toFixed(2)} backlogMaxKB=${t.backlogMaxKB}`;

function trackMeta(s: TrackStats): TrackMeta {
    return {
        chunks: s.chunks, wavSec: s.writtenSamples / 16000, realSec: s.realSamples / 16000, paddedSec: s.paddedSamples / 16000,
        droppedZeroSec: s.droppedZeroSamples / 16000, syncMsTotal: s.syncMsTotal, syncMsMax: s.syncMsMax,
        backlogMaxKB: Math.round(s.backlogMaxBytes / 1024), sampleRate: s.sampleRate, error: s.error,
    };
}

/** Counts newlines and bytes (raw or gunzipped); the per-chunk scan is main-thread time and goes into the meter. */
async function countLines(file: string, gunzip: boolean, m: SyncMeter): Promise<{ lines: number; bytes: number }> {
    let lines = 0;
    let bytes = 0;
    const sink = async (src: AsyncIterable<Buffer>) => {
        for await (const c of src) {
            const t0 = performance.now();
            bytes += c.length;
            for (let i = c.indexOf(10); i !== -1; i = c.indexOf(10, i + 1)) lines++;
            m.add(performance.now() - t0);
        }
    };
    if (gunzip) await pipeline(fs.createReadStream(file), zlib.createGunzip(), sink);
    else await pipeline(fs.createReadStream(file), sink);
    return { lines, bytes };
}

async function exists(file: string): Promise<boolean> {
    try { await fs.promises.stat(file); return true; } catch { return false; }
}

function firstLine(file: string): string | null {
    let fd: number | null = null;
    try {
        fd = fs.openSync(file, 'r');
        const buf = Buffer.alloc(4096);
        const n = fs.readSync(fd, buf, 0, buf.length, 0);
        return buf.toString('utf8', 0, n).split(/\r?\n/)[0];
    } catch {
        return null;
    } finally {
        if (fd !== null) try { fs.closeSync(fd); } catch { /* ignore */ }
    }
}

const LOG_NAMES = ['natively_debug.log', 'natively_debug.log.1'] as const;

/**
 * At startup, BEFORE the debug log becomes .log.1: every meeting still in staging whose session wrote that log gets its own
 * copy, so a second restart before the sweep cannot delete it. Synchronous (runs before the app is up), never throws;
 * returns the lines to log once the new log exists.
 */
export function preserveCrashLogs(root: string, debugLogPath: string): string[] {
    const notes: string[] = [];
    let ids: string[] = [];
    try {
        ids = fs.readdirSync(path.join(root, '.staging'), { withFileTypes: true })
            .filter((e) => e.isDirectory() && !e.name.endsWith(DISCARD_SUFFIX)).map((e) => e.name);
    } catch { return notes; }
    for (const id of ids) {
        try {
            const dir = path.join(root, '.staging', id);
            const wanted = JSON.parse(fs.readFileSync(path.join(dir, 'recording.json'), 'utf8')).sessionHeader;
            if (!wanted) continue;
            const size = (file: string): number => { try { return fs.statSync(file).size; } catch { return -1; } };
            // Already kept (an earlier start): the same log under its rotated name adds nothing.
            const keptSize = Math.max(...LOG_NAMES.map((n) => path.join(dir, 'logs', n)).map((f) => (firstLine(f) === wanted ? size(f) : -1)));
            const current = firstLine(debugLogPath);
            const rotated = firstLine(debugLogPath + '.1');
            const copies: Array<[string, string]> = [];
            if (current === wanted) {
                copies.push([debugLogPath, LOG_NAMES[0]]);
            } else if (rotated === wanted) {
                // Rotated in-session at 10 MB: .1 is the first part, the current file (no session header) the rest.
                copies.push([debugLogPath + '.1', LOG_NAMES[1]]);
                if (current !== null && !current.startsWith('=== Natively session started')) copies.push([debugLogPath, LOG_NAMES[0]]);
            }
            if (!copies.length || keptSize >= size(copies[0][0])) continue;
            fs.mkdirSync(path.join(dir, 'logs'), { recursive: true });
            for (const [from, name] of copies) {
                const dst = path.join(dir, 'logs', name);
                fs.copyFileSync(from, dst + '.tmp');
                fs.renameSync(dst + '.tmp', dst);
            }
            notes.push(`[Archive] preserved meeting=${id} logs=${copies.map(([, n]) => n).join(',')}`);
        } catch (err) {
            notes.push(`[Archive] FAILED meeting=${id} step=preserve reason=${errMsg(err)} (meeting unaffected; staging kept)`);
        }
    }
    return notes;
}

export class InterviewArchive implements MeetingLifecycleListener {
    private open: Recording | null = null;
    private checkpointTimer: ReturnType<typeof setInterval> | null = null;
    private closing = new Map<string, Promise<void>>();
    private pending = new Set<Promise<unknown>>();
    private queueTail: Promise<void> = Promise.resolve();
    private readonly sessionHeader: string | null;
    readonly ownedThisProcess = new Set<string>();
    private readonly failedStarts = new Set<string>();
    private pendingStart: { id: string; startMs: number; splitFrom: string | null; diagOffset: number; reason: string } | null = null;
    private readonly captureErrors = new Set<Track>(); // cleared by the next chunk of that track, or the meeting's end
    private statusTimer: ReturnType<typeof setInterval> | null = null;
    private lastStatus = JSON.stringify({ state: 'off', detail: 'no meeting is being recorded' });

    constructor(private readonly deps: InterviewArchiveDeps) {
        this.sessionHeader = deps.debugLogPath ? firstLine(deps.debugLogPath) : null;
    }

    get hasCheckpointTimer(): boolean { return this.checkpointTimer !== null; }

    private stagingRoot(): string { return path.join(this.deps.root, '.staging'); }
    private stagingDir(id: string): string { return path.join(this.stagingRoot(), id); }

    private logFailed(id: string, step: string, reason: string): void {
        console.error(`[Archive] FAILED meeting=${id} step=${step} reason=${reason} (meeting unaffected; staging kept)`);
    }

    /** Resolves when the job queue is empty and every close / abandon started so far has settled. */
    async whenIdle(): Promise<void> {
        for (;;) {
            const tail = this.queueTail;
            const pend = [...this.pending];
            await Promise.all([tail, ...pend]);
            if (tail === this.queueTail && this.pending.size === 0) return;
        }
    }

    private track<T>(p: Promise<T>): Promise<T> {
        this.pending.add(p);
        const done = () => { this.pending.delete(p); };
        p.then(done, done);
        return p;
    }

    // ---------------------------------------------------------------- status

    status(): ArchiveStatus {
        if (!this.deps.recording) return { state: 'off', detail: `recording is off (${this.deps.modeReason})` };
        const r = this.open;
        if (!r) {
            return this.pendingStart
                ? { state: 'failed', detail: 'not recording: it could not start, trying again every minute' }
                : { state: 'off', detail: 'no meeting is being recorded' };
        }
        const now = this.deps.now();
        const broken: string[] = [];
        let behind = false;
        for (const t of TRACKS) {
            const w = r.tracks[t];
            if (w.stats().error !== null) broken.push(`${t === 'me' ? 'your' : 'the interviewer'} audio is not being saved`);
            else if (this.captureErrors.has(t)) broken.push(t === 'me' ? 'your microphone capture failed' : 'the interviewer audio capture failed');
            else if (t === 'me' && now - (w.lastAtMs ?? r.openedAtMs) > (w.lastAtMs === null ? MIC_START_MS : MIC_STALL_MS)) {
                broken.push('no audio arriving from your microphone');
            }
            if (w.queuedBytes > BEHIND_BYTES) behind = true;
        }
        if (behind) broken.push('the disk is not keeping up');
        if (r.promptFailed) broken.push('the prompts are not being saved');
        if (broken.length) return { state: 'failed', detail: broken.join('; ') };
        const quiet = TRACKS.filter((t) => r.tracks[t].lastRealAtMs === null).map((t) => `no sound from ${WHO[t]} yet`);
        const late = r.meta.recordingStartedAtMs
            ? ` since ${localStamp(r.meta.recordingStartedAtMs).hm} (nothing before that was recorded)` : '';
        return quiet.length
            ? { state: 'silent', detail: quiet.join('; ') + (late && `; saving only${late}`) }
            : { state: 'recording', detail: `recording both sides${late}` };
    }

    /** main.ts knows a capture failed (error, recovery given up, pipeline not started). Never throws. */
    captureError(track: Track, reason: string): void {
        if (!this.deps.recording || (!this.open && !this.pendingStart)) return;
        this.captureErrors.add(track);
        console.log(`[Archive] capture error meeting=${this.open?.id ?? this.pendingStart?.id} track=${track} reason=${reason}`);
        this.refreshStatus();
    }

    /** Tells the listener when the status changed. Never on the audio path; never throws. */
    refreshStatus(): void {
        try {
            const status = this.status();
            const key = JSON.stringify(status);
            if (key === this.lastStatus) return;
            this.lastStatus = key;
            console.log(`[Archive] state meeting=${this.open?.id ?? this.pendingStart?.id ?? '-'} state=${status.state} detail=${status.detail}`);
            this.deps.onStatus?.(status);
        } catch (err) {
            console.warn(`[Archive] WARNING status not sent: ${errMsg(err)}`);
        }
    }

    private ensureTimers(): void {
        if (!this.checkpointTimer) {
            this.checkpointTimer = setInterval(() => { void this.checkpoint(); }, CHECKPOINT_MS);
            this.checkpointTimer.unref?.();
        }
        if (!this.statusTimer) {
            this.statusTimer = setInterval(() => this.refreshStatus(), STATUS_MS);
            this.statusTimer.unref?.();
        }
    }

    /** The meeting ended: its capture errors go, and a start that never worked is not retried. */
    private meetingOver(meetingId: string): void {
        if (this.open?.id === meetingId || this.pendingStart?.id === meetingId) this.captureErrors.clear();
        if (this.pendingStart?.id !== meetingId) return;
        this.pendingStart = null;
        if (!this.open) this.stopTimerAndSink();
        this.refreshStatus();
    }

    // ---------------------------------------------------------------- recording

    started(meetingId: string, startMs: number): void {
        this.startRecording(meetingId, startMs, null);
    }

    private startRecording(id: string, startMs: number, splitFromArg: string | null): void {
        if (!this.deps.recording) return;
        const retry = this.pendingStart?.id === id ? this.pendingStart : null;
        this.pendingStart = null;
        let splitFrom = splitFromArg;
        try {
            // startAutosave is idempotent, so this should not happen; if it does, the old meeting ends here as a split.
            if (this.open) {
                const old = this.open;
                console.warn(`[Archive] WARNING started meeting=${id} while meeting=${old.id} is open: closing ${old.id} as a split`);
                this.closeAsSplit(old, id, startMs);
                splitFrom = old.id;
            }
            const dir = this.stagingDir(id);
            fs.mkdirSync(path.join(dir, 'audio'), { recursive: true });
            let diagOffset = retry?.diagOffset ?? 0;
            if (!retry) try { diagOffset = fs.statSync(this.deps.diagLogPath).size; } catch { /* no diag log yet: slice from 0 */ }
            const meta: any = {
                schema: 1, meetingId: id, startTimeMs: startMs, sessionHeader: this.sessionHeader, modeReason: this.deps.modeReason,
                appCommit: this.deps.appInfo.commit, distBuiltAt: this.deps.appInfo.distBuiltAt, diagOffset,
                splitFrom, splitTo: null, closed: false, durationMs: null, statsAsOf: null, statsAsOfMs: null,
                lastAudioAtMs: null, tracks: null, promptLines: 0, setup: this.readSetup(),
                ...(retry ? { recordingStartedAtMs: this.deps.now(), startError: retry.reason } : {}),
            };
            fs.writeFileSync(path.join(dir, 'recording.json'), JSON.stringify(meta));
            const mk = (track: Track) => new AudioTrackWriter(path.join(dir, 'audio', `${track}.wav`), startMs, this.deps.openStream, { meetingId: id, track });
            const rec: Recording = {
                id, dir, meta, tracks: { interviewer: mk('interviewer'), me: mk('me') }, promptStream: null, promptClosed: null,
                promptLines: 0, promptSyncTotal: 0, promptSyncMax: 0, promptFailed: false, openedAtMs: this.deps.now(), checkpointRunning: false,
                checkpointFailedLogged: false, metaChain: Promise.resolve(),
            };
            this.open = rec;
            this.failedStarts.delete(id);
            this.ownedThisProcess.add(id);
            setPromptArchiveSink((line) => this.capturePromptLine(line), (files, turn) => this.copyScreenshots(files, turn));
            this.ensureTimers();
            console.log(`[Archive] recording meeting=${id} dir=${dir}`);
        } catch (err) {
            this.open = null;
            setPromptArchiveSink(null);
            if (!retry) this.logFailed(id, 'start', errMsg(err)); // once, not at every retry
            this.failedStarts.add(id);
            let diagOffset = retry?.diagOffset ?? 0;
            if (!retry) try { diagOffset = fs.statSync(this.deps.diagLogPath).size; } catch { /* as above */ }
            this.pendingStart = { id, startMs, splitFrom, diagOffset, reason: retry?.reason ?? errMsg(err) };
            this.ensureTimers(); // the 60 s tick retries
        }
        this.refreshStatus();
    }

    private readSetup(): Record<string, unknown> | null {
        try { return this.deps.setup?.() ?? null; } catch (err) { return { error: errMsg(err) }; }
    }

    private stopTimerAndSink(): void {
        if (this.checkpointTimer) clearInterval(this.checkpointTimer);
        this.checkpointTimer = null;
        if (this.statusTimer) clearInterval(this.statusTimer);
        this.statusTimer = null;
        setPromptArchiveSink(null);
    }

    markGap(track: Track): void {
        this.open?.tracks[track].markGap();
    }

    writeAudio(track: Track, chunk: Buffer, sampleRate: number): void {
        if (this.captureErrors.size) this.captureErrors.delete(track);
        const r = this.open;
        if (!r) return;
        try {
            r.tracks[track].write(chunk, sampleRate, this.deps.now());
        } catch (err) {
            this.logFailed(r.id, `track:${track}`, errMsg(err));
        }
    }

    /** First prompt-capture failure of a recording: log it, stop writing, and persist it so the manifest can list it. */
    private failPrompts(r: Recording, reason: string): void {
        if (r.promptFailed) return;
        r.promptFailed = true;
        r.meta.promptFailure = reason;
        this.logFailed(r.id, 'prompts', reason);
        this.persistMeta(r).catch((): void => undefined);
    }

    capturePromptLine(line: CapturedPrompt): void {
        const r = this.open;
        if (!r || r.promptFailed) return;
        const t0 = performance.now();
        try {
            if (!r.promptStream) {
                const s = this.deps.openStream(path.join(r.dir, 'prompts.jsonl'));
                r.promptClosed = new Promise<void>((res) => s.once('close', () => res()));
                s.on('error', (err: unknown) => {
                    this.failPrompts(r, errMsg(err));
                });
                r.promptStream = s;
            }
            r.promptStream.write(JSON.stringify(line) + '\n');
            r.promptLines++;
            if (r.promptStream.writableLength > PROMPT_BACKLOG_MAX_BYTES) {
                this.failPrompts(r, `disk backlog ${r.promptStream.writableLength} bytes exceeds ${PROMPT_BACKLOG_MAX_BYTES}`);
            }
        } catch (err) {
            this.failPrompts(r, errMsg(err));
        }
        const dt = performance.now() - t0;
        r.promptSyncTotal += dt;
        if (dt > r.promptSyncMax) r.promptSyncMax = dt;
    }

    /** R1 L6: the app deletes old screenshots, so the ones an answer used are copied into the recording. Async, off the answer path. */
    copyScreenshots(files: string[], turn: number | null): void {
        const r = this.open;
        if (!r) return;
        const dir = path.join(r.dir, 'screenshots');
        for (const file of files) {
            const name = path.basename(file);
            void this.track(fs.promises.mkdir(dir, { recursive: true })
                .then(() => fs.promises.copyFile(file, path.join(dir, name)))
                .then(() => console.log(`[Archive] screenshot meeting=${r.id} turn=${turn ?? 'none'} file=${name}`),
                    (err) => this.logFailed(r.id, 'screenshot', errMsg(err))));
        }
    }

    private snapshotStats(r: Recording): { tracks: Record<Track, TrackMeta>; lastAudioAtMs: number | null } {
        const tracks = {} as Record<Track, TrackMeta>;
        let last: number | null = null;
        for (const t of TRACKS) {
            tracks[t] = trackMeta(r.tracks[t].stats());
            const at = r.tracks[t].lastAtMs;
            if (at !== null && (last === null || at > last)) last = at;
        }
        return { tracks, lastAudioAtMs: last };
    }

    private promptStatsLine(r: Recording): string {
        return `[Archive] prompt stats meeting=${r.id} lines=${r.promptLines} syncMsTotal=${r.promptSyncTotal.toFixed(1)} syncMsMax=${r.promptSyncMax.toFixed(2)}`;
    }

    /** recording.json via tmp + rename, serialised per recording so a checkpoint cannot overwrite the final write. */
    private persistMeta(r: Recording): Promise<void> {
        const run = async () => {
            const file = path.join(r.dir, 'recording.json');
            await fs.promises.writeFile(file + '.tmp', JSON.stringify(r.meta));
            await fs.promises.rename(file + '.tmp', file);
        };
        const p = r.metaChain.then(run, run);
        r.metaChain = p.then((): void => undefined, (): void => undefined);
        return p;
    }

    async checkpoint(): Promise<void> {
        const r = this.open;
        const p = this.pendingStart;
        if (!r && p) this.startRecording(p.id, p.startMs, p.splitFrom);
        if (!r || r.checkpointRunning) return;
        r.checkpointRunning = true;
        try {
            const { tracks, lastAudioAtMs } = this.snapshotStats(r);
            for (const t of TRACKS) if (tracks[t].chunks > 0) console.log(fmtTrackLine(r.id, 'stats', t, tracks[t]));
            console.log(this.promptStatsLine(r));
            const nowMs = this.deps.now();
            r.meta.statsAsOf = new Date(nowMs).toISOString();
            r.meta.statsAsOfMs = nowMs;
            r.meta.lastAudioAtMs = lastAudioAtMs;
            r.meta.tracks = tracks;
            r.meta.promptLines = r.promptLines;
            r.meta.promptSync = { syncMsTotal: r.promptSyncTotal, syncMsMax: r.promptSyncMax };
            r.meta.setup = this.readSetup();
            await this.persistMeta(r);
        } catch (err) {
            if (!r.checkpointFailedLogged) {
                r.checkpointFailedLogged = true;
                this.logFailed(r.id, 'checkpoint', errMsg(err));
            }
        } finally {
            r.checkpointRunning = false;
        }
    }

    // ---------------------------------------------------------------- lifecycle

    /** Closes the recording r (tail padded to durationMs, headers fixed, final stats written). Off the audio path. */
    private closeRecording(r: Recording, durationMs: number, splitTo: string | null): Promise<void> {
        r.meta.setup = this.readSetup(); // now, while the captures still exist
        const run = async () => {
            try {
                if (r.promptStream) r.promptStream.end();
                await Promise.all([...TRACKS.map((t) => r.tracks[t].close(durationMs)), r.promptClosed ?? Promise.resolve()]);
                const { tracks, lastAudioAtMs } = this.snapshotStats(r);
                const nowMs = this.deps.now();
                Object.assign(r.meta, {
                    closed: true, durationMs, statsAsOf: new Date(nowMs).toISOString(), statsAsOfMs: nowMs, lastAudioAtMs, tracks,
                    promptLines: r.promptLines, promptSync: { syncMsTotal: r.promptSyncTotal, syncMsMax: r.promptSyncMax },
                });
                if (splitTo) r.meta.splitTo = splitTo;
                await this.persistMeta(r);
                for (const t of TRACKS) if (tracks[t].chunks > 0) console.log(fmtTrackLine(r.id, 'closed', t, tracks[t]));
            } catch (err) {
                this.logFailed(r.id, 'close', errMsg(err));
            }
        };
        return this.track(run());
    }

    private detach(): Recording | null {
        const r = this.open;
        this.open = null;
        this.stopTimerAndSink();
        this.refreshStatus();
        return r;
    }

    private closeAsSplit(r: Recording, newId: string, newStartMs: number): void {
        const durationMs = newStartMs - r.meta.startTimeMs;
        this.detach();
        console.log(`[Archive] split meeting=${r.id} -> ${newId} at=${(durationMs / 1000).toFixed(1)}s`);
        void this.closeRecording(r, durationMs, newId);
    }

    rotated(oldMeetingId: string, newMeetingId: string, newStartMs: number): void {
        const r = this.open;
        if (!r && this.failedStarts.has(oldMeetingId)) {
            // The first half never started recording (transient mkdir failure): do not lose the second half too.
            this.pendingStart = null;
            this.startRecording(newMeetingId, newStartMs, null);
            return;
        }
        if (!r || r.id !== oldMeetingId) return;
        try {
            this.closeAsSplit(r, newMeetingId, newStartMs);
            this.startRecording(newMeetingId, newStartMs, r.id);
        } catch (err) {
            this.logFailed(oldMeetingId, 'close', errMsg(err));
        }
    }

    stopped(meetingId: string, durationMs: number): void {
        this.meetingOver(meetingId);
        const r = this.open;
        if (!r || r.id !== meetingId) return;
        try {
            this.detach();
            this.closing.set(meetingId, this.closeRecording(r, durationMs, null));
        } catch (err) {
            this.logFailed(meetingId, 'close', errMsg(err));
        }
    }

    discarded(meetingId: string): void {
        this.meetingOver(meetingId);
        const r = this.open;
        if (!r || r.id !== meetingId) return;
        try {
            this.detach();
            const run = async () => {
                if (r.promptStream) r.promptStream.end();
                await Promise.all([...TRACKS.map((t) => r.tracks[t].abandon()), r.promptClosed ?? Promise.resolve()]);
                await fs.promises.rm(r.dir, { recursive: true, force: true });
            };
            this.track(run().catch((err) => this.logFailed(meetingId, 'close', errMsg(err))));
            console.log(`[Archive] skipped meeting=${meetingId} reason=shorter than 1 s staging deleted`);
        } catch (err) {
            this.logFailed(meetingId, 'close', errMsg(err));
        }
    }

    quitting(meetingId: string): void {
        this.meetingOver(meetingId);
        const r = this.open;
        if (!r || r.id !== meetingId) return;
        try {
            this.detach();
            // Nothing here may block before-quit: end the streams, fix the headers best-effort when they close.
            if (r.promptStream) r.promptStream.end();
            for (const t of TRACKS) void this.track(r.tracks[t].abandon());
        } catch (err) {
            this.logFailed(meetingId, 'close', errMsg(err));
        }
    }

    saved(meetingId: string): void {
        const closing = this.closing.get(meetingId);
        if (!closing) return;
        this.closing.delete(meetingId);
        void this.enqueue(meetingId, async () => {
            await closing;
            return this.runJob(meetingId, 'stop');
        }, false, 'stop');
    }

    // ---------------------------------------------------------------- queue

    /**
     * One archive job at a time. An onStep abort is silent for the stop path (the queue moves on) and, for the sweep,
     * rejects with the original error. Any other escaped error is logged and counts as failed.
     */
    private enqueue(id: string, job: () => Promise<JobResult>, rejectOnAbort = false, origin: 'stop' | 'sweep' = 'sweep'): Promise<JobResult> {
        const p = this.queueTail.then(async (): Promise<JobResult> => {
            try {
                return await job();
            } catch (err) {
                if (err instanceof JobAborted) {
                    if (rejectOnAbort) throw err.original;
                    return 'failed';
                }
                this.logFailed(id, origin, errMsg(err)); // the real origin: a stop-path job is not a sweep
                return 'failed';
            }
        });
        this.queueTail = p.then((): void => undefined, (): void => undefined);
        return p;
    }

    /** Archives every staging folder this process did not create (crash, kill, quit, the Ctrl+R first half, a half-done job). */
    async sweep(): Promise<void> {
        let ids: string[] = [];
        try {
            ids = (await fs.promises.readdir(this.stagingRoot(), { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name);
        } catch { /* no staging folder: nothing to sweep */ }
        let archived = 0, skipped = 0, failed = 0, owned = 0;
        for (const id of ids) {
            if (id.endsWith(DISCARD_SUFFIX)) {
                // A skip that was killed after the atomic rename: finish deleting it.
                const r = await this.enqueue(id, () => this.removeDiscard(id), true);
                if (r === 'skipped') skipped++; else failed++;
                continue;
            }
            if (this.ownedThisProcess.has(id)) { owned++; continue; }
            // An onStep abort (test hook) rejects here with the original error and ends the sweep: that is a simulated kill.
            const r = await this.enqueue(id, () => this.runJob(id, 'sweep'), true);
            if (r === 'archived') archived++; else if (r === 'skipped') skipped++; else failed++;
        }
        console.log(`[Archive] sweep found=${ids.length} archived=${archived} skipped=${skipped} failed=${failed} owned=${owned}`);
    }

    // ---------------------------------------------------------------- archive job (R9)

    private async removeDiscard(name: string): Promise<JobResult> {
        try {
            await fs.promises.rm(path.join(this.stagingRoot(), name), { recursive: true, force: true });
            return 'skipped';
        } catch (err) {
            this.logFailed(name, 'db', `could not delete ${name}: ${errMsg(err)}`);
            return 'failed';
        }
    }

    private async afterStep(id: string, step: string): Promise<void> {
        try { this.deps.onStep?.(id, step); } catch (err) { throw new JobAborted(err); }
    }

    private async runJob(id: string, by: 'stop' | 'sweep'): Promise<JobResult> {
        const m = new SyncMeter();
        m.start();
        try {
            return await this.runJobInner(id, by, m);
        } finally {
            m.stop();
        }
    }

    private async runJobInner(id: string, by: 'stop' | 'sweep', m: SyncMeter): Promise<JobResult> {
        const dir = this.stagingDir(id);
        const failures: Array<{ step: string; reason: string }> = [];
        // expected: a known, benign condition (a killed session's unclosed recording): same manifest entry, but a plain log line, not an [ERROR] FAILED (bundle-2 R20).
        const fail = (step: string, reason: string, o: { expected?: boolean } = {}) => {
            failures.push({ step, reason });
            if (o.expected) console.log(`[Archive] note meeting=${id} step=${step} reason=${reason}`);
            else this.logFailed(id, step, reason);
        };
        const recFile = path.join(dir, 'recording.json');
        const manFile = path.join(dir, 'manifest.json');

        let rec: any;
        try {
            rec = JSON.parse(await m.io(fs.promises.readFile(recFile, 'utf8')));
            if (rec?.schema !== 1 || rec.meetingId !== id) throw new Error(`recording.json is not schema 1 for ${id}`);
        } catch (err) {
            // recording.json is only ever deleted from the FINAL folder after the rename, so a staging folder without a
            // readable one is not ours to interpret: keep it and say so.
            this.logFailed(id, 'sweep', `recording.json unreadable: ${errMsg(err)}`);
            return 'failed';
        }

        // 1. wav
        const wav = {} as Record<Track, { dataBytes: number; repaired: boolean } | null>;
        for (const t of TRACKS) {
            const f = path.join(dir, 'audio', `${t}.wav`);
            wav[t] = null;
            if (!(await m.io(exists(f)))) continue;
            try {
                wav[t] = await m.io(fixWavHeader(f));
                if (wav[t]!.repaired) console.log(`[Archive] header repaired meeting=${id} track=${t} dataBytes=${wav[t]!.dataBytes}`);
            } catch (err) {
                fail('wav', `${t}.wav: ${errMsg(err)}`);
            }
        }
        await this.afterStep(id, 'wav');

        // 2. db + content gate (D10)
        let rows: ExportRows;
        let dbThrew: string | null = null;
        try {
            rows = this.deps.readMeeting(id);
        } catch (err) {
            // A read ERROR (corrupt db) is not "no row": the content was never seen, so there is no gate and nothing is
            // deleted. Archive everything that does not need the DB now (a retry could wait for ever on a db that
            // keeps throwing, and the session log rotates away); the md says how to re-export the transcript later.
            dbThrew = errMsg(err);
            fail('db', `DB read failed for meeting ${id}: ${dbThrew}`);
            rows = { ok: false, reason: 'db read failed' };
        }
        const stats: Record<Track, TrackMeta> | null = rec.tracks ?? null; // closed: final; unclosed: last checkpoint; null: unknown
        const realSec = stats ? Math.max(stats.interviewer?.realSec ?? 0, stats.me?.realSec ?? 0) : null;
        const lines = rows.ok ? rows.transcripts.length : 0;
        const answers = rows.ok ? rows.interactions.length : 0;
        // (the repo is not strictNullChecks, so `!rows.ok` does not narrow the union)
        const rowErr: string | null = rows.ok ? null : (rows as { ok: false; reason: string }).reason;
        const unprovable = dbThrew !== null || rowErr === 'db not open' || rowErr === 'start_time not integer';
        const keep = unprovable || lines > 0 || answers > 0 || realSec === null || realSec >= MIN_REAL_SEC_TO_KEEP;
        if (!keep) {
            const detail = `0 transcript lines, 0 answers, ${(realSec ?? 0).toFixed(1)} s real audio`;
            const reason = rows.ok ? `no content (${detail})` : `no content (no DB row: ${detail})`;
            // Atomic skip: rename first (a folder is either staging or .discard, never half-deleted staging), then remove.
            const discard = dir + DISCARD_SUFFIX;
            try {
                await m.io(fs.promises.rm(discard, { recursive: true, force: true })); // a stale one from an earlier kill
                await this.renameWithRetry(dir, discard, m);
            } catch (err) {
                this.logFailed(id, 'db', `could not discard the staging folder: ${errMsg(err)}`);
                return 'failed';
            }
            console.log(`[Archive] skipped meeting=${id} reason=${reason} staging deleted`);
            await this.afterStep(id, 'discard');
            try {
                await m.io(fs.promises.rm(discard, { recursive: true, force: true }));
            } catch (err) {
                this.logFailed(id, 'db', `could not delete ${discard}: ${errMsg(err)} (the next start finishes it)`);
            }
            return 'skipped';
        }
        if (rowErr !== null && dbThrew === null) fail('db', `no DB row for meeting ${id}: ${rowErr}`);
        if (rec.promptFailure) fail('prompts', rec.promptFailure);
        if (rec.recordingStartedAtMs) {
            const lostSec = ((rec.recordingStartedAtMs - rec.startTimeMs) / 1000).toFixed(0);
            fail('start', `started late: the first ${lostSec} s were not recorded (audio and prompts): ${rec.startError}`, { expected: true });
        }
        const closed = rec.closed === true;
        let durationMs: number | null;
        if (closed) durationMs = rec.durationMs;
        else if (rec.statsAsOfMs != null) durationMs = Math.max(rec.statsAsOfMs, rec.lastAudioAtMs ?? 0) - rec.startTimeMs;
        else durationMs = null;
        if (!closed) fail('close', `recording not closed (crash, kill or quit): stats as of ${rec.statsAsOf ?? 'never'}`, { expected: true });
        await this.afterStep(id, 'db');

        // 3. gzip the prompts
        const rawFile = path.join(dir, 'prompts.jsonl');
        const gzFile = path.join(dir, 'prompts.jsonl.gz');
        let promptLines = 0;
        let rawBytes: number | null = null;
        let gzBytes: number | null = null;
        try {
            if (await m.io(exists(rawFile))) {
                const raw = await m.io(countLines(rawFile, false, m));
                await m.io(pipeline(fs.createReadStream(rawFile), zlib.createGzip(), fs.createWriteStream(gzFile + '.tmp')));
                await m.io(fs.promises.rename(gzFile + '.tmp', gzFile));
                const back = await m.io(countLines(gzFile, true, m));
                if (back.lines !== raw.lines || back.bytes !== raw.bytes) {
                    throw new Error(`prompts.jsonl.gz holds ${back.lines} lines / ${back.bytes} bytes, raw has ${raw.lines} / ${raw.bytes}; raw kept`);
                }
                await m.io(fs.promises.rm(rawFile, { force: true }));
                promptLines = back.lines;
                rawBytes = back.bytes;
            } else if (await m.io(exists(gzFile))) {
                const back = await m.io(countLines(gzFile, true, m));
                promptLines = back.lines;
                rawBytes = back.bytes;
            }
            if (await m.io(exists(gzFile))) gzBytes = (await m.io(fs.promises.stat(gzFile))).size;
        } catch (err) {
            fail('gzip', errMsg(err));
        }
        await this.afterStep(id, 'gzip');

        // 4. debug log
        const logsDir = path.join(dir, 'logs');
        let debugLog = 'not copied';
        const copiedLogs: string[] = [];
        try {
            await m.io(fs.promises.mkdir(logsDir, { recursive: true }));
            const src = by === 'stop' ? this.deps.debugLogPath : this.deps.debugLogPath + '.1';
            const wanted: string | null = rec.sessionHeader ?? null;
            const found = src && (await m.io(exists(src))) ? firstLine(src) : null;
            const copyOne = async (from: string, name: string) => {
                const dst = path.join(logsDir, name);
                await m.io(fs.promises.copyFile(from, dst + '.tmp'));
                await m.io(fs.promises.rename(dst + '.tmp', dst));
                copiedLogs.push(name);
            };
            // Preserved at a startup (preserveCrashLogs) or by an earlier run of this job: this session's log is already here.
            const kept: string[] = [];
            for (const name of LOG_NAMES) if (await m.io(exists(path.join(logsDir, name)))) kept.push(name);
            if (wanted !== null && kept.some((name) => firstLine(path.join(logsDir, name)) === wanted)) {
                copiedLogs.push(...kept);
                debugLog = 'copied';
            } else if (found === null) {
                debugLog = `natively_debug.log missing at ${src}`;
                fail('logs', debugLog);
            } else if (wanted === null || found !== wanted) {
                // Not this session's log (rotated in-session at 10 MB, or two starts since): capture anything. Copy both
                // generations under their own names and let the manifest say that the header did not match.
                const reason = `natively_debug.log is session ${found}, wanted ${wanted}`;
                fail('logs', reason);
                const cur = this.deps.debugLogPath;
                if (cur && (await m.io(exists(cur)))) await copyOne(cur, 'natively_debug.log');
                if (cur && (await m.io(exists(cur + '.1')))) await copyOne(cur + '.1', 'natively_debug.log.1');
                debugLog = `session header mismatch: copied ${copiedLogs.join(', ') || 'nothing'} (${reason})`;
            } else {
                await copyOne(src, 'natively_debug.log');
                debugLog = 'copied';
            }
        } catch (err) {
            debugLog = `not copied: ${errMsg(err)}`;
            fail('logs', errMsg(err));
        }
        await this.afterStep(id, 'logs');

        // 5. verbal-diag slice (streamed from the offset recorded at the meeting start; ceiling: the slice is held in memory,
        // ~5 MB per interview-hour)
        let sliceLines: number | null = null;
        try {
            const diagPath = this.deps.diagLogPath;
            const size = (await m.io(fs.promises.stat(diagPath))).size;
            if (size < (rec.diagOffset ?? 0)) {
                fail('diag', 'verbal-diag.log shrank since the meeting started');
            } else {
                const bound = rec.startTimeMs + (durationMs ?? 0) + DIAG_AFTER_MS;
                const kept: string[] = [];
                // Chunked by hand (not readline) so the per-chunk splitting and line scan can be timed into the meter.
                const input = fs.createReadStream(diagPath, { start: rec.diagOffset ?? 0, encoding: 'utf8' });
                let carry = '';
                let past = false;
                m.stop();
                try {
                    for await (const chunk of input as AsyncIterable<string>) {
                        const t0 = performance.now();
                        carry += chunk;
                        let nl = carry.indexOf('\n');
                        let from = 0;
                        while (nl !== -1) {
                            let line = carry.slice(from, nl);
                            if (line.endsWith('\r')) line = line.slice(0, -1);
                            const t = diagLineTime(line);
                            if (t !== null && t > bound) { past = true; break; }
                            kept.push(line);
                            from = nl + 1;
                            nl = carry.indexOf('\n', from);
                        }
                        carry = carry.slice(from);
                        m.add(performance.now() - t0);
                        if (past) break;
                    }
                } finally {
                    m.start();
                    input.destroy();
                }
                if (!past && carry !== '') {
                    const line = carry.endsWith('\r') ? carry.slice(0, -1) : carry;
                    const t = diagLineTime(line);
                    if (t === null || t <= bound) kept.push(line);
                }
                const dst = path.join(logsDir, 'verbal-diag.meeting.log');
                await m.io(fs.promises.writeFile(dst + '.tmp', kept.length ? kept.join('\n') + '\n' : ''));
                await m.io(fs.promises.rename(dst + '.tmp', dst));
                sliceLines = kept.length;
            }
        } catch (err: any) {
            if (err?.code === 'ENOENT') fail('diag', 'verbal-diag.log missing');
            else fail('diag', errMsg(err));
        }
        await this.afterStep(id, 'diag');

        // 6. md + json (no DB row: not written)
        if (rows.ok) {
            const logs = {
                copied: copiedLogs,
                missing: copiedLogs.length ? [] : ['natively_debug.log'],
                sliceLines,
            };
            const args = { meeting: rows.meeting, transcripts: rows.transcripts, interactions: rows.interactions, integrity: `${this.deps.integrity()} (at app start)`, skipped: 0, logs };
            for (const [name, render] of [['md', renderInterviewMarkdown], ['json', renderInterviewJson]] as const) {
                try {
                    const dst = path.join(dir, name === 'md' ? 'interview.md' : 'interview.json');
                    // (rendering is synchronous main-thread work; the meter is running here, so it is counted once, by itself)
                    const text = (render as (a: typeof args) => string)(args);
                    await m.io(fs.promises.writeFile(dst + '.tmp', text));
                    await m.io(fs.promises.rename(dst + '.tmp', dst));
                } catch (err) {
                    fail(name, errMsg(err));
                }
            }
        } else if (dbThrew !== null) {
            // No transcript to render: leave a notice (and the way back to the content) where interview.md would be.
            try {
                const s = localStamp(rec.startTimeMs);
                const text = [
                    `# Interview ${id} (DB unreadable)`,
                    '',
                    `- DB unreadable at archive time: ${dbThrew}; re-export the transcript later with scripts/export-interview.mjs --id ${id}`,
                    `- Start (local): ${s.date} ${s.hm}`,
                    `- Meeting id: ${id}`,
                    `- Logs copied: ${copiedLogs.length ? copiedLogs.join(', ') : 'none'}`,
                    ...(sliceLines !== null ? [`- verbal-diag.meeting.log: ${sliceLines} line(s)`] : []),
                    '',
                ].join('\n');
                const dst = path.join(dir, 'interview.md');
                await m.io(fs.promises.writeFile(dst + '.tmp', text));
                await m.io(fs.promises.rename(dst + '.tmp', dst));
            } catch (err) {
                fail('md', errMsg(err));
            }
        }
        await this.afterStep(id, 'md+json');

        // 7. manifest
        const startMs: number = rows.ok ? rows.meeting.start_time : rec.startTimeMs;
        const title: string | null = rows.ok ? rows.meeting.title ?? null : null;
        const folderBase = interviewFolderName(startMs, rows.ok ? (title === PLACEHOLDER_TITLE ? 'interview' : title) : (dbThrew !== null ? 'db-unreadable' : 'no-db-row'));
        const tracksOut: Record<string, any> = {};
        for (const t of TRACKS) {
            const w = wav[t];
            const s = stats ? stats[t] : null;
            if (!w) {
                tracksOut[t] = { file: null, error: 'no audio received' };
                fail(`track:${t}`, 'no audio received');
                continue;
            }
            if (s?.error) fail(`track:${t}`, s.error);
            tracksOut[t] = {
                file: `audio/${t}.wav`, bytes: 44 + w.dataBytes, wavSec: w.dataBytes / 32000,
                realSec: s?.realSec ?? null, chunks: s?.chunks ?? null, paddedSec: s?.paddedSec ?? null, droppedZeroSec: s?.droppedZeroSec ?? null,
                syncMsTotal: s?.syncMsTotal ?? null, syncMsMax: s?.syncMsMax ?? null, backlogMaxKB: s?.backlogMaxKB ?? null,
                headerRepaired: w.repaired, sampleRate: s?.sampleRate ?? null, error: s?.error ?? null,
            };
        }
        try {
            const files = await m.io(this.listFiles(dir));
            const manifest = {
                schema: 1, meetingId: id, title, startTimeMs: startMs,
                startedLocal: `${localStamp(startMs).date} ${localStamp(startMs).hm}`,
                durationMs, dbDurationMs: rows.ok ? rows.meeting.duration_ms ?? null : null,
                isProcessed: rows.ok ? !!rows.meeting.is_processed : null,
                archivedAt: new Date(this.deps.now()).toISOString(), archivedBy: by, modeReason: rec.modeReason,
                appCommit: rec.appCommit, distBuiltAt: rec.distBuiltAt, sessionHeader: rec.sessionHeader ?? null,
                splitFrom: rec.splitFrom ?? null, splitTo: rec.splitTo ?? null, folderBase, setup: rec.setup ?? null,
                recordingStartedAtMs: rec.recordingStartedAtMs ?? null,
                counts: { transcriptLines: dbThrew !== null ? null : lines, answers: dbThrew !== null ? null : answers, promptLines },
                statsAsOf: rec.statsAsOf ?? null, recordingClosed: closed, tracks: tracksOut,
                prompts: { rawBytes, gzBytes, syncMsTotal: rec.promptSync?.syncMsTotal ?? null, syncMsMax: rec.promptSync?.syncMsMax ?? null },
                logs: { debug: debugLog, diagSliceLines: sliceLines },
                files: files.filter((f) => f.path !== 'manifest.json' && f.path !== 'recording.json'),
                failures,
            };
            await m.io(fs.promises.writeFile(manFile + '.tmp', JSON.stringify(manifest, null, 2))); // (stringify: ~ms, inside the running meter)
            await m.io(fs.promises.rename(manFile + '.tmp', manFile));
        } catch (err) {
            fail('manifest', errMsg(err));
        }
        await this.afterStep(id, 'manifest');

        // 8. rename
        return this.finalRename(id, by, dir, folderBase, failures.length, m);
    }

    private async listFiles(dir: string): Promise<Array<{ path: string; bytes: number }>> {
        const out: Array<{ path: string; bytes: number }> = [];
        const names = (await fs.promises.readdir(dir, { recursive: true })) as string[];
        for (const n of names.sort()) {
            const st = await fs.promises.stat(path.join(dir, n));
            if (st.isFile() && !n.endsWith('.tmp')) out.push({ path: n.split(path.sep).join('/'), bytes: st.size });
        }
        return out;
    }

    /** Windows: an AV scan or the search indexer can hold a just-closed file; retry after 200, 400, 800 ms. */
    private async renameWithRetry(from: string, to: string, m: SyncMeter): Promise<void> {
        let attempt = 0;
        for (;;) {
            try {
                await m.io(fs.promises.rename(from, to));
                return;
            } catch (err: any) {
                if (!['EPERM', 'EBUSY', 'EACCES'].includes(err?.code) || attempt >= RENAME_RETRY_MS.length) throw err;
                await m.io(sleep(RENAME_RETRY_MS[attempt++]));
            }
        }
    }

    private async finalRename(id: string, by: string, dir: string, folderBase: string, failureCount: number, m: SyncMeter): Promise<JobResult> {
        try {
            for (const f of await m.io(this.listLeftoverTmp(dir))) await m.io(fs.promises.rm(path.join(dir, f), { force: true }));
            let target: string | null = null;
            for (let n = 1; n <= MAX_NAME_SUFFIX && target === null; n++) {
                const candidate = path.join(this.deps.root, n === 1 ? folderBase : `${folderBase}-${n}`);
                if (!(await m.io(exists(candidate)))) target = candidate;
            }
            if (target === null) throw new Error(`all folder names ${folderBase} .. ${folderBase}-${MAX_NAME_SUFFIX} exist`);
            await this.renameWithRetry(dir, target, m);
            // The rename succeeded: only now is recording.json (the resume state) no longer needed. A kill before this
            // line leaves one harmless extra file in the final folder.
            await m.io(fs.promises.rm(path.join(target, 'recording.json'), { force: true }));
            const files = await m.io(this.listFiles(target));
            m.stop();
            const syncMs = m.total;
            m.start();
            console.log(`[Archive] archived meeting=${id} by=${by} dir=${target} files=${files.length} bytes=${files.reduce((a, f) => a + f.bytes, 0)} failures=${failureCount} syncMs=${syncMs.toFixed(1)}`);
            await this.afterStep(id, 'rename');
            return 'archived';
        } catch (err) {
            if (err instanceof JobAborted) throw err;
            this.logFailed(id, 'rename', errMsg(err));
            return 'failed';
        }
    }

    private async listLeftoverTmp(dir: string): Promise<string[]> {
        const names = (await fs.promises.readdir(dir, { recursive: true })) as string[];
        return names.filter((n) => n.endsWith('.tmp'));
    }
}
