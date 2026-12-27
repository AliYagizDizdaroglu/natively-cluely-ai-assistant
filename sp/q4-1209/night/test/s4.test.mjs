// export-q4.mjs (blind mixed export, PREREG S4) and grade/run-graders.mjs (Opus pinned, one at a time, model check).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const NIGHT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (f) => import(pathToFileURL(path.join(NIGHT, f)).href);
const X = await imp('export-q4.mjs'), GR = await imp('grade/run-graders.mjs'), RU = await imp('runs.mjs'), C = await imp('config.mjs');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'q4-1209-s4-'));
const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const mkRoster = () => ({
  b1: { ids: Array.from({ length: 43 }, (_, i) => `B${String(i).padStart(2, '0')}`), meta: {} },
  h40d: { ids: Array.from({ length: 44 }, (_, i) => (i < 20 ? `H${String(i).padStart(2, '0')}F` : `H${String(i).padStart(2, '0')}`)), meta: {} },
  s50m: { ids: Array.from({ length: 39 }, (_, i) => (i < 11 ? `S${String(i).padStart(2, '0')}F` : `S${String(i).padStart(2, '0')}`)), meta: {} },
});
const questions = (ros) => Object.fromEntries(Object.entries(ros).map(([r, v]) => [r, Object.fromEntries(v.ids.map((id) => [id, `question ${id}`]))]));
function allRuns(ros, arms = ['q38', 'g2', 'g3'], o = {}) {
  const runs = {};
  for (const arm of arms) for (const run of Object.keys(C.RUN_SPEC)) {
    const id = `${arm}-${run}`, spec = C.RUN_SPEC[run];
    const records = RU.itemsFor(run, ros).map((it, i) => ({ id: it.id, roster: it.roster, status: 'ok', spoken: o.hole?.(arm, run, it, i) ? '' : `answer ${arm} ${run} ${it.id}` }));
    runs[id] = { header: { id, arm, run, set: spec.set, repeat: spec.repeat, status: o.status?.(id) ?? 'complete' }, records };
  }
  return runs;
}
const fakeJudge = ({ answersFile, exportDir, tag }) => { const st = J(answersFile); fs.writeFileSync(path.join(exportDir, `interview60.judge.pairs.${tag}.json`), JSON.stringify({ items: Object.values(st).map((x) => ({ id: x.id, q: x.q, a: x.spoken })) })); };
let ctr = 0; const tags = () => () => (++ctr).toString(16).padStart(6, '0');

