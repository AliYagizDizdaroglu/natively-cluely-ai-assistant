import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import { EventEmitter } from 'events';
import { InterviewArchive, ExportRows, InterviewArchiveDeps, preserveCrashLogs, ArchiveStatus } from './InterviewArchive';
import { capturePrompt, setPromptArchiveSink } from '../llm/promptCapture';

// Everything runs in temp dirs with injected paths; real fs streams; a fake clock drives the audio timeline.
const START = new Date(2026, 10, 10, 12, 0, 0).getTime(); // local 12:00, so the folder name is stable
const iso = (offsetMs: number) => new Date(START + offsetMs).toISOString();
const tmps: string[] = [];
const mkTmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'archive-')); tmps.push(d); return d; };
afterAll(() => { for (const d of tmps) fs.rmSync(d, { recursive: true, force: true }); });

const SESSION_HEADER = '=== Natively session started 2026-11-10T10:00:00.000Z ===';

function chunk48(value: number): Buffer {
    const b = Buffer.alloc(1920);
    for (let i = 0; i < 960; i++) b.writeInt16LE(value, i * 2);
    return b;
}

function rowsFor(id: string, over: { title?: string; lines?: number; answers?: number; start?: number; durationMs?: number } = {}): ExportRows {
    const start = over.start ?? START;
    const lines = over.lines ?? 2;
    const answers = over.answers ?? 1;
    return {
        ok: true,
        meeting: { id, title: over.title ?? 'Backend Interview', start_time: start, duration_ms: over.durationMs ?? 5000, is_processed: 1 },
        transcripts: Array.from({ length: lines }, (_, i) => ({ id: i + 1, meeting_id: id, speaker: 'interviewer', content: `line ${i}`, timestamp_ms: start + 1000 * (i + 1) })),
        interactions: Array.from({ length: answers }, (_, i) => ({ id: i + 1, meeting_id: id, type: 'assist', timestamp: start + 1500 * (i + 1), user_query: `q${i}`, ai_response: `a${i}`, metadata_json: null as string | null })),
    };
}

interface Env {
    root: string;
    work: string;
    debugLog: string;
    diagLog: string;
    clock: { t: number };
    rows: Record<string, ExportRows | ((id: string) => ExportRows)>;
    defaultRows: (id: string) => ExportRows;
    make(over?: Partial<InterviewArchiveDeps>): InterviewArchive;
}

function mkEnv(): Env {
    const work = mkTmp();
    const root = path.join(work, 'interviews');
    const debugLog = path.join(work, 'natively_debug.log');
    const diagLog = path.join(work, 'verbal-diag.log');
    fs.writeFileSync(debugLog, `${SESSION_HEADER}\nsome debug line\n`);
    fs.writeFileSync(diagLog, `[${iso(-5000)}] before the meeting\n`);
    const env: Env = {
        root, work, debugLog, diagLog, clock: { t: START }, rows: {}, defaultRows: (id) => rowsFor(id),
        make(over = {}) {
            return new InterviewArchive({
                root, recording: true, modeReason: 'NATIVELY_ARCHIVE=1', debugLogPath: debugLog, diagLogPath: diagLog,
                readMeeting: (id) => { const r = env.rows[id]; return typeof r === 'function' ? r(id) : (r ?? env.defaultRows(id)); },
                integrity: () => 'ok', appInfo: { commit: 'abc123', distBuiltAt: '2026-11-10T10:00:00.000Z' },
                now: () => env.clock.t, openStream: (f) => fs.createWriteStream(f) as any, ...over,
            });
        },
    };
    return env;
}

/** Both tracks (value 1000 interviewer, 500 me), one 20 ms chunk per tick. */
function feed(a: InterviewArchive, env: Env, seconds: number, opts: { me?: boolean; interviewer?: boolean; zero?: boolean } = {}) {
    for (let k = 0; k < seconds * 50; k++) {
        env.clock.t += 20;
        if (opts.interviewer !== false) a.writeAudio('interviewer', chunk48(opts.zero ? 0 : 1000), 48000);
        if (opts.me !== false) a.writeAudio('me', chunk48(opts.zero ? 0 : 500), 48000);
    }
}
/** One zero keepalive per 100 ms, as the native silence suppression sends. */
function feedKeepalive(a: InterviewArchive, env: Env, seconds: number) {
    for (let k = 0; k < seconds * 10; k++) {
        env.clock.t += 100;
        a.writeAudio('interviewer', chunk48(0), 48000);
        a.writeAudio('me', chunk48(0), 48000);
    }
}

const listAll = (dir: string): string[] => (fs.readdirSync(dir, { recursive: true }) as string[])
    .filter((n) => fs.statSync(path.join(dir, n)).isFile()).map((n) => n.split(path.sep).join('/')).sort();
const finals = (root: string) => fs.existsSync(root) ? fs.readdirSync(root).filter((n) => n !== '.staging') : [];
const staging = (root: string) => fs.existsSync(path.join(root, '.staging')) ? fs.readdirSync(path.join(root, '.staging')) : [];

function expectWav(file: string, seconds: number, tol = 0.02) {
    const b = fs.readFileSync(file);
    expect(b.toString('ascii', 0, 4)).toBe('RIFF');
    expect(b.readUInt32LE(4)).toBe(b.length - 8);
    expect(b.toString('ascii', 8, 16)).toBe('WAVEfmt ');
    expect(b.readUInt16LE(20)).toBe(1);
    expect(b.readUInt16LE(22)).toBe(1);
    expect(b.readUInt32LE(24)).toBe(16000);
    expect(b.readUInt32LE(28)).toBe(32000);
    expect(b.readUInt16LE(32)).toBe(2);
    expect(b.readUInt16LE(34)).toBe(16);
    expect(b.toString('ascii', 36, 40)).toBe('data');
    expect(b.readUInt32LE(40)).toBe(b.length - 44);
    expect(Math.abs((b.length - 44) / 32000 - seconds)).toBeLessThanOrEqual(tol);
}

let logs: string[];
let errors: string[];
let warns: string[];
beforeEach(() => {
    logs = []; errors = []; warns = [];
    vi.spyOn(console, 'log').mockImplementation((...a) => { logs.push(a.map(String).join(' ')); });
    vi.spyOn(console, 'error').mockImplementation((...a) => { errors.push(a.map(String).join(' ')); });
    vi.spyOn(console, 'warn').mockImplementation((...a) => { warns.push(a.map(String).join(' ')); });
});
afterEach(() => { setPromptArchiveSink(null); vi.restoreAllMocks(); });

const prompt = (user: string) => capturePrompt({ model: 'm', system: 'S', user }, { env: {} as NodeJS.ProcessEnv, now: () => new Date(START + 2000) });
const manifestOf = (root: string, folder: string) => JSON.parse(fs.readFileSync(path.join(root, folder, 'manifest.json'), 'utf8'));

