import fs from 'fs';
import path from 'path';
import readline from 'readline';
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
const MIN_REAL_SEC_TO_KEEP = 30; // D10: a meeting with no lines and no answers is kept only with this much real audio
const RENAME_RETRY_MS = [200, 400, 800];
const MAX_NAME_SUFFIX = 99;
const PLACEHOLDER_TITLE = 'Processing...';
export const ARCHIVE_STEPS = ['wav', 'db', 'gzip', 'logs', 'diag', 'md+json', 'manifest', 'rename'] as const;
type Track = 'interviewer' | 'me';
const TRACKS: Track[] = ['interviewer', 'me'];

export type ExportRows =
    | { ok: true; meeting: any; transcripts: any[]; interactions: any[] }
    | { ok: false; reason: string };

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
    openStream(file: string): TrackStream;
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
    syncMsTotal: number; syncMsMax: number; backlogMaxKB: number; error: string | null;
}

interface Recording {
    id: string;
    dir: string;
    meta: any; // the recording.json content
    tracks: Record<Track, AudioTrackWriter>;
    promptStream: fs.WriteStream | null;
    promptClosed: Promise<void> | null;
    promptLines: number;
    promptSyncTotal: number;
    promptSyncMax: number;
    promptFailed: boolean;
    checkpointRunning: boolean;
    checkpointFailedLogged: boolean;
    metaChain: Promise<void>;
}

/** Sums the time spent in synchronous code: reading stops across every await (I/O on the thread pool is excluded). */
class SyncMeter {
    total = 0;
    private mark = 0;
    start(): void { this.mark = performance.now(); }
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
        backlogMaxKB: Math.round(s.backlogMaxBytes / 1024), error: s.error,
    };
}