test('export: 3 arms x 376 = 1,128 answers -> 29 files, none holds two answers to one id, every answer in exactly one file', () => {
  const ros = mkRoster(), root = tmp();
  const r = X.exportQ4({ root, all: ros, questions: questions(ros), runs: allRuns(ros), judgeExport: fakeJudge, newTag: tags() });
  assert.equal(r.answers, 1128); assert.equal(r.files, 29);
  const key = J(path.join(root, 'blind', 'KEY.json')); const seen = new Set();
  for (const [tag, f] of Object.entries(key)) {
    const ids = Object.keys(f); assert.equal(new Set(ids).size, ids.length, `${tag} holds a duplicate id`);
    for (const [iid, it] of Object.entries(f)) { const k = `${it.arm}|${it.run}|${it.roster}|${iid}`; assert.ok(!seen.has(k)); seen.add(k); }
    assert.equal(J(path.join(root, 'grade', 'export', `interview60.judge.pairs.${tag}.json`)).items.length, ids.length);
  }
  assert.equal(seen.size, 1128);
});
test('export: 2 arms x 376 = 752 -> 19 files', () => {
  const ros = mkRoster(); const r = X.exportQ4({ root: tmp(), all: ros, questions: questions(ros), runs: allRuns(ros, ['q38', 'g2']), judgeExport: fakeJudge, newTag: tags() });
  assert.equal(r.answers, 752); assert.equal(r.files, 19);
});
test('file count rule edge: F = max(ceil(N/40), max copies of one id)', () => {
  assert.equal(X.fileCount(1128, 18), 29); assert.equal(X.fileCount(752, 12), 19); assert.equal(X.fileCount(1120, 18), 28); assert.equal(X.fileCount(100, 60), 60);
});
test('export: files are filled evenly (the smallest file that does not hold the id): sizes differ by at most the id-conflict slack', () => {
  const ros = mkRoster(), root = tmp(); X.exportQ4({ root, all: ros, questions: questions(ros), runs: allRuns(ros), judgeExport: fakeJudge, newTag: tags() });
  const sizes = Object.values(J(path.join(root, 'blind', 'KEY.json'))).map((f) => Object.keys(f).length); assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 2, sizes.join());
});
test('export: arms are mixed in every file and no file the grader can read names an arm, run or model', () => {
  const ros = mkRoster(), root = tmp(); X.exportQ4({ root, all: ros, questions: questions(ros), runs: allRuns(ros), judgeExport: fakeJudge, newTag: tags() });
  const key = J(path.join(root, 'blind', 'KEY.json')); const mixed = Object.values(key).filter((f) => new Set(Object.values(f).map((i) => i.arm)).size >= 2).length;
  assert.ok(mixed >= 25, `${mixed} mixed files`);
  for (const d of ['export', 'answers']) for (const f of fs.readdirSync(path.join(root, 'grade', d))) {
    const txt = fs.readFileSync(path.join(root, 'grade', d, f), 'utf8'); assert.doesNotMatch(f + txt.replace(/answer (q38|g2|g3) (fu|full)\d/g, 'answer'), /q38|g2-|g3-|g2|g3|Qwen|GSQ|ollama/i);
  }
});
test('export: the shuffle is seeded (12091): same input twice gives the same assignment; a different seed gives another', () => {
  const ros = mkRoster(); const run = (seed) => { const root = tmp(); ctr = 0; X.exportQ4({ root, all: ros, questions: questions(ros), runs: allRuns(ros), judgeExport: fakeJudge, newTag: tags(), seed }); return JSON.stringify(J(path.join(root, 'blind', 'KEY.json'))); };
  assert.equal(run(C.S4.shuffleSeed), run(C.S4.shuffleSeed)); assert.notEqual(run(C.S4.shuffleSeed), run(1));
  assert.equal(C.S4.shuffleSeed, 12091); assert.equal(C.S4.orderSeed, 12092);
});
test('export: grading order = seeded shuffle (12092) of every tag; order.json lists each tag once', () => {
  const ros = mkRoster(), root = tmp(); X.exportQ4({ root, all: ros, questions: questions(ros), runs: allRuns(ros), judgeExport: fakeJudge, newTag: tags() });
  const order = J(path.join(root, 'grade', 'order.json')), tg = Object.keys(J(path.join(root, 'blind', 'KEY.json')));
  assert.deepEqual([...order].sort(), [...tg].sort()); assert.notDeepEqual(order, [...tg].sort());
});
test('export: holes are NOT sent but are listed in the KEY with arm and run; incomplete runs are excluded and listed', () => {
  const ros = mkRoster(), root = tmp();
  const runs = allRuns(ros, ['q38', 'g2'], { hole: (arm, run, it, i) => arm === 'g2' && run === 'fu1' && i < 3, status: (id) => (id === 'g2-fu2' ? 'INCONCLUSIVE' : 'complete') });
  const r = X.exportQ4({ root, all: ros, questions: questions(ros), runs, judgeExport: fakeJudge, newTag: tags() });
  const key = J(path.join(root, 'blind', 'META.json'));
  assert.equal(key.holes.length, 3); assert.ok(key.holes.every((h) => h.arm === 'g2' && h.run === 'g2-fu1'));
  assert.deepEqual(key.excludedRuns, ['g2-fu2']); assert.equal(r.answers, 752 - 31 - 3);
});
test('export: an existing KEY is never overwritten; zero answers refuses', () => {
  const ros = mkRoster(), root = tmp(); X.exportQ4({ root, all: ros, questions: questions(ros), runs: allRuns(ros, ['q38']), judgeExport: fakeJudge, newTag: tags() });
  assert.throws(() => X.exportQ4({ root, all: ros, questions: questions(ros), runs: allRuns(ros), judgeExport: fakeJudge }), /KEY.json.*exists/);
  assert.throws(() => X.exportQ4({ root: tmp(), all: ros, questions: questions(ros), runs: {}, judgeExport: fakeJudge }), /no answers/);
});
test('export: a pairs file with a wrong item count refuses', () => {
  const ros = mkRoster();
  assert.throws(() => X.exportQ4({ root: tmp(), all: ros, questions: questions(ros), runs: allRuns(ros, ['q38']), judgeExport: ({ answersFile, exportDir, tag }) => fs.writeFileSync(path.join(exportDir, `interview60.judge.pairs.${tag}.json`), JSON.stringify({ items: [] })), newTag: tags() }), /pairs file/);
});
test('export: a record id outside its roster set refuses (id set must equal the run set)', () => {
  const ros = mkRoster(), runs = allRuns(ros, ['q38']); runs['q38-fu1'].records.pop();
  assert.throws(() => X.exportQ4({ root: tmp(), all: ros, questions: questions(ros), runs, judgeExport: fakeJudge, newTag: tags() }), /ids differ/);
});