describe('InterviewArchive: stop path', () => {
    it('1. archives a stopped meeting into its final folder, complete and clean', async () => {
        const env = mkEnv();
        const a = env.make();
        a.started('A', START);
        fs.appendFileSync(env.diagLog, `[${iso(1000)}] answer start\ncontinued line\n[${iso(2000)}] answer end\n[${iso(5000 + 301_000)}] too late\n`);
        feed(a, env, 5);
        prompt('the user turn');
        a.stopped('A', 5000);
        a.saved('A');
        await a.whenIdle();

        expect(finals(env.root)).toEqual(['2026-11-10_1200_backend-interview']);
        expect(staging(env.root)).toEqual([]);
        const dir = path.join(env.root, '2026-11-10_1200_backend-interview');
        expect(listAll(dir)).toEqual([
            'audio/interviewer.wav', 'audio/me.wav', 'interview.json', 'interview.md', 'logs/natively_debug.log',
            'logs/verbal-diag.meeting.log', 'manifest.json', 'prompts.jsonl.gz',
        ]);
        expectWav(path.join(dir, 'audio', 'interviewer.wav'), 5);
        expectWav(path.join(dir, 'audio', 'me.wav'), 5);
        const gz = zlib.gunzipSync(fs.readFileSync(path.join(dir, 'prompts.jsonl.gz'))).toString('utf8');
        expect(gz.trim().split('\n')).toEqual([JSON.stringify({ at: iso(2000), model: 'm', system: 'S', user: 'the user turn' })]);
        const md = fs.readFileSync(path.join(dir, 'interview.md'), 'utf8');
        expect(md).toContain('- Logs copied: natively_debug.log\n');
        expect(md).toContain('- verbal-diag.meeting.log: 3 line(s)\n');
        expect(md).not.toContain('- Logs missing:');
        expect(md).toContain('- DB quick_check: ok (at app start)\n');
        expect(fs.readFileSync(path.join(dir, 'logs', 'verbal-diag.meeting.log'), 'utf8'))
            .toBe(`[${iso(1000)}] answer start\ncontinued line\n[${iso(2000)}] answer end\n`);
        const man = manifestOf(env.root, '2026-11-10_1200_backend-interview');
        expect(man.failures).toEqual([]);
        expect(man.archivedBy).toBe('stop');
        expect(man.recordingClosed).toBe(true);
        expect(man.counts).toEqual({ transcriptLines: 2, answers: 1, promptLines: 1 });
        expect(man.durationMs).toBe(5000);
        expect(man.appCommit).toBe('abc123');
        expect(man.tracks.interviewer.realSec).toBeCloseTo(5, 1);
        expect(logs.filter((l) => l.startsWith('[Archive] archived '))).toHaveLength(1);
        expect(errors).toEqual([]);
    });

    it('2. Ctrl+R: both halves recorded without loss; only the second is archived now', async () => {
        const env = mkEnv();
        const a = env.make();
        a.started('A', START);
        feed(a, env, 3);
        prompt('before the reset');
        a.rotated('A', 'B', START + 3000);
        prompt('after the reset');
        feed(a, env, 2);
        a.stopped('B', 2000);
        a.saved('B');
        await a.whenIdle();

        const folder = finals(env.root);
        expect(folder).toHaveLength(1);
        const man = manifestOf(env.root, folder[0]);
        expect(man.splitFrom).toBe('A');
        expectWav(path.join(env.root, folder[0], 'audio', 'interviewer.wav'), 2);
        expect(zlib.gunzipSync(fs.readFileSync(path.join(env.root, folder[0], 'prompts.jsonl.gz'))).toString('utf8')).toContain('after the reset');
        expect(zlib.gunzipSync(fs.readFileSync(path.join(env.root, folder[0], 'prompts.jsonl.gz'))).toString('utf8')).not.toContain('before the reset');

        const a1 = path.join(env.root, '.staging', 'A');
        const rec = JSON.parse(fs.readFileSync(path.join(a1, 'recording.json'), 'utf8'));
        expect(rec.closed).toBe(true);
        expect(rec.splitTo).toBe('B');
        expectWav(path.join(a1, 'audio', 'interviewer.wav'), 3);
        expectWav(path.join(a1, 'audio', 'me.wav'), 3);
        const aPrompts = fs.readFileSync(path.join(a1, 'prompts.jsonl'), 'utf8');
        expect(aPrompts).toContain('before the reset');
        expect(aPrompts).not.toContain('after the reset');
        expect(logs.some((l) => l === '[Archive] split meeting=A -> B at=3.0s')).toBe(true);
    });

    it('3. never overwrites: a taken name gets -2; the placeholder title becomes "interview"', async () => {
        const env = mkEnv();
        const taken = path.join(env.root, '2026-11-10_1200_backend-interview');
        fs.mkdirSync(taken, { recursive: true });
        fs.writeFileSync(path.join(taken, 'keep.txt'), 'mine');
        const before = fs.statSync(taken).mtimeMs;
        const a = env.make();
        a.started('A', START);
        feed(a, env, 2);
        a.stopped('A', 2000);
        a.saved('A');
        await a.whenIdle();
        expect(finals(env.root).sort()).toEqual(['2026-11-10_1200_backend-interview', '2026-11-10_1200_backend-interview-2']);
        expect(listAll(taken)).toEqual(['keep.txt']);
        expect(fs.statSync(taken).mtimeMs).toBe(before);

        const env2 = mkEnv();
        env2.rows.P = rowsFor('P', { title: 'Processing...' });
        const b = env2.make();
        b.started('P', START);
        feed(b, env2, 2);
        b.stopped('P', 2000);
        b.saved('P');
        await b.whenIdle();
        expect(finals(env2.root)).toEqual(['2026-11-10_1200_interview']);
    });

    it('4a. a meeting with no lines, no answers and 10 s of real audio is dropped', async () => {
        const env = mkEnv();
        env.rows.A = rowsFor('A', { lines: 0, answers: 0 });
        const a = env.make();
        a.started('A', START);
        feed(a, env, 10);
        a.stopped('A', 10_000);
        a.saved('A');
        await a.whenIdle();
        expect(finals(env.root)).toEqual([]);
        expect(staging(env.root)).toEqual([]);
        expect(logs).toContain('[Archive] skipped meeting=A reason=no content (0 transcript lines, 0 answers, 10.0 s real audio) staging deleted');
    });

    it('4b. 0 lines, 0 answers but 31 s of real audio is kept', async () => {
        const env = mkEnv();
        env.rows.A = rowsFor('A', { lines: 0, answers: 0 });
        const a = env.make();
        a.started('A', START);
        feed(a, env, 31);
        a.stopped('A', 31_000);
        a.saved('A');
        await a.whenIdle();
        const folder = finals(env.root);
        expect(folder).toHaveLength(1);
        const man = manifestOf(env.root, folder[0]);
        expect(man.failures).toEqual([]);
        expect(man.counts).toEqual({ transcriptLines: 0, answers: 0, promptLines: 0 });
    });

    it('4d. 60 s of zero keepalives only is dropped: padding and keepalives are not real audio', async () => {
        const env = mkEnv();
        env.rows.A = rowsFor('A', { lines: 0, answers: 0 });
        const a = env.make();
        a.started('A', START);
        feedKeepalive(a, env, 60);
        a.stopped('A', 60_000);
        a.saved('A');
        await a.whenIdle();
        expect(finals(env.root)).toEqual([]);
        expect(logs.some((l) => l.startsWith('[Archive] skipped meeting=A reason=no content (0 transcript lines, 0 answers, 0.0 s real audio)'))).toBe(true);
    });

    it('5. an unwritable root: one FAILED at start, nothing else throws or is created', async () => {
        const env = mkEnv();
        fs.writeFileSync(env.root, 'I am a file');
        const a = env.make();
        expect(() => a.started('A', START)).not.toThrow();
        expect(errors.filter((e) => e.includes('[Archive] FAILED') && e.includes('step=start'))).toHaveLength(1);
        expect(() => { a.writeAudio('interviewer', chunk48(1), 48000); prompt('x'); a.stopped('A', 1000); a.saved('A'); }).not.toThrow();
        await a.whenIdle();
        expect(fs.readFileSync(env.root, 'utf8')).toBe('I am a file');
        expect(errors.filter((e) => e.includes('[Archive] FAILED'))).toHaveLength(1);
    });

    it('6. a rotated session log is not copied, and the archive says so', async () => {
        const env = mkEnv();
        const a = env.make();
        a.started('A', START);
        feed(a, env, 2);
        fs.writeFileSync(env.debugLog, '=== Natively session started 2026-11-10T11:00:00.000Z ===\nnew session\n');
        a.stopped('A', 2000);
        a.saved('A');
        await a.whenIdle();
        const folder = finals(env.root)[0];
        const dir = path.join(env.root, folder);
        // M6: a mismatched log is still copied (named as it is), and the manifest says so
        expect(fs.readFileSync(path.join(dir, 'logs', 'natively_debug.log'), 'utf8')).toContain('new session');
        const md = fs.readFileSync(path.join(dir, 'interview.md'), 'utf8');
        expect(md).toContain('- Logs copied: natively_debug.log\n');
        expect(md).not.toContain('- Logs missing:');
        expect(manifestOf(env.root, folder).logs.debug).toMatch(/^session header mismatch: copied natively_debug\.log/);
        expect(manifestOf(env.root, folder).failures).toEqual([
            { step: 'logs', reason: `natively_debug.log is session === Natively session started 2026-11-10T11:00:00.000Z ===, wanted ${SESSION_HEADER}` },
        ]);
        expectWav(path.join(dir, 'audio', 'interviewer.wav'), 2);
    });

    it('7. recording:false records nothing: no staging, no timer', () => {
        const env = mkEnv();
        const a = env.make({ recording: false });
        a.started('A', START);
        a.writeAudio('interviewer', chunk48(1), 48000);
        prompt('x');
        expect(fs.existsSync(env.root)).toBe(false);
        expect(a.hasCheckpointTimer).toBe(false);
        expect(a.ownedThisProcess.size).toBe(0);
    });

    it('7b. checkpoint() logs per-track and prompt stats and rewrites recording.json atomically', async () => {
        const env = mkEnv();
        const a = env.make();
        a.started('A', START);
        feed(a, env, 61);
        prompt('p');
        await a.checkpoint();
        for (const t of ['interviewer', 'me']) {
            const line = logs.find((l) => l.startsWith(`[Archive] track stats meeting=A track=${t} `));
            expect(line).toBeDefined();
            expect(line).toMatch(/wavSec=61\.\d\d realSec=61\.0 chunks=3050 paddedSec=0\.00 droppedZeroSec=0\.00 syncMsTotal=\d+\.\d syncMsMax=\d+\.\d\d backlogMaxKB=\d+$/);
        }
        expect(logs.find((l) => l.startsWith('[Archive] prompt stats meeting=A lines=1 '))).toMatch(/syncMsTotal=\d+\.\d syncMsMax=\d+\.\d\d$/);
        const dir = path.join(env.root, '.staging', 'A');
        const rec = JSON.parse(fs.readFileSync(path.join(dir, 'recording.json'), 'utf8'));
        expect(rec.statsAsOfMs).toBe(env.clock.t);
        expect(rec.statsAsOf).toBe(new Date(env.clock.t).toISOString());
        expect(rec.lastAudioAtMs).toBe(env.clock.t);
        expect(rec.tracks.interviewer.realSec).toBeCloseTo(61, 1);
        expect(rec.tracks.interviewer.syncMsTotal).toBeGreaterThan(0);
        expect(rec.promptLines).toBe(1);
        expect(fs.existsSync(path.join(dir, 'recording.json.tmp'))).toBe(false);
        a.stopped('A', 61_000);
        await a.whenIdle();
    });
});

