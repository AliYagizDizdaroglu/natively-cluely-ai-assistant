import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { pageOf, pageMs, renderPages } from './interview60.cues.mjs';
import { heardDetail, modelStatus, readScreen, timelineItem, SCREEN_EXPRESSION } from './interview60.lib.mjs';
import { SCREENS } from './testset3.screens.mjs';

/**
 * testset3, quick3, cv and sealed. Every roster case runs in a TEMP COPY of the golden folder with a made-up question file
 * and a made-up CV folder, so nothing real is read and nothing is written beside the committed files. The committed
 * testset3.questions.mjs (from the lab generator) is checked at the end, where it exists.
 */
const HERE = __dirname;

/** Section 2 of the spec, in playing order. */
const IDS = ('A01 A02 A03 A04 A09 A10 A12 A14 A15 B01 B02 B12 B14 N01 B11 B17 B18 G06 G10 C01 C02 C04 C05 C07 C10 C12 C13 C14 C15 C16 ' +
    'D01 D02 D03 D04 D05 D06 D07 D08 D10 D12 D15 X01 X02 X03 X04 X05 X06 X09 X10 X11 X12 X13 E01 E04 E05 E06 E07 E08 E10 E13 E14 E15 E16 ' +
    'L03 L07 U05 U12 S1Q04 S1Q04F S2Q02 RE11 RE14 RH02 F12 F14 F15 SCR1 SCR2 SCR3 SCR4').split(' ');
const QUICK = 'A04 A10 B02 B12 C01 C12 D05 D06 D07 D08 E04 X03 X04'.split(' ');
/** What a private item holds; none of it may reach a file of the repo. */
const SECRET = 'QZXSECRET';

let tmp: string, golden: string, priv: string, cvDir: string, sealedDir: string;

function wav(secs: number) {
    const n = Math.round(secs * 48000) & ~1;
    const h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36 + n, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
    h.writeUInt32LE(24000, 24); h.writeUInt32LE(48000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(n, 40);
    return Buffer.concat([h, Buffer.alloc(n)]);
}

const write = (file: string, data: string | Buffer) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, data); };

const cvItems = [1, 2, 3, 4, 5, 6].map((n) => ({
    id: `CV0${n}`, q: `${SECRET} question ${n} about kestrel pipelines and marmot ledgers`, level: 'main', gapMs: 26000, group: 'cv',
    topic: 'cv', route: 'HARD', src: 'cv', private: true, cvKind: n === 4 ? 'honesty' : 'technical', ...(n <= 4 ? { standard: true } : {}),
}));
const synthetic = IDS.map((id) => ({ id, q: `made up line for ${id}`, level: 'main', gapMs: 100, group: id.startsWith('SCR') ? 'screen' : 'core' }));

beforeAll(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'testset3-'));
    golden = path.join(tmp, 'repo', 'electron', 'test', 'golden');
    fs.mkdirSync(golden, { recursive: true });
    for (const f of fs.readdirSync(HERE)) {
        if (/\.(mjs|json|cjs)$/.test(f) && fs.statSync(path.join(HERE, f)).isFile()) fs.copyFileSync(path.join(HERE, f), path.join(golden, f));
    }
    write(path.join(golden, 'testset3.questions.mjs'), `export const TESTSET3 = ${JSON.stringify(synthetic)};\n`);
    priv = path.join(tmp, 'private');
    cvDir = path.join(priv, 'cv');
    write(path.join(cvDir, 'roster.json'), JSON.stringify(cvItems));
    for (const i of cvItems) write(path.join(cvDir, 'clips', `${i.id}.wav`), wav(0.2));
    sealedDir = path.join(priv, 'sealed', 'A');
    write(path.join(sealedDir, 'roster.json'), JSON.stringify([{ id: 'SA01', q: 'made up', level: 'main', gapMs: 100 }]));
    write(path.join(sealedDir, 'clips', 'SA01.wav'), wav(0.2));
    for (const set of ['testset3', 'quick3']) for (const id of IDS) write(path.join(priv, 'build', set, 'clips', `${id}.wav`), wav(0.1));
});
afterAll(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

/** A child with exactly this roster environment, whatever the shell that runs the tests holds. */
function node(args: string[], env: Record<string, string> = {}) {
    const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^NATIVELY_/.test(k)));
    const r = spawnSync(process.execPath, args, {
        cwd: golden, encoding: 'utf8', timeout: 60_000,
        env: { ...clean, GEMINI_API_KEY: 'dummy-not-a-key', NATIVELY_PRIVATE_DIR: priv, NATIVELY_QWEN_FALLBACK: '0', ...env },
    });
    return { code: r.status, out: `${r.stdout}${r.stderr}`, stdout: r.stdout };
}