// ================= graders =================
const IDS = ['X1', 'X2', 'X3'];
function graderRig(o = {}) {
  const root = tmp(); fs.mkdirSync(path.join(root, 'grade'), { recursive: true }); fs.mkdirSync(path.join(root, 'blind'), { recursive: true });
  const order = o.order ?? ['aaaaaa', 'bbbbbb', 'cccccc']; fs.writeFileSync(path.join(root, 'grade', 'order.json'), JSON.stringify(order));
  fs.writeFileSync(path.join(root, 'blind', 'KEY.json'), JSON.stringify(Object.fromEntries(order.map((t) => [t, Object.fromEntries(IDS.map((i) => [i, { arm: 'q38', run: 'q38-fu1', repeat: 1, roster: 'b1' }]))]))));
  const calls = []; let active = 0, maxActive = 0;
  const spawn = (exe, args, opt) => {
    active++; maxActive = Math.max(maxActive, active); const tag = /verdicts[\\/]([0-9a-f]{6})\.json/.exec(args.join(' '))?.[1];
    calls.push({ tag, args }); active--;
    const n = calls.filter((c) => c.tag === tag).length; const beh = o.behave?.(tag, n) ?? {};
    if (beh.usage) return { status: 1, stdout: '', stderr: 'usage limit reached' };
    if (beh.exit !== undefined) return { status: beh.exit, stdout: '', stderr: '' };
    fs.mkdirSync(path.join(root, 'grade', 'verdicts'), { recursive: true });
    fs.writeFileSync(path.join(root, 'grade', 'verdicts', `${tag}.json`), JSON.stringify(Object.fromEntries((beh.keys ?? IDS).map((k) => [k, { correctness: 2, on_topic: 2 }]))));
    return { status: 0, stdout: JSON.stringify({ modelUsage: Object.fromEntries((beh.models ?? [C.S4.graderModel]).map((m) => [m, {}])), is_error: false }), stderr: '' };
  };
  const sleeps = []; const logs = [];
  return { root, calls, sleeps, logs, spawn, sleep: async (ms) => { sleeps.push(ms); }, log: (l) => logs.push(l), get maxActive() { return maxActive; } };
}
const grade = (rig, extra = {}) => GR.gradeAll({ root: rig.root, spawn: rig.spawn, sleep: rig.sleep, log: rig.log, exe: 'node', wrapper: 'W', grader: 'GRADER.md', ...extra });