/** A prompts stream that never drains, to test the backlog cap. */
class StuckStream extends EventEmitter {
    writableLength = 0;
    writes = 0;
    write(b: Buffer | string): boolean { this.writes++; this.writableLength += Buffer.byteLength(b); return false; }
    end(): void { setImmediate(() => this.emit('close')); }
}

describe('InterviewArchive: fix round 1', () => {
    it('N2. a THROWING db read still archives everything but the DB content (no gate), records the failure and says how to re-export', async () => {
        const env = mkEnv();
        await crashSession(env, 'A', { audioSec: 5, checkpointAtSec: 5, prompts: 1 });
        env.rows.A = () => { throw new Error('SQLITE_CORRUPT: database disk image is malformed'); };
        nextSession(env);
        await env.make().sweep();
        expect(staging(env.root)).toEqual([]);
        expect(finals(env.root)).toEqual(['2026-11-10_1200_db-unreadable']);
        expect(logs).toContain('[Archive] sweep found=1 archived=1 skipped=0 failed=0 owned=0');
        const dir = path.join(env.root, finals(env.root)[0]);
        expect(listAll(dir)).toEqual([
            'audio/interviewer.wav', 'audio/me.wav', 'interview.md', 'logs/natively_debug.log', 'logs/verbal-diag.meeting.log', 'manifest.json', 'prompts.jsonl.gz',
        ]);
        const md = fs.readFileSync(path.join(dir, 'interview.md'), 'utf8');
        expect(md).toContain('DB unreadable at archive time: SQLITE_CORRUPT: database disk image is malformed; re-export the transcript later with scripts/export-interview.mjs --id A');
        expect(md).toContain('- Meeting id: A');
        const man = manifestOf(env.root, finals(env.root)[0]);
        expect(man.failures.find((f: any) => f.step === 'db')).toEqual({ step: 'db', reason: 'DB read failed for meeting A: SQLITE_CORRUPT: database disk image is malformed' });
        // V2 (bundle-2 R20): a real failure still logs [Archive] FAILED; only the expected crash note went quiet.
        expect(errors.some((e) => e.startsWith('[Archive] FAILED meeting=A step=db'))).toBe(true);
        expect(man.counts.promptLines).toBe(1);
        expectWav(path.join(dir, 'audio', 'interviewer.wav'), 5, 0.1);
    });

    it('N2b. a throwing read on the stop path also archives (no staging left) even with no content', async () => {
        const env = mkEnv();
        env.rows.A = () => { throw new Error('SQLITE_CORRUPT'); };
        const a = env.make();
        a.started('A', START);
        feed(a, env, 2);
        a.stopped('A', 2000);
        a.saved('A');
        await a.whenIdle();
        expect(staging(env.root)).toEqual([]);
        expect(finals(env.root)).toEqual(['2026-11-10_1200_db-unreadable']);
    });

    it('N1. the render time is counted exactly once in syncMs', async () => {
        const env = mkEnv();
        await crashSession(env, 'A', { audioSec: 5, checkpointAtSec: 5, prompts: 0 });
        let calls = 0;
        const title = { toString() { if (calls++ === 0) { const end = performance.now() + 100; while (performance.now() < end) { /* busy */ } } return 'Slow Title'; } };
        env.rows.A = { ...(rowsFor('A') as any), meeting: { id: 'A', title, start_time: START, duration_ms: 5000, is_processed: 1 } };
        nextSession(env);
        await env.make().sweep();
        const l = logs.find((x) => x.startsWith('[Archive] archived '))!;
        const syncMs = Number(/syncMs=([\d.]+)/.exec(l)![1]);
        expect(syncMs).toBeGreaterThanOrEqual(90); // the 100 ms render is counted ...
        expect(syncMs).toBeLessThan(190);          // ... once, not twice
    });

    it('N1b. syncMs grows with the diag slice (virtual clock, +1 ms per reading)', async () => {
        const run = async (bytes: number) => {
            const env = mkEnv();
            await crashSession(env, 'A', { audioSec: 5, checkpointAtSec: 5, prompts: 0 });
            const line = `[${iso(1000)}] ${'d'.repeat(1000)}\n`;
            fs.appendFileSync(env.diagLog, line.repeat(Math.ceil(bytes / line.length)));
            env.rows.A = rowsFor('A');
            nextSession(env);
            let t = 0;
            const spy = vi.spyOn(performance, 'now').mockImplementation(() => (t += 1));
            logs.length = 0;
            try { await env.make().sweep(); } finally { spy.mockRestore(); }
            return Number(/syncMs=([\d.]+)/.exec(logs.find((x) => x.startsWith('[Archive] archived '))!)![1]);
        };
        const small = await run(50_000);
        const big = await run(4_000_000);
        expect(big).toBeGreaterThan(small + 20);
    });

    it('N3. a prompt backlog failure and a prompt stream error are recorded in the manifest', async () => {
        for (const kind of ['backlog', 'error'] as const) {
            const env = mkEnv();
            const stub = new StuckStream();
            if (kind === 'error') stub.write = () => { setImmediate(() => stub.emit('error', new Error('EIO: disk gone'))); return true; };
            const a = env.make({ openStream: (f) => (f.endsWith('prompts.jsonl') ? (stub as any) : (fs.createWriteStream(f) as any)) });
            a.started('A', START);
            feed(a, env, 2);
            if (kind === 'backlog') for (let i = 0; i < 12; i++) prompt('p'.repeat(1_000_000)); else { prompt('x'); await wait(20); }
            a.stopped('A', 2000);
            a.saved('A');
            await a.whenIdle();
            const man = manifestOf(env.root, finals(env.root)[0]);
            const f = man.failures.find((x: any) => x.step === 'prompts');
            expect(f, kind).toBeDefined();
            expect(f.reason, kind).toMatch(kind === 'backlog' ? /backlog/ : /EIO/);
        }
    });

    it('N4. the discard rename is retried like the final rename (EPERM twice, then success)', async () => {
        const env = mkEnv();
        await crashSession(env, 'A', { audioSec: 5, checkpointAtSec: 5, prompts: 0, zeroTail: 56 });
        env.rows.A = { ok: false, reason: 'no row' };
        nextSession(env);
        const realRename = fs.promises.rename.bind(fs.promises);
        let blocked = 0;
        const sr = vi.spyOn(fs.promises, 'rename').mockImplementation(async (from: any, to: any) => {
            if (String(to).endsWith('.discard') && blocked++ < 2) throw Object.assign(new Error('EPERM: locked'), { code: 'EPERM' });
            return realRename(from, to);
        });
        await env.make().sweep();
        sr.mockRestore();
        expect(blocked).toBe(3);
        expect(staging(env.root)).toEqual([]);
        expect(errors.filter((e) => e.includes('[Archive] FAILED'))).toEqual([]);
    });

    it('I2a. the manifest write fails, then the rename fails: recording.json is still there and a later sweep archives', async () => {
        const env = mkEnv();
        await crashSession(env, 'A', { audioSec: 5, checkpointAtSec: 5, prompts: 0 });
        env.rows.A = rowsFor('A');
        nextSession(env);
        const realRename = fs.promises.rename.bind(fs.promises);
        const realWrite = fs.promises.writeFile.bind(fs.promises);
        const sw = vi.spyOn(fs.promises, 'writeFile').mockImplementation(async (p: any, ...rest: any[]) => {
            if (String(p).endsWith('manifest.json.tmp')) throw Object.assign(new Error('ENOSPC: no space left'), { code: 'ENOSPC' });
            return (realWrite as any)(p, ...rest);
        });
        const sr = vi.spyOn(fs.promises, 'rename').mockImplementation(async (from: any, to: any) => {
            if (String(from).endsWith(path.join('.staging', 'A'))) throw Object.assign(new Error('EXDEV: nope'), { code: 'EXDEV' });
            return realRename(from, to);
        });
        await env.make().sweep();
        sw.mockRestore(); sr.mockRestore();
        expect(errors.some((e) => e.includes('step=manifest'))).toBe(true);
        expect(errors.some((e) => e.includes('step=rename'))).toBe(true);
        expect(fs.existsSync(path.join(env.root, '.staging', 'A', 'recording.json'))).toBe(true);
        await env.make().sweep();
        expect(finals(env.root)).toHaveLength(1);
        expect(fs.existsSync(path.join(env.root, finals(env.root)[0], 'manifest.json'))).toBe(true);
        expect(staging(env.root)).toEqual([]);
    });

    it('I2b. a kill in the middle of a skip leaves a .discard folder that the next sweep removes', async () => {
        const env = mkEnv();
        await crashSession(env, 'A', { audioSec: 5, checkpointAtSec: 5, prompts: 0, zeroTail: 56 });
        env.rows.A = { ok: false, reason: 'no row' };
        nextSession(env);
        const killed = env.make({ onStep: (_id, step) => { if (step === 'discard') throw new Error('kill mid-skip'); } });
        await expect(killed.sweep()).rejects.toThrow('kill mid-skip');
        expect(staging(env.root)).toEqual(['A.discard']);
        logs.length = 0;
        await env.make().sweep();
        expect(staging(env.root)).toEqual([]);
        expect(finals(env.root)).toEqual([]);
        expect(logs).toContain('[Archive] sweep found=1 archived=0 skipped=1 failed=0 owned=0');
    });

    it('I2c. when the discard rename fails the staging folder stays, as a step=db failure', async () => {
        const env = mkEnv();
        await crashSession(env, 'A', { audioSec: 5, checkpointAtSec: 5, prompts: 0, zeroTail: 56 });
        env.rows.A = { ok: false, reason: 'no row' };
        nextSession(env);
        const realRename = fs.promises.rename.bind(fs.promises);
        const sr = vi.spyOn(fs.promises, 'rename').mockImplementation(async (from: any, to: any) => {
            if (String(to).endsWith('.discard')) throw Object.assign(new Error('EPERM: locked'), { code: 'EPERM' });
            return realRename(from, to);
        });
        await env.make().sweep();
        sr.mockRestore();
        expect(staging(env.root)).toEqual(['A']);
        expect(errors.some((e) => e.includes('step=db') && e.includes('EPERM'))).toBe(true);
    });

    it('I3. syncMs counts the prompt scans: it grows with the size of the prompts (virtual clock, +1 ms per reading)', async () => {
        const run = async (bytes: number) => {
            const env = mkEnv();
            await crashSession(env, 'A', { audioSec: 5, checkpointAtSec: 5, prompts: 0 });
            const line = JSON.stringify({ at: 'x', model: 'm', system: 's', user: 'u'.repeat(1000) }) + '\n';
            fs.writeFileSync(path.join(env.root, '.staging', 'A', 'prompts.jsonl'), line.repeat(Math.ceil(bytes / line.length)));
            env.rows.A = rowsFor('A');
            nextSession(env);
            let t = 0;
            const spy = vi.spyOn(performance, 'now').mockImplementation(() => (t += 1));
            logs.length = 0;
            try { await env.make().sweep(); } finally { spy.mockRestore(); }
            const l = logs.find((x) => x.startsWith('[Archive] archived '))!;
            return Number(/syncMs=([\d.]+)/.exec(l)![1]);
        };
        const small = await run(50_000);
        const big = await run(4_000_000);
        expect(big).toBeGreaterThan(small + 20);
    });

    it('M2. the prompt stream fails loudly at the backlog cap and stops writing', () => {
        const env = mkEnv();
        const stuck = new StuckStream();
        const a = env.make({ openStream: (f) => (f.endsWith('prompts.jsonl') ? (stuck as any) : (fs.createWriteStream(f) as any)) });
        a.started('A', START);
        for (let i = 0; i < 14; i++) prompt('p'.repeat(1_000_000));
        const failed = errors.filter((e) => e.includes('step=prompts'));
        expect(failed).toHaveLength(1);
        expect(failed[0]).toContain('backlog');
        expect(stuck.writes).toBeLessThanOrEqual(9);
        a.quitting('A');
    });

    it('M4. Ctrl+R after a failed start records the second half', async () => {
        const env = mkEnv();
        fs.writeFileSync(env.root, 'file in the way');
        const a = env.make();
        a.started('A', START);
        expect(errors.filter((e) => e.includes('step=start'))).toHaveLength(1);
        fs.rmSync(env.root);
        a.rotated('A', 'B', START + 1000);
        expect(staging(env.root)).toEqual(['B']);
        expect(logs.some((l) => l.startsWith('[Archive] recording meeting=B'))).toBe(true);
        a.quitting('B');
        await a.whenIdle();
    });

    it('M5. an escaped error on the stop path is labelled step=stop', async () => {
        const env = mkEnv();
        env.rows.A = { ok: true, meeting: { id: 'A', title: 't', start_time: START, duration_ms: 1000, is_processed: 1 }, transcripts: null as any, interactions: [] };
        const a = env.make();
        a.started('A', START);
        feed(a, env, 2);
        a.stopped('A', 2000);
        a.saved('A');
        await a.whenIdle();
        expect(errors.some((e) => e.includes('step=stop') && e.includes('FAILED meeting=A'))).toBe(true);
        expect(errors.some((e) => e.includes('step=sweep'))).toBe(false);
    });

    it('M6. a session-header mismatch copies both natively_debug.log and .log.1 and says so', async () => {
        const env = mkEnv();
        const a = env.make();
        a.started('A', START);
        feed(a, env, 2);
        fs.writeFileSync(env.debugLog + '.1', `${SESSION_HEADER}\nhead of the session\n`);
        fs.writeFileSync(env.debugLog, '=== Natively session started 2026-11-10T11:00:00.000Z ===\ntail\n');
        a.stopped('A', 2000);
        a.saved('A');
        await a.whenIdle();
        const folder = finals(env.root)[0];
        const dir = path.join(env.root, folder);
        expect(fs.readFileSync(path.join(dir, 'logs', 'natively_debug.log'), 'utf8')).toContain('tail');
        expect(fs.readFileSync(path.join(dir, 'logs', 'natively_debug.log.1'), 'utf8')).toContain('head of the session');
        expect(fs.readFileSync(path.join(dir, 'interview.md'), 'utf8')).toContain('- Logs copied: natively_debug.log, natively_debug.log.1\n');
        expect(manifestOf(env.root, folder).logs.debug).toContain('natively_debug.log.1');
    });
});