function roster(env: Record<string, string>) {
    const code = `const r = await import('./roster.mjs'); console.log(JSON.stringify({ items: r.INTERVIEW, label: r.rosterLabel(), name: r.ROSTER_NAME,
        wav: r.WAV_PATH, clips: r.INTERVIEW.map((i) => r.clipPath(i)), supplied: r.WAV_IS_SUPPLIED }));`;
    const r = node(['--input-type=module', '-e', code], env);
    if (r.code !== 0) throw new Error(r.out);
    return JSON.parse(r.stdout);
}

const withCv = () => ({ NATIVELY_ROSTER: 'testset3', NATIVELY_CV_DIR: cvDir });

describe('the testset3 roster', () => {
    it('is the 80 committed items and then the 4 standard CV items, private, at 26 s, with audio under the private folder', () => {
        const r = roster(withCv());
        expect(r.items.map((i: any) => i.id)).toEqual([...IDS, 'CV01', 'CV02', 'CV03', 'CV04']);
        const cv = r.items.slice(80);
        expect(cv.every((i: any) => i.private && i.group === 'cv' && i.gapMs === 26000)).toBe(true);
        expect(r.label).toBe('testset3  84 items');
        expect(r.wav).toBe(path.join(priv, 'build', 'testset3', 'testset3.wav'));
        expect(r.clips[0]).toBe(path.join(priv, 'build', 'testset3', 'clips', 'A01.wav'));
        expect(r.clips[80]).toBe(path.join(cvDir, 'clips', 'CV01.wav'));
    });

    it('refuses to start without the CV folder', () => {
        expect(() => roster({ NATIVELY_ROSTER: 'testset3' })).toThrow(/NATIVELY_CV_DIR is not set/);
    });

    it('runs the 80 as testset3-nocv when told to, with its own wav', () => {
        const r = roster({ NATIVELY_ROSTER: 'testset3', NATIVELY_I60_CV: 'off' });
        expect(r.items.map((i: any) => i.id)).toEqual(IDS);
        expect(r.label).toBe('testset3-nocv  80 items');
        expect(r.wav).toBe(path.join(priv, 'build', 'testset3', 'testset3-nocv.wav'));
    });

    it('quick3 is 13 of its items, in this order, and needs no CV folder', () => {
        const r = roster({ NATIVELY_ROSTER: 'quick3' });
        expect(r.items.map((i: any) => i.id)).toEqual(QUICK);
        expect(r.wav).toBe(path.join(priv, 'build', 'quick3', 'quick3.wav'));
    });

    it('cv and sealed read their own folders', () => {
        const c = roster({ NATIVELY_ROSTER: 'cv', NATIVELY_CV_DIR: cvDir });
        expect(c.items).toHaveLength(6);
        expect(c.wav).toBe(path.join(cvDir, 'build', 'cv.wav'));
        expect(c.supplied).toBe(false);
        const s = roster({ NATIVELY_ROSTER: 'sealed', NATIVELY_SEALED_DIR: sealedDir });
        expect(s.items.map((i: any) => i.id)).toEqual(['SA01']);
        expect(s.wav).toBe(path.join(sealedDir, 'sealed.wav'));
        expect(s.supplied).toBe(true);
    });
});