test('graders: Opus pinned, project/local settings only, strict MCP, one at a time, in order.json order; the model is recorded per file', async () => {
  const rig = graderRig(); const r = await grade(rig);
  assert.equal(r.status, 'DONE'); assert.deepEqual(rig.calls.map((c) => c.tag), ['aaaaaa', 'bbbbbb', 'cccccc']); assert.equal(rig.maxActive, 1);
  const a = rig.calls[0].args; assert.equal(a[a.indexOf('--model') + 1], 'claude-opus-5-5'); assert.equal(a[a.indexOf('--setting-sources') + 1], 'project,local'); assert.ok(a.includes('--strict-mcp-config'));
  assert.ok(!a.filter((x, i) => i !== a.indexOf('-p') + 1).some((x) => /\.env|token/i.test(x)));   // the frozen prompt text itself forbids reading .env; no other arg names one
  assert.deepEqual(J(path.join(rig.root, 'grade', 'models.json')).aaaaaa.models, ['claude-opus-5-5']);
});
test('graders: verdict keys must equal the file\'s item ids exactly: a partial file (missing key) is moved to verdicts-bad and regraded once', async () => {
  const rig = graderRig({ behave: (tag, n) => (tag === 'bbbbbb' && n === 1 ? { keys: ['X1', 'X2'] } : {}) });
  const r = await grade(rig); assert.equal(r.status, 'DONE'); assert.equal(rig.calls.filter((c) => c.tag === 'bbbbbb').length, 2);
  assert.equal(fs.readdirSync(path.join(rig.root, 'grade', 'verdicts-bad')).length, 1); assert.deepEqual(Object.keys(J(path.join(rig.root, 'grade', 'verdicts', 'bbbbbb.json'))).sort(), IDS);
});
test('graders: an EXTRA key (id not in the file) is invalid too', async () => {
  const rig = graderRig({ behave: (tag, n) => (tag === 'aaaaaa' && n === 1 ? { keys: [...IDS, 'ZZ'] } : {}) });
  assert.equal((await grade(rig)).status, 'DONE'); assert.equal(rig.calls.filter((c) => c.tag === 'aaaaaa').length, 2);
});
test('graders: a second invalid result = that file FAILED and grading INCOMPLETE (no verdicts file left for the tally)', async () => {
  const rig = graderRig({ behave: (tag) => (tag === 'bbbbbb' ? { keys: ['X1'] } : {}) });
  const r = await grade(rig); assert.equal(r.status, 'INCOMPLETE'); assert.deepEqual(r.failed, ['bbbbbb']); assert.ok(!fs.existsSync(path.join(rig.root, 'grade', 'verdicts', 'bbbbbb.json')));
});
test('graders: a result naming ANOTHER model is voided and regraded once with the pin; a second mismatch = FAILED', async () => {
  const rig = graderRig({ behave: (tag, n) => (tag === 'bbbbbb' && n === 1 ? { models: ['claude-opus-5-5', 'claude-haiku-5'] } : {}) });
  const r = await grade(rig); assert.equal(r.status, 'DONE'); assert.deepEqual(J(path.join(rig.root, 'grade', 'models.json')).bbbbbb.models, ['claude-opus-5-5']);
  const rig2 = graderRig({ behave: (tag) => (tag === 'bbbbbb' ? { models: ['other-model'] } : {}) }); assert.deepEqual((await grade(rig2)).failed, ['bbbbbb']);
});
test('graders: usage limit waits 15, 30, then 60 min repeatedly, cumulative cap 6 h per file, then STOP (resumable)', async () => {
  const rig = graderRig({ behave: (tag, n) => (tag === 'aaaaaa' && n === 1 ? { usage: true } : {}) });
  assert.equal((await grade(rig)).status, 'DONE'); assert.deepEqual(rig.sleeps, [15 * 60000]);
  const rig2 = graderRig({ behave: () => ({ usage: true }) }); const r = await grade(rig2);
  assert.equal(r.status, 'STOPPED'); assert.equal(r.reason, 'usage-limit'); assert.ok(fs.existsSync(path.join(rig2.root, 'grade', 'stopped.json')));
  assert.deepEqual(rig2.sleeps.slice(0, 4), [15, 30, 60, 60].map((m) => m * 60000)); assert.equal(rig2.sleeps.reduce((a, b) => a + b, 0), 6 * 3600000);
});
test('graders: wait schedule edge: the cap is reached exactly, the next wait is refused', () => {
  assert.equal(GR.usageWait(0, 0), 15 * 60000); assert.equal(GR.usageWait(1, 0), 30 * 60000); assert.equal(GR.usageWait(2, 0), 60 * 60000); assert.equal(GR.usageWait(9, 0), 60 * 60000);
  assert.equal(GR.usageWait(7, 5.5 * 3600000), 30 * 60000); assert.equal(GR.usageWait(8, 6 * 3600000), null);
});
test('graders: auth loss (exit 3) stops with token-missing (INCOMPLETE, not a decision); valid existing verdicts are skipped; an invalid existing one is regraded', async () => {
  const rig = graderRig({ behave: () => ({ exit: 3 }) }); assert.equal((await grade(rig)).reason, 'token-missing');
  const rig2 = graderRig(); fs.mkdirSync(path.join(rig2.root, 'grade', 'verdicts'), { recursive: true });
  fs.writeFileSync(path.join(rig2.root, 'grade', 'verdicts', 'aaaaaa.json'), JSON.stringify(Object.fromEntries(IDS.map((k) => [k, { correctness: 2, on_topic: 2 }]))));
  fs.writeFileSync(path.join(rig2.root, 'grade', 'verdicts', 'bbbbbb.json'), JSON.stringify({ X1: {} }));   // half-written
  await grade(rig2); assert.deepEqual(rig2.calls.map((c) => c.tag), ['bbbbbb', 'cccccc']);
});
test('graders: the grader model pin comes from config', () => { assert.equal(C.S4.graderModel, 'claude-opus-5-5'); });