describe('InterviewArchive: discard and a shrunk diag log', () => {
    it('discarded() abandons the tracks and deletes the staging folder', async () => {
        const env = mkEnv();
        const a = env.make();
        a.started('A', START);
        feed(a, env, 1);
        prompt('p');
        a.discarded('A');
        await a.whenIdle();
        expect(staging(env.root)).toEqual([]);
        expect(finals(env.root)).toEqual([]);
        expect(logs).toContain('[Archive] skipped meeting=A reason=shorter than 1 s staging deleted');
        expect(a.hasCheckpointTimer).toBe(false);
        expect(errors).toEqual([]);
    });

    it('a verbal-diag.log that shrank since the meeting started is reported, the rest of the archive is complete', async () => {
        const env = mkEnv();
        const a = env.make();
        a.started('A', START);
        feed(a, env, 2);
        fs.writeFileSync(env.diagLog, '');
        a.stopped('A', 2000);
        a.saved('A');
        await a.whenIdle();
        const man = manifestOf(env.root, finals(env.root)[0]);
        expect(man.failures).toEqual([{ step: 'diag', reason: 'verbal-diag.log shrank since the meeting started' }]);
        expect(man.logs.diagSliceLines).toBeNull();
    });
});

describe('InterviewArchive: ids that are not ours, two meetings, quit, double start', () => {
    it('14. lifecycle events for an unknown id are ignored silently', async () => {
        const env = mkEnv();
        const a = env.make();
        a.started('A', START);
        const before = { logs: logs.length, errors: errors.length, warns: warns.length, staging: staging(env.root) };
        expect(() => {
            a.stopped('X', 1000); a.saved('X'); a.discarded('X'); a.quitting('X'); a.rotated('X', 'Y', START + 1000);
        }).not.toThrow();
        expect({ logs: logs.length, errors: errors.length, warns: warns.length, staging: staging(env.root) }).toEqual(before);
        feed(a, env, 3);
        a.stopped('A', 3000);
        a.saved('A');
        await a.whenIdle();
        expect(finals(env.root)).toHaveLength(1);
    });

    it('15. a meeting recording while the previous one archives: nothing crosses over', async () => {
        const env = mkEnv();
        env.rows.B = rowsFor('B', { title: 'Second', start: START + 10_000 });
        const a = env.make();
        a.started('A', START);
        feed(a, env, 3);
        prompt('prompt of A');
        a.stopped('A', 3000);
        a.started('B', START + 10_000);
        a.saved('A');
        env.clock.t = START + 10_000;
        feed(a, env, 2, { me: false });
        prompt('prompt of B');
        a.stopped('B', 2000);
        a.saved('B');
        await a.whenIdle();

        expect(a.ownedThisProcess).toEqual(new Set(['A', 'B']));
        const names = finals(env.root).sort();
        expect(names).toHaveLength(2);
        const dirA = path.join(env.root, names.find((n) => n.includes('backend'))!);
        const dirB = path.join(env.root, names.find((n) => n.includes('second'))!);
        expectWav(path.join(dirA, 'audio', 'interviewer.wav'), 3);
        const pA = zlib.gunzipSync(fs.readFileSync(path.join(dirA, 'prompts.jsonl.gz'))).toString('utf8');
        expect(pA).toContain('prompt of A');
        expect(pA).not.toContain('prompt of B');
        expectWav(path.join(dirB, 'audio', 'interviewer.wav'), 2);
        expect(zlib.gunzipSync(fs.readFileSync(path.join(dirB, 'prompts.jsonl.gz'))).toString('utf8')).toContain('prompt of B');
        expect(fs.existsSync(path.join(dirB, 'audio', 'me.wav'))).toBe(false);
    });

    it('16. quit returns at once, stops the sink and the timer, keeps staging and repairs the headers', async () => {
        const env = mkEnv();
        const a = env.make();
        a.started('A', START);
        feed(a, env, 61);
        await a.checkpoint();
        prompt('before quit');
        const statsLines = logs.filter((l) => l.includes('track stats')).length;
        const ret = a.quitting('A');
        expect(ret).toBeUndefined();
        expect(a.hasCheckpointTimer).toBe(false);
        prompt('after quit');
        a.writeAudio('interviewer', chunk48(1), 48000);
        await a.whenIdle();
        const dir = path.join(env.root, '.staging', 'A');
        expect(fs.readFileSync(path.join(dir, 'prompts.jsonl'), 'utf8').trim().split('\n')).toHaveLength(1);
        expect(JSON.parse(fs.readFileSync(path.join(dir, 'recording.json'), 'utf8')).closed).toBe(false);
        expectWav(path.join(dir, 'audio', 'interviewer.wav'), 61);
        expectWav(path.join(dir, 'audio', 'me.wav'), 61);
        expect(logs.filter((l) => l.includes('track stats')).length).toBe(statsLines);
        expect(finals(env.root)).toEqual([]);
    });

    it('17. a second started() while one is open closes the first as a split, with a warning', async () => {
        const env = mkEnv();
        const a = env.make();
        a.started('A', START);
        feed(a, env, 2);
        a.started('B', env.clock.t);
        expect(warns).toEqual(['[Archive] WARNING started meeting=B while meeting=A is open: closing A as a split']);
        feed(a, env, 1);
        await a.whenIdle();
        const dir = path.join(env.root, '.staging', 'A');
        const rec = JSON.parse(fs.readFileSync(path.join(dir, 'recording.json'), 'utf8'));
        expect(rec.splitTo).toBe('B');
        expect(rec.closed).toBe(true);
        expectWav(path.join(dir, 'audio', 'interviewer.wav'), 2);
        expect(JSON.parse(fs.readFileSync(path.join(env.root, '.staging', 'B', 'recording.json'), 'utf8')).splitFrom).toBe('A');
        expect(errors).toEqual([]);
        a.stopped('B', 1000);
        await a.whenIdle();
    });
});