describe('the audio of the private rosters', () => {
    it('builds the CV round from the supplied clips, and wav:check accepts it', () => {
        const env = { NATIVELY_ROSTER: 'cv', NATIVELY_CV_DIR: cvDir };
        const b = node(['interview60.build-audio-local.mjs'], env);
        expect(b.code, b.out).toBe(0);
        expect(b.out).not.toContain(SECRET);
        const c = node(['interview60.run.mjs', 'wav:check'], env);
        expect(c.code, c.out).toBe(0);
        expect(c.out).toContain('cv  6 items');
    });

    it('does not rebuild a generator wav or a sealed one, and renders nothing for private text', () => {
        for (const env of [withCv(), { NATIVELY_ROSTER: 'quick3' }, { NATIVELY_ROSTER: 'sealed', NATIVELY_SEALED_DIR: sealedDir }]) {
            for (const script of ['interview60.build-audio-local.mjs', 'interview60.build-audio.mjs']) {
                const r = node([script], env);
                expect(r.code, `${script} ${env.NATIVELY_ROSTER}: ${r.out}`).toBe(1);
                expect(r.out).toMatch(/not built here|nothing is rendered/);
            }
        }
        const cv = node(['interview60.build-audio.mjs'], { NATIVELY_ROSTER: 'cv', NATIVELY_CV_DIR: cvDir });
        expect(cv.code, cv.out).toBe(1);
        expect(cv.out).toContain('nothing is rendered');
        expect(fs.existsSync(path.join(priv, 'build', 'testset3', 'testset3.wav'))).toBe(false);
    });

    it('wav:check is red for a wav built without the CV items when the roster has them', () => {
        const dir = path.join(priv, 'build', 'testset3');
        const without = synthetic.reduce((s, i) => s + 0.1 + i.gapMs / 1000, 0);
        write(path.join(dir, 'testset3-nocv.wav'), wav(without));
        const good = node(['interview60.run.mjs', 'wav:check'], { NATIVELY_ROSTER: 'testset3', NATIVELY_I60_CV: 'off' });
        expect(good.code, good.out).toBe(0);
        write(path.join(dir, 'testset3.wav'), wav(without));
        const bad = node(['interview60.run.mjs', 'wav:check'], withCv());
        expect(bad.code, bad.out).toBe(1);
        expect(bad.out).toMatch(/holds .* min but testset3 {2}84 items needs/);
    });

    it('refuses a run folder inside the repo for a roster with private items', () => {
        const r = node(['interview60.run.mjs', 'wav:check'], { ...withCv(), NATIVELY_I60_RUNS_DIR: path.join(HERE, 'interview60.runs') });
        expect(r.code).not.toBe(0);
        expect(r.out).toContain('must not be kept there');
    });
});

/** Planted words: in an app answer to a public question, and in one that answers a CV question. Neither may reach a repo file. */
const DRAWN = 'QZXDRAWN';
const T0 = Date.parse('2026-12-27T08:00:00.000Z');
const at = (ms: number) => new Date(T0 + ms).toISOString();
const HEADER = `=== Natively session started ${at(-60_000)} ===`;
const ON = `${at(-50_000)} [LOG] [KnowledgeOrchestrator] Knowledge mode ENABLED`;
const pub = (id: string, q: string, sec: number) => ({ id, level: 'main', kind: 'spoken', q, startSec: sec, clipSecs: 3, playedAt: T0 + sec * 1000 });
const BLOOM = 'How does a bloom filter trade memory against false positives';
const THREAD = 'What is the difference between a process and a thread';
const cvRow = (n: number, sec: number) => ({ ...pub(`CV0${n}`, cvItems[n - 1].q, sec), group: 'cv', private: true });
const dispatch = (ms: number, q: string, action = 'answer') => `${at(ms)} [LOG] [Main] dispatch: ${action} source=live anchor=${JSON.stringify(q)} verdict=paraphrase question=${JSON.stringify(q)}`;
const full = (ms: number, answer: string) => `${at(ms)} [LOG] [Answer] full: ${JSON.stringify(answer)}`;
const turn = (ms: number, q: string, answer: string) => [dispatch(ms, q), full(ms + 1500, answer)];

