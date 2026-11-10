import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import { InterviewArchive, ExportRows, InterviewArchiveDeps } from './InterviewArchive';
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
        expect(fs.existsSync(path.join(dir, 'logs', 'natively_debug.log'))).toBe(false);
        const md = fs.readFileSync(path.join(dir, 'interview.md'), 'utf8');
        expect(md).toContain('- Logs copied: none\n');
        expect(md).toContain('- Logs missing: natively_debug.log\n');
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