// ------------------------------------------------------------------ crash recovery and the startup sweep

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const H1 = '=== Natively session started 2026-11-10T09:00:00.000Z ===';
const H2 = '=== Natively session started 2026-11-10T13:00:00.000Z ===';

/** Instance 1 of a crashed session: records, then "dies" (its streams are destroyed, nothing is closed or repaired). */
async function crashSession(env: Env, id: string, o: { audioSec?: number; checkpointAtSec?: number | null; prompts?: number; zeroTail?: number } = {}) {
    const streams: any[] = [];
    const a1 = env.make({ openStream: (f) => { const s = fs.createWriteStream(f); streams.push(s); return s as any; } });
    a1.started(id, START);
    const audioSec = o.audioSec ?? 70;
    const cp = o.checkpointAtSec === undefined ? 61 : o.checkpointAtSec;
    feed(a1, env, cp ?? audioSec);
    for (let i = 0; i < (o.prompts ?? 2); i++) prompt(`prompt ${i}`);
    if (cp !== null) await a1.checkpoint();
    if (cp !== null && audioSec > cp) feed(a1, env, audioSec - cp);
    if (o.zeroTail) { feedKeepalive(a1, env, o.zeroTail); }
    if (cp !== null) { env.clock.t += 500; await a1.checkpoint(); }
    await wait(150); // the OS has the bytes; a kill loses nothing already written
    for (const s of streams) s.destroy();
    await wait(50);
    setPromptArchiveSink(null);
    return a1;
}

/** The new app session: its own log first, the crashed one's log as .1. */
function nextSession(env: Env) {
    fs.copyFileSync(env.debugLog, env.debugLog + '.1');
    fs.writeFileSync(env.debugLog, `${H2}\nnew session\n`);
}