function writeRun(name: string, items: any[], lines: string[], extra: Record<string, string | null> = {}, root = path.join(priv, 'runs')) {
    const dir = path.join(root, name);
    write(path.join(dir, 'interview60.timeline.json'), JSON.stringify({ startedAt: at(0), startedMs: T0, startDebug: 0, startDiag: 0, endedAt: at(120_000), items }));
    write(path.join(dir, 'natively_debug.log'), lines.join('\n') + '\n');
    write(path.join(dir, 'verbal-diag.log'), '');
    write(path.join(dir, 'interview60.answers.gemini-x.json'), JSON.stringify(Object.fromEntries(items.map((i) => [i.id,
        { id: i.id, model: 'gemini-x', question: i.q, spoken: `${i.private ? SECRET : DRAWN} arm`, q: i.q, ttft: 1, words: 2 }]))));
    // the harness always captures the prompts, so a run that shows the CV off has them; null = the file is missing
    for (const [f, text] of Object.entries({ 'verbal-prompts.log': 'a system prompt\n', ...extra })) {
        if (text === null) fs.rmSync(path.join(dir, f), { force: true });
        else write(path.join(dir, f), text);
    }
    return dir;
}
const publicItems = () => [pub('A04', BLOOM, 0), pub('A09', THREAD, 30)];
const publicTurns = () => [...turn(4_000, BLOOM, `${DRAWN} from my resume`), ...turn(34_000, THREAD, `${DRAWN} again`)];
/** A public item, two CV items, then a public item. */
const privateRun = (name: string, context: 'on' | 'off' = 'on') => writeRun(name, [pub('A04', BLOOM, 0), cvRow(1, 30), cvRow(2, 60), pub('A09', THREAD, 90)], [
    HEADER, ...(context === 'on' ? [ON] : []),
    ...turn(4_000, BLOOM, `${DRAWN} A bloom filter never misses a member.`),
    ...turn(34_000, cvItems[0].q, `${SECRET} answer one`),
    ...turn(94_000, THREAD, `${SECRET} late answer under a public id`),
]);

/** Writes the record of one run into its own passes folder and returns record and index. */
function record(run: string) {
    const passes = path.join(tmp, 'passes', path.basename(run));
    const r = node(['--input-type=module', '-e', `const p = await import('./interview60.pass-record.mjs');
        p.writePassRecord(${JSON.stringify(run)}, { passesDir: ${JSON.stringify(passes)} });`]);
    expect(r.code, r.out).toBe(0);
    const read = (f: string) => (fs.existsSync(path.join(passes, f)) ? fs.readFileSync(path.join(passes, f), 'utf8') : '');
    return { record: read(`${path.basename(run)}.md`), index: read('INDEX.md') };
}