async function countLines(file: string, gunzip: boolean): Promise<{ lines: number; bytes: number }> {
    let lines = 0;
    let bytes = 0;
    const sink = async (src: AsyncIterable<Buffer>) => {
        for await (const c of src) {
            bytes += c.length;
            for (let i = 0; i < c.length; i++) if (c[i] === 10) lines++;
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

export class InterviewArchive implements MeetingLifecycleListener {
    private open: Recording | null = null;
    private checkpointTimer: ReturnType<typeof setInterval> | null = null;
    private closing = new Map<string, Promise<void>>();
    private pending = new Set<Promise<unknown>>();
    private queueTail: Promise<void> = Promise.resolve();
    private readonly sessionHeader: string | null;
    readonly ownedThisProcess = new Set<string>();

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

    // ---------------------------------------------------------------- recording

    started(meetingId: string, startMs: number): void {
        this.startRecording(meetingId, startMs, null);
    }

    private startRecording(id: string, startMs: number, splitFromArg: string | null): void {
        if (!this.deps.recording) return;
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
            let diagOffset = 0;
            try { diagOffset = fs.statSync(this.deps.diagLogPath).size; } catch { /* no diag log yet: slice from 0 */ }
            const meta: any = {
                schema: 1, meetingId: id, startTimeMs: startMs, sessionHeader: this.sessionHeader, modeReason: this.deps.modeReason,
                appCommit: this.deps.appInfo.commit, distBuiltAt: this.deps.appInfo.distBuiltAt, diagOffset,
                splitFrom, splitTo: null, closed: false, durationMs: null, statsAsOf: null, statsAsOfMs: null,
                lastAudioAtMs: null, tracks: null, promptLines: 0,
            };
            fs.writeFileSync(path.join(dir, 'recording.json'), JSON.stringify(meta));
            const mk = (track: Track) => new AudioTrackWriter(path.join(dir, 'audio', `${track}.wav`), startMs, this.deps.openStream, { meetingId: id, track });
            const rec: Recording = {
                id, dir, meta, tracks: { interviewer: mk('interviewer'), me: mk('me') }, promptStream: null, promptClosed: null,
                promptLines: 0, promptSyncTotal: 0, promptSyncMax: 0, promptFailed: false, checkpointRunning: false,
                checkpointFailedLogged: false, metaChain: Promise.resolve(),
            };
            this.open = rec;
            this.ownedThisProcess.add(id);
            setPromptArchiveSink((line) => this.capturePromptLine(line));
            if (!this.checkpointTimer) {
                this.checkpointTimer = setInterval(() => { void this.checkpoint(); }, CHECKPOINT_MS);
                this.checkpointTimer.unref?.();
            }
            console.log(`[Archive] recording meeting=${id} dir=${dir}`);
        } catch (err) {
            this.open = null;
            this.stopTimerAndSink();
            this.logFailed(id, 'start', errMsg(err));
        }
    }

    private stopTimerAndSink(): void {
        if (this.checkpointTimer) clearInterval(this.checkpointTimer);
        this.checkpointTimer = null;
        setPromptArchiveSink(null);
    }

    writeAudio(track: Track, chunk: Buffer, sampleRate: number): void {
        const r = this.open;
        if (!r) return;
        try {
            r.tracks[track].write(chunk, sampleRate, this.deps.now());
        } catch (err) {
            this.logFailed(r.id, `track:${track}`, errMsg(err));
        }
    }

    capturePromptLine(line: CapturedPrompt): void {
        const r = this.open;
        if (!r || r.promptFailed) return;
        const t0 = performance.now();
        try {
            if (!r.promptStream) {
                const s = fs.createWriteStream(path.join(r.dir, 'prompts.jsonl'), { flags: 'a' });
                r.promptClosed = new Promise<void>((res) => s.once('close', () => res()));
                s.on('error', (err) => {
                    if (r.promptFailed) return;
                    r.promptFailed = true;
                    this.logFailed(r.id, 'prompts', errMsg(err));
                });
                r.promptStream = s;
            }
            r.promptStream.write(JSON.stringify(line) + '\n');
            r.promptLines++;
        } catch (err) {
            r.promptFailed = true;
            this.logFailed(r.id, 'prompts', errMsg(err));
        }
        const dt = performance.now() - t0;
        r.promptSyncTotal += dt;
        if (dt > r.promptSyncMax) r.promptSyncMax = dt;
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
        if (!r || r.id !== oldMeetingId) return;
        try {
            this.closeAsSplit(r, newMeetingId, newStartMs);
            this.startRecording(newMeetingId, newStartMs, r.id);
        } catch (err) {
            this.logFailed(oldMeetingId, 'close', errMsg(err));
        }
    }

    stopped(meetingId: string, durationMs: number): void {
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
        });
    }

    // ---------------------------------------------------------------- queue

    /**
     * One archive job at a time. An onStep abort is silent for the stop path (the queue moves on) and, for the sweep,
     * rejects with the original error. Any other escaped error is logged and counts as failed.
     */
    private enqueue(id: string, job: () => Promise<JobResult>, rejectOnAbort = false): Promise<JobResult> {
        const p = this.queueTail.then(async (): Promise<JobResult> => {
            try {
                return await job();
            } catch (err) {
                if (err instanceof JobAborted) {
                    if (rejectOnAbort) throw err.original;
                    return 'failed';
                }
                this.logFailed(id, 'sweep', errMsg(err));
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
            if (this.ownedThisProcess.has(id)) { owned++; continue; }
            // An onStep abort (test hook) rejects here with the original error and ends the sweep: that is a simulated kill.
            const r = await this.enqueue(id, () => this.runJob(id, 'sweep'), true);
            if (r === 'archived') archived++; else if (r === 'skipped') skipped++; else failed++;
        }
        console.log(`[Archive] sweep found=${ids.length} archived=${archived} skipped=${skipped} failed=${failed} owned=${owned}`);
    }

    // ---------------------------------------------------------------- archive job (R9)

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
        const fail = (step: string, reason: string) => { failures.push({ step, reason }); this.logFailed(id, step, reason); };
        const recFile = path.join(dir, 'recording.json');
        const manFile = path.join(dir, 'manifest.json');

        let rec: any;
        try {
            rec = JSON.parse(await m.io(fs.promises.readFile(recFile, 'utf8')));
            if (rec?.schema !== 1 || rec.meetingId !== id) throw new Error(`recording.json is not schema 1 for ${id}`);
        } catch (err) {
            // recording.json is deleted only right before the final rename: a manifest means "only the rename is left".
            if (await m.io(exists(manFile))) {
                try {
                    const man = JSON.parse(await m.io(fs.promises.readFile(manFile, 'utf8')));
                    return await this.finalRename(id, by, dir, man.folderBase, man.failures?.length ?? 0, m);
                } catch (err2) {
                    this.logFailed(id, 'sweep', `manifest.json unreadable: ${errMsg(err2)}`);
                    return 'failed';
                }
            }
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
        try { rows = this.deps.readMeeting(id); } catch (err) { rows = { ok: false, reason: `db read threw: ${errMsg(err)}` }; }
        const stats: Record<Track, TrackMeta> | null = rec.tracks ?? null; // closed: final; unclosed: last checkpoint; null: unknown
        const realSec = stats ? Math.max(stats.interviewer?.realSec ?? 0, stats.me?.realSec ?? 0) : null;
        const lines = rows.ok ? rows.transcripts.length : 0;
        const answers = rows.ok ? rows.interactions.length : 0;
        // (the repo is not strictNullChecks, so `!rows.ok` does not narrow the union)
        const rowErr: string | null = rows.ok ? null : (rows as { ok: false; reason: string }).reason;
        const unprovable = rowErr === 'db not open' || rowErr === 'start_time not integer';
        const keep = unprovable || lines > 0 || answers > 0 || realSec === null || realSec >= MIN_REAL_SEC_TO_KEEP;
        if (!keep) {
            const detail = `0 transcript lines, 0 answers, ${(realSec ?? 0).toFixed(1)} s real audio`;
            const reason = rows.ok ? `no content (${detail})` : `no content (no DB row: ${detail})`;
            await m.io(fs.promises.rm(dir, { recursive: true, force: true }));
            console.log(`[Archive] skipped meeting=${id} reason=${reason} staging deleted`);
            return 'skipped';
        }
        if (rowErr !== null) fail('db', `no DB row for meeting ${id}: ${rowErr}`);
        const closed = rec.closed === true;
        let durationMs: number | null;
        if (closed) durationMs = rec.durationMs;
        else if (rec.statsAsOfMs != null) durationMs = Math.max(rec.statsAsOfMs, rec.lastAudioAtMs ?? 0) - rec.startTimeMs;
        else durationMs = null;
        if (!closed) fail('close', `recording not closed (crash, kill or quit): stats as of ${rec.statsAsOf ?? 'never'}`);
        await this.afterStep(id, 'db');

        // 3. gzip the prompts
        const rawFile = path.join(dir, 'prompts.jsonl');
        const gzFile = path.join(dir, 'prompts.jsonl.gz');
        let promptLines = 0;
        let rawBytes: number | null = null;
        let gzBytes: number | null = null;
        try {
            if (await m.io(exists(rawFile))) {
                const raw = await m.io(countLines(rawFile, false));
                await m.io(pipeline(fs.createReadStream(rawFile), zlib.createGzip(), fs.createWriteStream(gzFile + '.tmp')));
                await m.io(fs.promises.rename(gzFile + '.tmp', gzFile));
                const back = await m.io(countLines(gzFile, true));
                if (back.lines !== raw.lines || back.bytes !== raw.bytes) {
                    throw new Error(`prompts.jsonl.gz holds ${back.lines} lines / ${back.bytes} bytes, raw has ${raw.lines} / ${raw.bytes}; raw kept`);
                }
                await m.io(fs.promises.rm(rawFile, { force: true }));
                promptLines = back.lines;
                rawBytes = back.bytes;
            } else if (await m.io(exists(gzFile))) {
                const back = await m.io(countLines(gzFile, true));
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
        try {
            await m.io(fs.promises.mkdir(logsDir, { recursive: true }));
            const src = by === 'stop' ? this.deps.debugLogPath : this.deps.debugLogPath + '.1';
            const wanted: string | null = rec.sessionHeader ?? null;
            const found = src && (await m.io(exists(src))) ? firstLine(src) : null;
            if (found === null) {
                debugLog = `natively_debug.log missing at ${src}`;
                fail('logs', debugLog);
            } else if (wanted === null || found !== wanted) {
                debugLog = `natively_debug.log is session ${found}, wanted ${wanted}`;
                fail('logs', debugLog);
            } else {
                const dst = path.join(logsDir, 'natively_debug.log');
                await m.io(fs.promises.copyFile(src, dst + '.tmp'));
                await m.io(fs.promises.rename(dst + '.tmp', dst));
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
                const input = fs.createReadStream(diagPath, { start: rec.diagOffset ?? 0, encoding: 'utf8' });
                const rl = readline.createInterface({ input, crlfDelay: Infinity });
                m.stop();
                try {
                    for await (const line of rl) {
                        const t = diagLineTime(line);
                        if (t !== null && t > bound) break;
                        kept.push(line);
                    }
                } finally {
                    m.start();
                    rl.close();
                    input.destroy();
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
                copied: debugLog === 'copied' ? ['natively_debug.log'] : [],
                missing: debugLog === 'copied' ? [] : ['natively_debug.log'],
                sliceLines,
            };
            const args = { meeting: rows.meeting, transcripts: rows.transcripts, interactions: rows.interactions, integrity: `${this.deps.integrity()} (at app start)`, skipped: 0, logs };
            for (const [name, render] of [['md', renderInterviewMarkdown], ['json', renderInterviewJson]] as const) {
                try {
                    const dst = path.join(dir, name === 'md' ? 'interview.md' : 'interview.json');
                    await m.io(fs.promises.writeFile(dst + '.tmp', (render as (a: typeof args) => string)(args)));
                    await m.io(fs.promises.rename(dst + '.tmp', dst));
                } catch (err) {
                    fail(name, errMsg(err));
                }
            }
        }
        await this.afterStep(id, 'md+json');

        // 7. manifest
        const startMs: number = rows.ok ? rows.meeting.start_time : rec.startTimeMs;
        const title: string | null = rows.ok ? rows.meeting.title ?? null : null;
        const folderBase = interviewFolderName(startMs, rows.ok ? (title === PLACEHOLDER_TITLE ? 'interview' : title) : 'no-db-row');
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
                headerRepaired: w.repaired, error: s?.error ?? null,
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
                splitFrom: rec.splitFrom ?? null, splitTo: rec.splitTo ?? null, folderBase,
                counts: { transcriptLines: lines, answers, promptLines },
                statsAsOf: rec.statsAsOf ?? null, recordingClosed: closed, tracks: tracksOut,
                prompts: { rawBytes, gzBytes, syncMsTotal: rec.promptSync?.syncMsTotal ?? null, syncMsMax: rec.promptSync?.syncMsMax ?? null },
                logs: { debug: debugLog, diagSliceLines: sliceLines },
                files: files.filter((f) => f.path !== 'manifest.json' && f.path !== 'recording.json'),
                failures,
            };
            await m.io(fs.promises.writeFile(manFile + '.tmp', JSON.stringify(manifest, null, 2)));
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

    private async finalRename(id: string, by: string, dir: string, folderBase: string, failureCount: number, m: SyncMeter): Promise<JobResult> {
        try {
            for (const f of await m.io(this.listLeftoverTmp(dir))) await m.io(fs.promises.rm(path.join(dir, f), { force: true }));
            await m.io(fs.promises.rm(path.join(dir, 'recording.json'), { force: true }));
            let target: string | null = null;
            for (let n = 1; n <= MAX_NAME_SUFFIX && target === null; n++) {
                const candidate = path.join(this.deps.root, n === 1 ? folderBase : `${folderBase}-${n}`);
                if (!(await m.io(exists(candidate)))) target = candidate;
            }
            if (target === null) throw new Error(`all folder names ${folderBase} .. ${folderBase}-${MAX_NAME_SUFFIX} exist`);
            let attempt = 0;
            for (;;) {
                try {
                    await m.io(fs.promises.rename(dir, target));
                    break;
                } catch (err: any) {
                    if (!['EPERM', 'EBUSY', 'EACCES'].includes(err?.code) || attempt >= RENAME_RETRY_MS.length) throw err;
                    await m.io(sleep(RENAME_RETRY_MS[attempt++]));
                }
            }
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