describe('InterviewArchive: sweep', () => {
    it('8. a crash is archived by the next start: headers repaired, duration from the last audio write', async () => {
        const env = mkEnv();
        fs.writeFileSync(env.debugLog, `${H1}\ncrashed session line\n`);
        env.rows.A = rowsFor('A', { durationMs: 61_000 });
        // Instance 1 (reads H1): last chunk at +70 s, checkpoints at +61 s and +70.5 s, then dies. Its diag lines follow the offset.
        const streams: any[] = [];
        const c = env.make({ openStream: (f) => { const s = fs.createWriteStream(f); streams.push(s); return s as any; } });
        c.started('A', START);
        fs.appendFileSync(env.diagLog, `[${iso(1000)}] early\n[${iso(70_500 + 299_000)}] kept\n[${iso(70_500 + 301_000)}] not kept\n[${iso(70_500 + 400_000)}] never read\n`);
        feed(c, env, 61);
        prompt('p0'); prompt('p1');
        await c.checkpoint();
        feed(c, env, 9);
        env.clock.t += 500;
        await c.checkpoint();
        await wait(150);
        for (const s of streams) s.destroy();
        await wait(50);
        setPromptArchiveSink(null);
        nextSession(env);
        const a2 = env.make();
        await a2.sweep();

        expect(logs).toContain('[Archive] sweep found=1 archived=1 skipped=0 failed=0 owned=0');
        expect(logs.filter((l) => l.startsWith('[Archive] header repaired meeting=A track='))).toHaveLength(2);
        const folder = finals(env.root);
        expect(folder).toEqual(['2026-11-10_1200_backend-interview']);
        const dir = path.join(env.root, folder[0]);
        const man = manifestOf(env.root, folder[0]);
        expect(man.archivedBy).toBe('sweep');
        expect(man.recordingClosed).toBe(false);
        expect(man.durationMs).toBe(70_500);
        expect(man.dbDurationMs).toBe(61_000);
        expect(man.tracks.interviewer.headerRepaired).toBe(true);
        expect(man.tracks.me.headerRepaired).toBe(true);
        // V1 (bundle-2 R20): the expected crash note is a normal log line, not an [ERROR] FAILED; the manifest entry stays.
        expect(errors.filter((e) => e.includes('step=close'))).toEqual([]);
        expect(logs.some((l) => l.startsWith('[Archive] note meeting=A step=close reason=recording not closed (crash, kill or quit)'))).toBe(true);
        expect(man.failures).toHaveLength(1);
        expect(man.failures[0].step).toBe('close');
        expect(man.failures[0].reason).toMatch(/^recording not closed \(crash, kill or quit\): stats as of 20\d\d-/);
        expect(man.tracks.interviewer.realSec).toBeCloseTo(70, 0);
        expectWav(path.join(dir, 'audio', 'interviewer.wav'), 70, 0.05);
        expectWav(path.join(dir, 'audio', 'me.wav'), 70, 0.05);
        expect(zlib.gunzipSync(fs.readFileSync(path.join(dir, 'prompts.jsonl.gz'))).toString('utf8').trim().split('\n')).toHaveLength(2);
        expect(fs.readFileSync(path.join(dir, 'logs', 'natively_debug.log'), 'utf8')).toBe(`${H1}\ncrashed session line\n`);
        expect(fs.readFileSync(path.join(dir, 'logs', 'verbal-diag.meeting.log'), 'utf8'))
            .toBe(`[${iso(1000)}] early\n[${iso(70_500 + 299_000)}] kept\n`);
        expect(staging(env.root)).toEqual([]);
    });

    it('9. the Ctrl+R first half is archived by the next start, pointing at its second half', async () => {
        const env = mkEnv();
        env.rows.A = rowsFor('A');
        const a1 = env.make();
        a1.started('A', START);
        feed(a1, env, 3);
        a1.rotated('A', 'B', START + 3000);
        feed(a1, env, 2);
        a1.stopped('B', 2000);
        a1.saved('B');
        await a1.whenIdle();
        expect(finals(env.root)).toHaveLength(1);
        nextSession(env);
        const a2 = env.make();
        await a2.sweep();
        expect(finals(env.root)).toHaveLength(2);
        const mine = finals(env.root).map((n) => manifestOf(env.root, n)).find((m) => m.meetingId === 'A');
        expect(mine.splitTo).toBe('B');
        expect(mine.archivedBy).toBe('sweep');
        expect(mine.recordingClosed).toBe(true);
    });

    it('4c. a killed 0/0 meeting with a checkpoint at 31 s real audio and no DB row is kept as no-db-row', async () => {
        const env = mkEnv();
        await crashSession(env, 'A', { audioSec: 31, checkpointAtSec: 31, prompts: 1 });
        env.rows.A = { ok: false, reason: 'no row' };
        nextSession(env);
        const a2 = env.make();
        await a2.sweep();
        expect(finals(env.root)).toEqual(['2026-11-10_1200_no-db-row']);
        const man = manifestOf(env.root, '2026-11-10_1200_no-db-row');
        expect(man.failures.map((f: any) => f.step).sort()).toEqual(['close', 'db']);
        expect(man.tracks.interviewer.realSec).toBeCloseTo(31, 0);
    });

    it('4e + 10. no row and no checkpoint ever (unknown real audio) is kept: audio, prompts, logs, manifest, no md/json', async () => {
        const env = mkEnv();
        await crashSession(env, 'A', { audioSec: 5, checkpointAtSec: null, prompts: 2 });
        env.rows.A = { ok: false, reason: 'no row' };
        nextSession(env);
        const a2 = env.make();
        await a2.sweep();
        const dir = path.join(env.root, '2026-11-10_1200_no-db-row');
        expect(listAll(dir)).toEqual([
            'audio/interviewer.wav', 'audio/me.wav', 'logs/natively_debug.log', 'logs/verbal-diag.meeting.log', 'manifest.json', 'prompts.jsonl.gz',
        ]);
        const man = manifestOf(env.root, '2026-11-10_1200_no-db-row');
        expect(man.durationMs).toBeNull();
        expect(man.failures).toEqual([
            { step: 'db', reason: 'no DB row for meeting A: no row' },
            { step: 'close', reason: 'recording not closed (crash, kill or quit): stats as of never' },
        ]);
        expect(man.counts.promptLines).toBe(2);
        expectWav(path.join(dir, 'audio', 'interviewer.wav'), 5, 0.1);
    });

    it('4f. no row, only 5 s of real audio at the checkpoint: dropped', async () => {
        const env = mkEnv();
        await crashSession(env, 'A', { audioSec: 5, checkpointAtSec: 5, prompts: 0, zeroTail: 56 });
        env.rows.A = { ok: false, reason: 'no row' };
        nextSession(env);
        const a2 = env.make();
        await a2.sweep();
        expect(finals(env.root)).toEqual([]);
        expect(staging(env.root)).toEqual([]);
        expect(logs).toContain('[Archive] skipped meeting=A reason=no content (no DB row: 0 transcript lines, 0 answers, 5.0 s real audio) staging deleted');
        expect(logs).toContain('[Archive] sweep found=1 archived=0 skipped=1 failed=0 owned=0');
    });

    it('4g. db not open: nothing can be proven, so the 5 s recording is kept', async () => {
        const env = mkEnv();
        await crashSession(env, 'A', { audioSec: 5, checkpointAtSec: 5, prompts: 0 });
        env.rows.A = { ok: false, reason: 'db not open' };
        nextSession(env);
        await env.make().sweep();
        expect(finals(env.root)).toEqual(['2026-11-10_1200_no-db-row']);
    });

    it('11. a meeting this process recorded is left alone by its own sweep', async () => {
        const env = mkEnv();
        const a = env.make();
        a.started('C', START);
        await a.sweep();
        expect(logs).toContain('[Archive] sweep found=1 archived=0 skipped=0 failed=0 owned=1');
        expect(staging(env.root)).toEqual(['C']);
        a.quitting('C');
        await a.whenIdle();
    });

    it('sweep with no root or no .staging reports zeros', async () => {
        const env = mkEnv();
        await env.make().sweep();
        expect(logs).toContain('[Archive] sweep found=0 archived=0 skipped=0 failed=0 owned=0');
    });

    it('12. every name taken: FAILED at rename with staging kept; a later sweep archives it; EPERM twice then success', async () => {
        const env = mkEnv();
        await crashSession(env, 'A', { audioSec: 5, checkpointAtSec: 5, prompts: 0 });
        env.rows.A = rowsFor('A');
        nextSession(env);
        const base = '2026-11-10_1200_backend-interview';
        fs.mkdirSync(path.join(env.root, base), { recursive: true });
        for (let n = 2; n <= 99; n++) fs.mkdirSync(path.join(env.root, `${base}-${n}`));
        await env.make().sweep();
        expect(errors.filter((e) => e.includes('step=rename'))).toHaveLength(1);
        expect(logs).toContain('[Archive] sweep found=1 archived=0 skipped=0 failed=1 owned=0');
        expect(listAll(path.join(env.root, '.staging', 'A'))).toEqual(expect.arrayContaining(['interview.md', 'interview.json', 'manifest.json']));

        fs.rmdirSync(path.join(env.root, base));
        const real = fs.promises.rename.bind(fs.promises);
        let blocked = 0;
        vi.spyOn(fs.promises, 'rename').mockImplementation(async (from: any, to: any) => {
            if (String(from).endsWith(path.join('.staging', 'A')) && blocked++ < 2) throw Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' });
            return real(from, to);
        });
        errors.length = 0;
        await env.make().sweep();
        expect(blocked).toBe(3);
        expect(errors.filter((e) => e.includes('step=rename'))).toEqual([]); // (the crash's step=close note is a plain log line now, R20)
        expect(staging(env.root)).toEqual([]);
        expect(fs.existsSync(path.join(env.root, base, 'manifest.json'))).toBe(true);
    });
});