describe('a private item never reaches a tracked file', () => {
    it('the timeline marks a private item, which is what every writer goes by', () => {
        const row = timelineItem({ ...cvItems[0], standard: true }, 12, 3);
        expect(row).toMatchObject({ id: 'CV01', private: true, group: 'cv', kind: 'spoken', startSec: 12, clipSecs: 3 });
        expect(timelineItem({ id: 'A04', q: 'x', level: 'main' }, 0, 1)).not.toHaveProperty('private');
        expect(timelineItem({ id: 'SA01', q: 'x', private: true, sealed: true }, 0, 1)).toMatchObject({ sealed: true });
    });

    it('the report (interview60.report.md is in git, stdout is the lab launcher log) names every item by id only (F6)', () => {
        const run = privateRun('2026-12-27T08-00-00-rep');
        fs.copyFileSync(path.join(run, 'interview60.timeline.json'), path.join(golden, 'interview60.timeline.json'));
        const project = path.resolve(golden, '../../..');
        write(path.join(project, 'natively_debug.log'), '');
        write(path.join(project, 'verbal-diag.log'), '');
        const r = node(['interview60.run.mjs', 'report']);
        expect(r.code, r.out).toBe(0);
        const md = fs.readFileSync(path.join(golden, 'interview60.report.md'), 'utf8');
        expect(md).toContain('- CV01\n');
        expect(md).toContain('- A04\n'); // a public item too: id only, whatever the roster
        for (const text of [SECRET, BLOOM, THREAD]) {
            expect(md).not.toContain(text);
            expect(r.out).not.toContain(text);
        }
    });

    it('the probe line says how much was heard, never what (F6)', () => {
        expect(heardDetail(BLOOM)).toBe(`${BLOOM.length} characters heard`);
        expect(heardDetail(null)).toBe('no [Main] Live question line appeared');
        // preflight plays sound, so its call site is read, not run
        const run = fs.readFileSync(path.join(HERE, 'interview60.run.mjs'), 'utf8');
        expect(run).toContain("ok('app heard the clip via Live', !!heard, heardDetail(heard));");
        expect(run).not.toMatch(/\$\{heard\b/);
    });

    it('the pass record and the index keep a private item as id and verdict', () => {
        const { record: md, index } = record(privateRun('2026-12-27T08-00-00-pass'));
        expect(md + index).not.toContain(SECRET);
        expect(md + index).not.toContain(DRAWN);
        expect(md).toContain('### CV01 · private');
        expect(md).toContain('### A09 · main');
        expect(md).toContain(BLOOM); // the question of a public item is the committed roster's own text
        expect(md).not.toContain(priv);
        expect(index).toContain('2026-12-27T08-00-00-pass'); // the private run folder is indexed
    });

    it('with the CV loaded, no answer to a public question is written either (H1)', () => {
        const { record: md } = record(writeRun('2026-12-27T08-00-00-on', publicItems(), [HEADER, ON, ...publicTurns()]));
        expect(md).not.toContain(DRAWN);
        expect(md).toContain('### A04 · main');
        expect(md).toContain('text left out');
        expect(md).toContain('gemini-x');
    });

    it('known good: a log that shows the CV off keeps the text of a public run', () => {
        const { record: md } = record(writeRun('2026-12-27T08-00-00-off', publicItems(), [HEADER, ...publicTurns()]));
        expect(md).toContain(`${DRAWN} from my resume`);
        expect(md).toContain(`${DRAWN} arm`);
        expect(md).not.toContain('text left out');
    });

    it('a mode context seen only in the captured prompts counts as loaded', () => {
        const { record: md } = record(writeRun('2026-12-27T08-00-00-mode', publicItems(), [HEADER, ...publicTurns()], { 'verbal-prompts.log': '<reference_file name="x">' }));
        expect(md).not.toContain(DRAWN);
    });

    it.each([['missing', null], ['empty', '']])('a %s prompt log counts as loaded: no text in the record, no HTML report (P1)', (name, prompts) => {
        const run = writeRun(`2026-12-27T08-00-00-prompts-${name}`, publicItems(), [HEADER, ...publicTurns()], { 'verbal-prompts.log': prompts });
        expect(record(run).record).not.toContain(DRAWN);
        const html = node(['interview60.report-html.mjs', run]);
        expect(html.code, html.out).toBe(1);
        expect(html.out).toContain('no HTML report');
    });

    it('only a known verdict word is printed, whatever a judge file holds (P2)', () => {
        const judge = JSON.stringify({ items: { A04: { verdict: `${DRAWN} in the verdict` }, A09: { verdict: 'weak' } } });
        const { record: md, index } = record(writeRun('2026-12-27T08-00-00-verdict', publicItems(), [HEADER, ON, ...publicTurns()], { 'interview60.judge.json': judge }));
        expect(md + index).not.toContain(DRAWN);
        expect(md).toContain('weak'); // known good: the judge file was read
    });

    // H2: the CV question replaces or extends a turn that was sent before the first CV clip; the log shows the CV off.
    it.each([
        ['supersede', [...turn(4_000, BLOOM, 'first answer'), dispatch(31_000, cvItems[0].q, 'supersede'), full(32_000, `${SECRET} replaces`)]],
        ['extend', [...turn(4_000, BLOOM, 'first answer'), dispatch(31_000, cvItems[0].q, 'extend'), full(32_000, `${SECRET} extends`)]],
        ['aborted-head', [dispatch(4_000, BLOOM), dispatch(31_000, cvItems[0].q, 'supersede'), full(32_000, `${SECRET} replaces an unfinished one`)]],
    ])('a CV question that %ss an earlier turn leaves nothing of its answer', (name, lines) => {
        const { record: md } = record(writeRun(`2026-12-27T08-00-00-h2-${name}`, [pub('A04', BLOOM, 0), cvRow(1, 30)], [HEADER, ...lines]));
        expect(md).toContain('### A04 · main');
        expect(md).not.toContain(SECRET);
    });

    it('a sealed run writes no record and no index row, and its report names no item (M3)', () => {
        const items = [{ ...pub('SA01', `${SECRET} sealed question one`, 0), private: true, sealed: true }];
        const run = writeRun('2026-12-27T08-00-00-sealed', items, [HEADER, ...turn(4_000, items[0].q, `${SECRET} sealed answer`)]);
        const { record: md, index } = record(run);
        expect(md + index).toBe('');
        const other = record(writeRun('2026-12-27T08-00-00-after-sealed', publicItems(), [HEADER, ...publicTurns()]));
        expect(other.index).toContain('after-sealed');
        expect(other.index).not.toContain('08-00-00-sealed');
        fs.copyFileSync(path.join(run, 'interview60.timeline.json'), path.join(golden, 'interview60.timeline.json'));
        const r = node(['interview60.run.mjs', 'report']);
        expect(r.code, r.out).toBe(0);
        const report = fs.readFileSync(path.join(golden, 'interview60.report.md'), 'utf8');
        expect(report).not.toContain('SA01');
        expect(report).not.toContain(SECRET);
    });

    it('the index never quotes a file of a run it could not read (M1)', () => {
        const runs = path.join(golden, 'interview60.runs');
        write(path.join(runs, '2026-12-27T07-00-00-broken', 'interview60.timeline.json'), '{"items": QZXBROKEN}');
        const r = node(['--input-type=module', '-e', `const p = await import('./interview60.pass-record.mjs'); console.log(p.renderPassIndex(p.indexRows()));`]);
        fs.rmSync(path.join(runs, '2026-12-27T07-00-00-broken'), { recursive: true, force: true });
        expect(r.code, r.out).toBe(0);
        expect(r.out).toContain('unreadable run');
        expect(r.out).not.toContain('QZXBR');
    });

    it('no HTML report and no replay fixture is made from a run with private items', () => {
        const run = privateRun('2026-12-27T08-00-00-html', 'off');
        const html = node(['interview60.report-html.mjs', run]);
        expect(html.code, html.out).toBe(1);
        expect(html.out).toContain('no HTML report');
        const fx = node(['interview60.turns-fixture.mjs', run, path.join(cvDir, 'clips')]);
        expect(fx.code, fx.out).toBe(1);
        expect(fx.out).toContain('private items');
        expect(fs.readdirSync(golden).filter((f) => /turns\.json$/.test(f))).toEqual([]);
    });

    it('no HTML report either when the CV may be loaded (M2); a public run with it off still gets one', () => {
        const on = node(['interview60.report-html.mjs', writeRun('2026-12-27T08-00-00-html-on', publicItems(), [HEADER, ON, ...publicTurns()])]);
        expect(on.code, on.out).toBe(1);
        expect(on.out).toContain('no HTML report');
        const off = node(['interview60.report-html.mjs', writeRun('2026-12-27T08-00-00-html-off', publicItems(), [HEADER, ...publicTurns()])]);
        expect(off.out).not.toContain('no HTML report');
    });
});

describe('the four new sets never keep their run folder in the repo (H4)', () => {
    it.each([['quick3', {}], ['testset3', { NATIVELY_I60_CV: 'off' }]])('%s, whose items are all public', (roster, extra) => {
        const r = node(['interview60.run.mjs', 'wav:check'], { NATIVELY_ROSTER: roster, ...extra, NATIVELY_I60_RUNS_DIR: path.join(HERE, 'interview60.runs') });
        expect(r.code).not.toBe(0);
        expect(r.out).toMatch(/run folder .* is (inside a git checkout|inside OneDrive)/);
    });
    it('and default to the private folder', () => {
        const code = `const r = await import('./roster.mjs'); console.log(r.PRIVATE_RUN);`;
        for (const [env, want] of [[{ NATIVELY_ROSTER: 'quick3' }, 'true'], [{}, 'false']] as const) {
            expect(node(['--input-type=module', '-e', code], env).stdout.trim()).toBe(want);
        }
    });
});

describe('screen pages', () => {
    it('SCR4 is a page of mostly prose, 150-250 words, beside the coding pages', () => {
        const text = SCREENS[0].shots.flatMap((s: any) => [s.title, ...s.lines]).join(' ');
        const words = text.split(/\s+/).filter(Boolean).length;
        expect(words).toBeGreaterThanOrEqual(150);
        expect(words).toBeLessThanOrEqual(250);
        expect(SCREENS[0].shots.every((s: any) => !s.mono)).toBe(true);
        expect([pageOf('PG1')?.id, pageOf('PY2')?.id, pageOf('PY5')?.id]).toEqual(['PG1', 'PY2', 'PY5']);
    });

    it('keeps a page up for holdMs where an item has one, else the clip and gap less 5 s', () => {
        expect(pageMs({ clipSecs: 6 }, { gapMs: 45000 })).toBe(46000);
        expect(pageMs({ clipSecs: 6 }, { gapMs: 45000, holdMs: 95000 })).toBe(95000);
    });

    it('a page that cannot be drawn is a line in the cue log and the others are still drawn', async () => {
        const lines: string[] = [];
        const pages = await renderPages(['NOPE', 'PG1'], (m: string) => lines.push(m));
        expect(Object.keys(pages)).toEqual(['PG1']);
        expect(lines.join('\n')).toMatch(/RENDER FAILED: unknown problem NOPE/);
        expect(fs.existsSync((pages as Record<string, string>).PG1)).toBe(true);
    });
});

describe('the model probe', () => {
    it('gives up on a server that never replies after 15 s and counts it as not answering', async () => {
        const server = http.createServer(() => { /* never answers */ });
        await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
        try {
            const t0 = Date.now();
            const status = await modelStatus('gemini-x', 'dummy', { base: `http://127.0.0.1:${(server.address() as any).port}` });
            const ms = Date.now() - t0;
            expect(String(status)).toMatch(/^ERR /);
            expect(ms).toBeGreaterThanOrEqual(14_000);
            expect(ms).toBeLessThan(20_000);
        } finally {
            server.closeAllConnections();
            server.close();
        }
    }, 30_000);
});

describe('the overlay snapshot', () => {
    const page = () => {
        const doc = document.implementation.createHTMLDocument('overlay');
        doc.body.innerHTML = '<div><div data-answer-body="true">first answer</div></div><p>chrome</p><div><div data-answer-body="true">second <b>answer</b></div></div>';
        return doc;
    };
    const fetchImpl = (async () => ({ json: async () => [{ url: 'http://x?window=launcher' }, { url: 'http://x?window=overlay', webSocketDebuggerUrl: 'ws://here' }] })) as any;

    /** Answers Runtime.evaluate by running the expression against a made-up overlay page. */
    class Socket {
        static opened: string[] = [];
        onopen: any; onmessage: any; onerror: any;
        constructor(url: string) { Socket.opened.push(url); queueMicrotask(() => this.onopen()); }
        send(data: string) {
            const value = new Function('document', `return ${JSON.parse(data).params.expression}`)(page());
            queueMicrotask(() => this.onmessage({ data: JSON.stringify({ id: 1, result: { result: { value } } }) }));
        }
        close() { /* nothing to close */ }
    }

    it('reads every answer body of the overlay page, in screen order, with its text and size', async () => {
        const answers = await readScreen('9222', { fetchImpl, Socket: Socket as any });
        expect(Socket.opened).toEqual(['ws://here']);
        expect(answers).toEqual([
            { order: 1, text: 'first answer', size: { w: 0, h: 0 } },
            { order: 2, text: 'second answer', size: { w: 0, h: 0 } },
        ]);
        expect(SCREEN_EXPRESSION).toContain('[data-answer-body]');
    });

    it('fails with the reason when there is no overlay page', async () => {
        const none = (async (): Promise<unknown> => ({ json: async (): Promise<unknown[]> => [] })) as any;
        await expect(readScreen('9222', { fetchImpl: none, Socket: Socket as any })).rejects.toThrow(/no overlay page/);
    });
});

describe('what the harness writes beside itself is ignored by git', () => {
    const repo = path.resolve(HERE, '../../..');
    const ignored = (p: string) => spawnSync('git', ['check-ignore', '-q', p], { cwd: repo }).status === 0;

    it('ignores the stress60, testset3 and quick3 audio and the screen snapshot, and keeps the sources', () => {
        for (const set of ['stress60', 'testset3', 'quick3']) {
            for (const p of [`${set}.wav`, `${set}-nocv.wav`, `${set}-tts/A01.wav`, `${set}-tts-local/A01.wav`]) expect(ignored(`electron/test/golden/${p}`), p).toBe(true);
        }
        expect(ignored('electron/test/golden/interview60.screen.json')).toBe(true);
        for (const p of ['qwen-shadow.jsonl', 'natively_debug.log.1']) expect(ignored(p), p).toBe(true);
        for (const p of ['interview60.timeline.json', 'interview60.answers.json', 'interview60.answers.gemini-x.json']) expect(ignored(`electron/test/golden/${p}`), p).toBe(true); // they hold private text
        for (const p of ['testset3.questions.mjs', 'testset3.screens.mjs', 'stress60.questions.mjs', 'testset3.test.ts']) expect(ignored(`electron/test/golden/${p}`), p).toBe(false);
    });
});

// ---- the committed question file (generated by natively-lab/sp/testset-v3/gen/gen-testset3.mjs) ----------------------
const COMMITTED = path.join(HERE, 'testset3.questions.mjs');

describe.skipIf(!fs.existsSync(COMMITTED))('testset3.questions.mjs as committed', () => {
    const load = async () => (await import(/* @vite-ignore */ pathToFileURL(COMMITTED).href)).TESTSET3 as any[];

    it('holds the 80 items in playing order, none of them private', async () => {
        const items = await load();
        expect(items.map((i) => i.id)).toEqual(IDS);
        expect(items.filter((i) => i.private || i.group === 'cv')).toEqual([]);
        expect(items.every((i) => typeof i.q === 'string' && i.q && Number.isFinite(i.gapMs))).toBe(true);
    });

    it('agrees with the map the scorer reads, and carries the 4 CV items in the timeline only', async () => {
        const items = await load();
        // REVIEW-2 H4: the scorer takes these 80 from TS3/gen/map.json and adds the CV ids of a timeline from the CV folder.
        const lab = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/testset-v3/gen/map.json';
        if (fs.existsSync(lab)) {
            const map = JSON.parse(fs.readFileSync(lab, 'utf8'));
            const rows = (map.items ?? map) as any[];
            // `level` is compared only where the map holds it as the item's word: on 27 Dec the generator overwrote it with its audio meter.
            const pick = (i: any, k: number) => ({ id: i.id, q: i.q, level: typeof rows[k].level === 'string' ? i.level : null, topic: i.topic, section: i.section, route: i.route, group: i.group, src: i.src, gapMs: i.gapMs });
            expect(rows.map(pick)).toEqual(items.map(pick));
        }
        fs.copyFileSync(COMMITTED, path.join(golden, 'testset3.questions.mjs'));
        try {
            const r = roster(withCv());
            expect(r.items.map((i: any) => i.id)).toEqual([...IDS, 'CV01', 'CV02', 'CV03', 'CV04']);
            expect(r.items.filter((i: any) => i.private).map((i: any) => i.id)).toEqual(['CV01', 'CV02', 'CV03', 'CV04']);
        } finally {
            write(path.join(golden, 'testset3.questions.mjs'), `export const TESTSET3 = ${JSON.stringify(synthetic)};\n`);
        }
        expect(fs.readFileSync(COMMITTED, 'utf8')).not.toMatch(/"CV\d\d"|"private"/);
    });

    it('counts 63 core questions, 12 to ignore, 1 either and 4 screen', async () => {
        const items = await load();
        const ignore = items.filter((i) => i.route === 'IGNORE').map((i) => i.id);
        expect(ignore).toEqual('A01 A02 A03 X06 E01 E04 E06 E08 E10 E13 E15 E16'.split(' '));
        expect(items.filter((i) => i.route === 'EITHER').map((i) => i.id)).toEqual(['X13']);
        expect(items.filter((i) => i.group === 'screen').map((i) => i.id)).toEqual(['SCR1', 'SCR2', 'SCR3', 'SCR4']);
        expect(items.filter((i) => i.group === 'core' && !['IGNORE', 'EITHER'].includes(i.route))).toHaveLength(63);
    });

    it('keeps the distances the memory questions test, and follows a parent asked earlier', async () => {
        const items = await load();
        const at = (id: string) => items.findIndex((i) => i.id === id);
        expect(at('N01') - at('A14') - 1).toBeGreaterThanOrEqual(4);
        expect(items[at('F14')].gapMs).toBe(150000);
        for (const i of items.filter((x) => x.level === 'followup')) {
            expect(i.chain, i.id).toBe(i.parent);
            expect(at(i.parent), i.id).toBeGreaterThanOrEqual(0);
            expect(at(i.parent), i.id).toBeLessThan(at(i.id));
        }
    });

    it('shows a page for every screen cue, and SCR4 speaks of the screen while SCR2 does not', async () => {
        const items = await load();
        const { mentionsScreen } = await import('../../services/screenReference');
        const by = (id: string) => items.find((i) => i.id === id);
        for (const i of items.filter((x) => x.kind === 'screenshot')) expect(pageOf(i.problem), i.id).toBeTruthy();
        expect([by('SCR1').problem, by('SCR3').problem, by('SCR4').problem]).toEqual(['PY2', 'PY5', 'PG1']);
        expect(by('SCR1').holdMs).toBeGreaterThan(by('SCR1').gapMs);
        expect(mentionsScreen(by('SCR4').q)).toBe(true);
        expect(mentionsScreen(by('SCR2').q)).toBe(false);
    });
});