describe('InterviewArchive: a kill at any step of the archive job (13)', () => {
    const SEQ = ['wav', 'db', 'gzip', 'logs', 'diag', 'md+json', 'manifest', 'rename'];
    let template: Env;

    /** The crash recorded ONCE; every case starts from a copy so the measured syncMs numbers are identical. */
    function caseEnv(): Env {
        const e = mkEnv();
        fs.copyFileSync(template.debugLog, e.debugLog);
        fs.copyFileSync(template.debugLog + '.1', e.debugLog + '.1');
        fs.copyFileSync(template.diagLog, e.diagLog);
        fs.mkdirSync(e.root, { recursive: true });
        fs.cpSync(path.join(template.root, '.staging'), path.join(e.root, '.staging'), { recursive: true });
        e.rows.A = rowsFor('A', { durationMs: 61_000 });
        return e;
    }

    function snapshot(env: Env) {
        const names = finals(env.root);
        expect(names).toHaveLength(1);
        const dir = path.join(env.root, names[0]);
        const files: Record<string, string> = {};
        for (const f of listAll(dir)) {
            if (f === 'manifest.json') continue;
            const buf = fs.readFileSync(path.join(dir, f));
            files[f] = f === 'prompts.jsonl.gz' ? zlib.gunzipSync(buf).toString('utf8') : buf.toString('latin1');
        }
        const man = manifestOf(env.root, names[0]);
        delete man.archivedAt;
        delete man.prompts.rawBytes;
        delete man.tracks.interviewer.headerRepaired;
        delete man.tracks.me.headerRepaired;
        return { name: names[0], files, man };
    }

    beforeEach(async () => {
        template = mkEnv();
        fs.writeFileSync(template.debugLog, `${H1}\ncrashed session line\n`);
        template.rows.A = rowsFor('A');
        await crashSession(template, 'A', { audioSec: 70, checkpointAtSec: 61, prompts: 2 });
        nextSession(template);
        setPromptArchiveSink(null);
    });

    it('baseline vs a run aborted after each step and resumed: identical content', async () => {
        const base = caseEnv();
        await base.make().sweep();
        const want = snapshot(base);
        expect(Object.keys(want.files).sort()).toEqual([
            'audio/interviewer.wav', 'audio/me.wav', 'interview.json', 'interview.md', 'logs/natively_debug.log', 'logs/verbal-diag.meeting.log', 'prompts.jsonl.gz',
        ]);
        for (let k = 0; k < SEQ.length; k++) {
            const env = caseEnv();
            const killed = env.make({ onStep: (_id, step) => { if (step === SEQ[k]) throw new Error(`test abort after ${step}`); } });
            await expect(killed.sweep(), `abort after ${SEQ[k]}`).rejects.toThrow(`test abort after ${SEQ[k]}`);
            if (SEQ[k] !== 'rename') expect(staging(env.root)).toEqual(['A']);
            await env.make().sweep();
            const got = snapshot(env);
            expect(got.name, SEQ[k]).toBe(want.name);
            expect(got.files, SEQ[k]).toEqual(want.files);
            expect(got.man, SEQ[k]).toEqual(want.man);
            expect(staging(env.root), SEQ[k]).toEqual([]);
            const all = listAll(path.join(env.root, got.name));
            expect(all.filter((f) => f.endsWith('.tmp') || f === 'prompts.jsonl' || f === 'recording.json')).toEqual([]);
        }
    });

    it('a truncated prompts.jsonl.gz beside the raw file is rebuilt with every line', async () => {
        const env = caseEnv();
        const dir = path.join(env.root, '.staging', 'A');
        const raw = fs.readFileSync(path.join(dir, 'prompts.jsonl'), 'utf8');
        expect(raw.trim().split('\n')).toHaveLength(2);
        fs.writeFileSync(path.join(dir, 'prompts.jsonl.gz'), zlib.gzipSync(raw).subarray(0, 10));
        await env.make().sweep();
        const got = snapshot(env);
        expect(got.files['prompts.jsonl.gz']).toBe(raw);
    });
});

describe('InterviewArchive: quit then sweep (16, second half)', () => {
    it('the quit recording is archived by the next start with the checkpoint duration and no repair needed', async () => {
        const env = mkEnv();
        env.rows.A = rowsFor('A');
        const a = env.make();
        a.started('A', START);
        feed(a, env, 61);
        await a.checkpoint();
        prompt('before quit');
        a.quitting('A');
        await a.whenIdle();
        setPromptArchiveSink(null);
        nextSession(env);
        logs.length = 0;
        await env.make().sweep();
        const folder = finals(env.root);
        expect(folder).toHaveLength(1);
        const man = manifestOf(env.root, folder[0]);
        expect(man.recordingClosed).toBe(false);
        expect(man.durationMs).toBe(61_000);
        expect(logs.filter((l) => l.includes('header repaired'))).toEqual([]);
        expect(man.tracks.interviewer.headerRepaired).toBe(false);
    });
});

describe('preserveCrashLogs: a crashed meeting keeps its log through later restarts (L8)', () => {
    const header = (h: number) => `=== Natively session started 2026-11-10T1${h}:00:00.000Z ===`;
    /** What main.ts does at every start: preserve, then the log becomes .1 and a fresh one is written. */
    const restart = (env: Env, h: number) => {
        preserveCrashLogs(env.root, env.debugLog);
        fs.rmSync(env.debugLog + '.1', { force: true });
        fs.renameSync(env.debugLog, env.debugLog + '.1');
        fs.writeFileSync(env.debugLog, header(h) + '\n');
    };
    const crashed = async (env: Env) => {
        const a = env.make();
        a.started('A', START);
        feed(a, env, 31);
        await a.checkpoint();
        a.quitting('A'); // releases the files and leaves the recording unclosed, as a crash does
        await a.whenIdle();
    };

    it('two quick restarts before the sweep lose nothing', async () => {
        const env = mkEnv();
        await crashed(env);
        restart(env, 1);
        restart(env, 2);
        const b = env.make();
        await b.sweep();
        const folder = finals(env.root)[0];
        expect(fs.readFileSync(path.join(env.root, folder, 'logs', 'natively_debug.log'), 'utf8')).toBe(`${SESSION_HEADER}\nsome debug line\n`);
        expect(manifestOf(env.root, folder).logs.debug).toBe('copied');
        expect(manifestOf(env.root, folder).failures.filter((f: any) => f.step === 'logs')).toEqual([]);
    });

    it('a log that rotated at 10 MB during the crashed session: both parts are kept', async () => {
        const env = mkEnv();
        await crashed(env);
        fs.renameSync(env.debugLog, env.debugLog + '.1');
        fs.writeFileSync(env.debugLog, 'the later part\n');
        restart(env, 1);
        restart(env, 2);
        await env.make().sweep();
        const folder = finals(env.root)[0];
        const logsDir = path.join(env.root, folder, 'logs');
        expect(fs.readFileSync(path.join(logsDir, 'natively_debug.log.1'), 'utf8')).toBe(`${SESSION_HEADER}\nsome debug line\n`);
        expect(fs.readFileSync(path.join(logsDir, 'natively_debug.log'), 'utf8')).toBe('the later part\n');
        expect(manifestOf(env.root, folder).logs.debug).toBe('copied');
    });

    it('another session\'s log is never taken, and nothing here throws', async () => {
        const env = mkEnv();
        await crashed(env);
        fs.writeFileSync(env.debugLog, header(3) + '\n');
        expect(() => preserveCrashLogs(env.root, env.debugLog)).not.toThrow();
        expect(fs.existsSync(path.join(env.root, '.staging', 'A', 'logs'))).toBe(false);
        expect(preserveCrashLogs(path.join(env.work, 'nowhere'), env.debugLog)).toEqual([]);
        fs.writeFileSync(path.join(env.root, '.staging', 'A', 'recording.json'), '{not json');
        const lines = preserveCrashLogs(env.root, env.debugLog);
        expect(lines).toHaveLength(1);
        expect(lines[0]).toContain('[Archive] FAILED meeting=A step=preserve');
    });
});

describe('the manifest records the setup (H4)', () => {
    it('the latest setup and each track\'s capture rate reach the manifest; a throwing setup harms nothing', async () => {
        const env = mkEnv();
        let provider = 'starting';
        const a = env.make({ setup: () => ({ stt: provider }) });
        a.started('A', START);
        feed(a, env, 2);
        provider = 'deepgram';
        a.stopped('A', 2000);
        a.saved('A');
        await a.whenIdle();
        const m = manifestOf(env.root, finals(env.root)[0]);
        expect(m.setup).toEqual({ stt: 'deepgram' });
        expect(m.tracks.interviewer.sampleRate).toBe(48000);
        expect(m.tracks.me.sampleRate).toBe(48000);

        const env2 = mkEnv();
        const b = env2.make({ setup: () => { throw new Error('boom'); } });
        b.started('A', START);
        feed(b, env2, 2);
        b.stopped('A', 2000);
        b.saved('A');
        await b.whenIdle();
        expect(manifestOf(env2.root, finals(env2.root)[0]).setup).toEqual({ error: 'boom' });
    });
});

/** A disk that keeps up: nothing stays queued. */
class DrainedStream extends EventEmitter {
    writableLength = 0;
    write(): boolean { return true; }
    end(): void { setImmediate(() => this.emit('close')); }
}

describe('what the user is told about the recording (L2)', () => {
    const setup = (over: Partial<InterviewArchiveDeps> = {}) => {
        const env = mkEnv();
        const seen: ArchiveStatus[] = [];
        const a = env.make({ onStatus: (s) => seen.push(s), openStream: () => new DrainedStream() as any, ...over });
        return { env, a, seen };
    };
    const now = (a: InterviewArchive) => { a.refreshStatus(); return a.status(); };
    const green: ArchiveStatus = { state: 'recording', detail: 'recording both sides' };

    it('amber until each side has been heard, then green: a quiet interviewer is never a warning', () => {
        const { env, a, seen } = setup();
        expect(a.status().state).toBe('off');
        a.started('A', START);
        expect(seen.at(-1)).toEqual({ state: 'silent', detail: 'no sound from the interviewer yet; no sound from you yet' });
        feedKeepalive(a, env, 2);
        expect(now(a).state).toBe('silent'); // bytes arrive, but no sound yet
        feed(a, env, 1, { me: false });
        expect(now(a)).toEqual({ state: 'silent', detail: 'no sound from you yet' });
        feed(a, env, 1);
        expect(now(a)).toEqual(green);
        for (let k = 0; k < 1300; k++) { env.clock.t += 100; a.writeAudio('me', chunk48(0), 48000); } // 130 s: the interviewer's loopback sends nothing
        expect(now(a)).toEqual(green);
        a.stopped('A', env.clock.t - START);
        expect(seen.at(-1)!.state).toBe('off');
    });

    it('the mic sending nothing at all for 15 s is a problem (30 s at the start of a meeting)', () => {
        const { env, a } = setup();
        a.started('A', START);
        env.clock.t += 29_000;
        expect(now(a).state).toBe('silent');
        env.clock.t += 2000;
        expect(now(a)).toEqual({ state: 'failed', detail: 'no audio arriving from your microphone' });
        feed(a, env, 1);
        expect(now(a)).toEqual(green);
        env.clock.t += 14_000;
        expect(now(a)).toEqual(green);
        env.clock.t += 2000;
        expect(now(a).state).toBe('failed');
    });

    it('a capture error is shown until that side delivers audio again, and does not outlive the meeting', () => {
        const { env, a, seen } = setup();
        a.captureError('interviewer', 'before any meeting');
        a.started('A', START);
        expect(now(a).state).toBe('silent');
        feed(a, env, 1);
        a.captureError('interviewer', 'device removed');
        expect(seen.at(-1)).toEqual({ state: 'failed', detail: 'the interviewer audio capture failed' });
        feed(a, env, 1, { interviewer: false });
        expect(now(a).state).toBe('failed');
        feed(a, env, 1);
        expect(now(a)).toEqual(green);
        a.captureError('me', 'unplugged');
        expect(a.status().detail).toBe('your microphone capture failed');
        a.stopped('A', env.clock.t - START);
        a.started('B', env.clock.t);
        expect(a.status().state).toBe('silent');
        a.stopped('B', 1000);
    });

    it('the 2 s timer tells the listener without being asked', () => {
        vi.useFakeTimers();
        try {
            const { env, a, seen } = setup();
            a.started('A', START);
            feed(a, env, 1);
            expect(seen.at(-1)!.state).toBe('silent');
            vi.advanceTimersByTime(2000);
            expect(seen.at(-1)).toEqual(green);
            a.stopped('A', 1000);
        } finally {
            vi.useRealTimers();
        }
    });

    it('a disk that falls behind by 1 MiB is a problem long before the track gives up', () => {
        class Stuck extends DrainedStream { write(b?: Buffer): boolean { this.writableLength += b?.length ?? 0; return false; } }
        const { env, a } = setup({ openStream: () => new Stuck() as any });
        a.started('A', START);
        feed(a, env, 30);
        expect(now(a)).toEqual(green);
        feed(a, env, 4);
        expect(now(a)).toEqual({ state: 'failed', detail: 'the disk is not keeping up' });
        a.quitting('A');
    });

    it('prompts that cannot be saved are a problem', () => {
        const { env, a } = setup({ openStream: (f) => { if (f.endsWith('prompts.jsonl')) throw new Error('ENOSPC'); return new DrainedStream() as any; } });
        a.started('A', START);
        feed(a, env, 1);
        prompt('p');
        expect(now(a)).toEqual({ state: 'failed', detail: 'the prompts are not being saved' });
        a.quitting('A');
    });

    it('a start that fails is retried at the 60 s tick, logged once; the late start is said, on the dot and in the manifest', async () => {
        const env = mkEnv();
        const seen: ArchiveStatus[] = [];
        const a = env.make({ onStatus: (s) => seen.push(s) });
        fs.writeFileSync(env.root, 'I am a file');
        a.started('A', START);
        expect(seen.at(-1)!.state).toBe('failed');
        expect(a.hasCheckpointTimer).toBe(true);
        fs.appendFileSync(env.diagLog, `[${iso(1000)}] written while not recording\n`);
        env.clock.t += 60_000;
        await a.checkpoint();
        expect(errors.filter((e) => e.includes('step=start'))).toHaveLength(1);
        fs.rmSync(env.root);
        env.clock.t += 60_000;
        await a.checkpoint();
        expect(seen.at(-1)!.state).toBe('silent');
        feed(a, env, 2);
        await new Promise((r) => setTimeout(r, 200)); // the padding reaches the disk
        expect(now(a)).toEqual({ state: 'recording', detail: 'recording both sides since 12:02 (nothing before that was recorded)' });
        a.stopped('A', env.clock.t - START);
        a.saved('A');
        await a.whenIdle();
        const folder = finals(env.root)[0];
        const wav = fs.readFileSync(path.join(env.root, folder, 'audio', 'me.wav'));
        expectWav(path.join(env.root, folder, 'audio', 'me.wav'), 122);
        expect(wav.readInt16LE(44 + 2 * 16000 * 119)).toBe(0);
        expect(wav.readInt16LE(44 + 2 * 16000 * 121)).toBe(500); // at its real time, not at the start of the file
        const m = manifestOf(env.root, folder);
        expect(m.recordingStartedAtMs).toBe(START + 120_000);
        expect(m.failures.find((f: any) => f.step === 'start').reason).toMatch(/^started late: the first 120 s were not recorded \(audio and prompts\): /);
        expect(fs.readFileSync(path.join(env.root, folder, 'logs', 'verbal-diag.meeting.log'), 'utf8')).toContain('written while not recording');
    });

    it('a stopped meeting whose start failed is not retried', async () => {
        const { env, a, seen } = setup();
        fs.writeFileSync(env.root, 'I am a file');
        a.started('A', START);
        a.stopped('A', 1000);
        expect(seen.at(-1)!.state).toBe('off');
        expect(a.hasCheckpointTimer).toBe(false);
        fs.rmSync(env.root);
        await a.checkpoint();
        expect(fs.existsSync(env.root)).toBe(false);
    });

    it('a write error is a problem; a throwing listener harms nothing; recording off stays off', async () => {
        const { env, a } = setup({ openStream: () => { throw new Error('ENOSPC'); } });
        a.started('A', START);
        feed(a, env, 1);
        expect(now(a)).toEqual({ state: 'failed', detail: 'the interviewer audio is not being saved; your audio is not being saved' });
        a.quitting('A');
        await a.whenIdle();

        const t = setup({ onStatus: () => { throw new Error('window gone'); } });
        expect(() => { t.a.started('A', START); feed(t.a, t.env, 1); t.a.refreshStatus(); t.a.captureError('me', 'x'); t.a.stopped('A', 1000); }).not.toThrow();
        await t.a.whenIdle();

        const off = setup({ recording: false });
        off.a.started('A', START);
        off.a.captureError('me', 'x');
        expect(off.a.status().state).toBe('off');
        expect(off.seen).toEqual([]);
    });
});

describe('a second restart does not copy a kept log again (L-e)', () => {
    it('keeps one copy', async () => {
        const env = mkEnv();
        const a = env.make();
        a.started('A', START);
        feed(a, env, 2);
        a.quitting('A');
        await a.whenIdle();
        preserveCrashLogs(env.root, env.debugLog);
        fs.renameSync(env.debugLog, env.debugLog + '.1');
        fs.writeFileSync(env.debugLog, '=== Natively session started 2026-11-10T11:00:00.000Z ===\n');
        expect(preserveCrashLogs(env.root, env.debugLog)).toEqual([]);
        expect(fs.readdirSync(path.join(env.root, '.staging', 'A', 'logs'))).toEqual(['natively_debug.log']);
    });
});
