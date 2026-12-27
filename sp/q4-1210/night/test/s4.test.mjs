// blind export, graders (key + model validation, regrade once, usage waits) and the step 3 tally (PREREG 3.3 / 3.4).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exportStep3, fileCount } from '../export3.mjs';
import { gradeAll, buildArgs, keysOk, usageWait, modelOk, modelsOf } from '../grade/run-graders.mjs';
import { tally3, formatTally3 } from '../tally3.mjs';
import { H, S4, ANSWERS } from '../config.mjs';

const rosters = JSON.parse(fs.readFileSync(`${H}/data/roster.json`, 'utf8'));
const questions = JSON.parse(fs.readFileSync(`${H}/data/questions.json`, 'utf8'));
const ids = Object.entries(rosters).flatMap(([r, v]) => v.ids.map((id) => ({ roster: r, id })));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'q4-1210-s4-'));
const mkRun = (id, arm, repeat, { status = 'complete', hole = () => null, fw = () => 1000 } = {}) => ({ header: { id, arm, repeat, status, attempt: 1 }, records: ids.map((x, i) => { const h = hole(i); return { roster: x.roster, id: x.id, spoken: h ? "" : `answer text for ${x.id} v${repeat}`, hole: h, status: h ? 'empty' : 'ok', fw: h ? null : fw(i), firstAttempt: { status: 'ok' } }; }) });
const RUNS = () => ({ 'gem-r1': mkRun('gem-r1', 'gem', 1), 'q2g-r1': mkRun('q2g-r1', 'q2g', 1), 'q2g-r3': mkRun('q2g-r3', 'q2g', 3) });
const judge = ({ answersFile, exportDir, tag }) => { const a = JSON.parse(fs.readFileSync(answersFile, 'utf8')); fs.mkdirSync(exportDir, { recursive: true }); fs.writeFileSync(path.join(exportDir, `interview60.judge.pairs.${tag}.json`), JSON.stringify({ items: Object.values(a).map((x) => ({ id: x.id })) })); };
const exp = (runs = RUNS(), root = tmp()) => ({ root, r: exportStep3({ root, all: rosters, questions, runs, judgeExport: judge }) });

test('export: 378 answers -> 10 files of <= 40; no file holds two answers to one question; KEY outside grade/; no arm/run name in anything under grade/', () => {
  const { root, r } = exp(); assert.equal(r.answers, 378); assert.equal(r.files, 10); assert.equal(fileCount(378, 3), 10); assert.equal(ANSWERS.total, 378);
  const key = JSON.parse(fs.readFileSync(path.join(root, 'blind', 'KEY.json'), 'utf8')); assert.equal(Object.keys(key).length, 10);
  for (const items of Object.values(key)) { assert.ok(Object.keys(items).length <= 40); }
  const all = []; const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : all.push(path.join(d, e.name)))); walk(path.join(root, 'grade'));
  for (const f of all) assert.equal(/b(gem|q2g|gemini|qwen|gsq)b/i.test(fs.readFileSync(f, 'utf8').replace(/"id":"[^"]*"/g, '')), false, f);
  assert.equal(Object.values(key).flatMap((m) => Object.values(m)).filter((m) => m.arm === 'q2g').length, 252);
});
test('export: deterministic with the pinned seeds (same tags -> same file contents); order.json is a permutation of the tags', () => {
  const mk = () => { let n = 0; const root = tmp(); const r = exportStep3({ root, all: rosters, questions, runs: RUNS(), judgeExport: judge, newTag: () => `t${String(n++).padStart(5, '0')}` }); return { root, r }; };
  const a = mk(), b = mk(); assert.deepEqual(fs.readFileSync(path.join(a.root, 'blind', 'KEY.json'), 'utf8'), fs.readFileSync(path.join(b.root, 'blind', 'KEY.json'), 'utf8')); assert.deepEqual(a.r.order, b.r.order);
  assert.deepEqual([...a.r.order].sort(), Object.keys(JSON.parse(fs.readFileSync(path.join(a.root, 'blind', 'KEY.json'), 'utf8'))).sort()); assert.equal(S4.shuffleSeed, 12101); assert.equal(S4.orderSeed, 12102);
});
test('export: holes are not sent and are listed with their kind; non-complete runs are excluded and listed', () => {
  const runs = RUNS(); runs['q2g-r1'] = mkRun('q2g-r1', 'q2g', 1, { hole: (i) => (i === 3 ? 'guard-final' : i === 4 ? 'empty' : null) }); runs['q2g-r3'] = mkRun('q2g-r3', 'q2g', 3, { status: 'stopped' });
  const { root, r } = exp(runs); assert.equal(r.answers, 126 + 124); assert.deepEqual(r.excludedRuns, ['q2g-r3']);
  const meta = JSON.parse(fs.readFileSync(path.join(root, 'blind', 'META.json'), 'utf8')); assert.deepEqual(meta.holes.map((h) => h.kind).sort(), ['empty', 'guard-final']);
});
test('export refuses: an existing KEY, no answers, a run whose ids differ from the roster, a pairs file with the wrong item count', () => {
  const { root } = exp(); assert.throws(() => exportStep3({ root, all: rosters, questions, runs: RUNS(), judgeExport: judge }), /KEY\.json exists/);
  assert.throws(() => exportStep3({ root: tmp(), all: rosters, questions, runs: { 'gem-r1': mkRun('gem-r1', 'gem', 1, { status: 'void' }) }, judgeExport: judge }), /no answers/);
  const bad = RUNS(); bad['gem-r1'].records.pop(); assert.throws(() => exportStep3({ root: tmp(), all: rosters, questions, runs: bad, judgeExport: judge }), /ids differ/);
  assert.throws(() => exportStep3({ root: tmp(), all: rosters, questions, runs: RUNS(), judgeExport: ({ answersFile, exportDir, tag }) => { fs.mkdirSync(exportDir, { recursive: true }); fs.writeFileSync(path.join(exportDir, `interview60.judge.pairs.${tag}.json`), JSON.stringify({ items: [] })); } }), /expected/);
});

// ---- graders ----
test('grader args: pinned model, project+local setting sources only, strict MCP, no subagents/Bash tools, one file per call', () => {
  const a = buildArgs({ tag: 'abc123', exportDir: 'C:\\x\\export', verdictsDir: 'C:\\x\\verdicts' });
  assert.equal(a[a.indexOf('--model') + 1], 'claude-opus-5-5'); assert.equal(a[a.indexOf('--setting-sources') + 1], 'project,local'); assert.ok(a.includes('--strict-mcp-config')); assert.equal(a[a.indexOf('--tools') + 1], 'Read,Write,Edit');
  assert.match(a[1], /abc123/); assert.equal(S4.graderModel, 'claude-opus-5-5');
});
test('validation: verdict keys must equal the file ids exactly; the model must be the pin (a helper model is tolerated only when the pin wrote more)', () => {
  const d = tmp(), f = path.join(d, 'v.json'); fs.writeFileSync(f, JSON.stringify({ a: {}, b: {} }));
  assert.equal(keysOk(f, ['a', 'b']).ok, true); assert.equal(keysOk(f, ['a', 'b', 'c']).ok, false); assert.equal(keysOk(f, ['a']).ok, false); fs.writeFileSync(f, '{bad'); assert.equal(keysOk(f, ['a']).ok, false);
  assert.equal(modelOk(['claude-opus-5-5'], {}), true); assert.equal(modelOk(['claude-sonnet-5-5'], {}), false); assert.equal(modelOk([], {}), false);
  assert.equal(modelOk(['claude-opus-5-5', 'x'], { 'claude-opus-5-5': 500, x: 20 }), true); assert.equal(modelOk(['claude-opus-5-5', 'x'], { 'claude-opus-5-5': 5, x: 20 }), false);
  assert.deepEqual(modelsOf(JSON.stringify({ modelUsage: { 'claude-opus-5-5': {} } })), ['claude-opus-5-5']); assert.deepEqual(modelsOf('nope'), []);
});
test('usage waits: 15, 30, 60, 60 ... min; the last wait is cut to the 6 h cap; past the cap = null', () => {
  assert.deepEqual([0, 1, 2, 3].map((n) => usageWait(n, 0)), [15, 30, 60, 60].map((m) => m * 60000)); assert.equal(usageWait(5, S4.usageCapMs - 10 * 60000), 10 * 60000); assert.equal(usageWait(5, S4.usageCapMs), null);
});
const gradeSetup = () => { const { root } = exp(); const key = JSON.parse(fs.readFileSync(path.join(root, 'blind', 'KEY.json'), 'utf8')); return { root, key, order: JSON.parse(fs.readFileSync(path.join(root, 'grade', 'order.json'), 'utf8')) }; };
const okVerdicts = (ids2) => Object.fromEntries(ids2.map((i) => [i, { correctness: 2, on_topic: 2 }]));
const spawnWith = (root, key, behave) => { const calls = []; const spawn = async (exe, args) => { const tag = args[args.indexOf('-p') + 2 ? 2 : 2].match(/\b([0-9a-z]{6})\b/)?.[1]; const t = Object.keys(key).find((k) => args[2].includes(`${k}.json`) || args[2].includes(`pairs.${k}`)); calls.push(t); return behave({ tag: t, n: calls.filter((x) => x === t).length, calls, root }); }; return { spawn, calls }; };
test('graders run ONE at a time over order.json; a valid verdict file is skipped on resume', async () => {
  const { root, key, order } = gradeSetup(); const vd = path.join(root, 'grade', 'verdicts'); let running = 0, maxRun = 0;
  const { spawn, calls } = spawnWith(root, key, async ({ tag }) => { running++; maxRun = Math.max(maxRun, running); await new Promise((r) => setImmediate(r)); fs.mkdirSync(vd, { recursive: true }); fs.writeFileSync(path.join(vd, `${tag}.json`), JSON.stringify(okVerdicts(Object.keys(key[tag])))); running--; return { status: 0, stdout: JSON.stringify({ modelUsage: { 'claude-opus-5-5': { outputTokens: 10 } } }), stderr: '' }; });
  const r = await gradeAll({ root, spawn, sleep: async () => {}, log: () => {} }); assert.equal(r.status, 'DONE'); assert.equal(maxRun, 1); assert.deepEqual(calls, order);
  const again = await gradeAll({ root, spawn: async () => assert.fail('must not spawn'), sleep: async () => {}, log: () => {} }); assert.equal(again.status, 'DONE'); assert.equal(again.skipped.length, 10);
});
test('graders: wrong keys or wrong model = moved to verdicts-bad and regraded ONCE; a second failure = that file FAILED, INCOMPLETE', async () => {
  const { root, key, order } = gradeSetup(); const vd = path.join(root, 'grade', 'verdicts'); const first = order[0];
  const { spawn, calls } = spawnWith(root, key, async ({ tag }) => { fs.mkdirSync(vd, { recursive: true }); const keys = Object.keys(key[tag]); fs.writeFileSync(path.join(vd, `${tag}.json`), JSON.stringify(okVerdicts(tag === first ? keys.slice(1) : keys))); return { status: 0, stdout: JSON.stringify({ modelUsage: { 'claude-opus-5-5': { outputTokens: 10 } } }), stderr: '' }; });
  const r = await gradeAll({ root, spawn, sleep: async () => {}, log: () => {} }); assert.equal(r.status, 'INCOMPLETE'); assert.deepEqual(r.failed, [first]); assert.equal(calls.filter((x) => x === first).length, 2); assert.equal(fs.readdirSync(path.join(root, 'grade', 'verdicts-bad')).length, 2);
  const root2 = gradeSetup(); const sp2 = spawnWith(root2.root, root2.key, async ({ tag }) => { fs.mkdirSync(path.join(root2.root, 'grade', 'verdicts'), { recursive: true }); fs.writeFileSync(path.join(root2.root, 'grade', 'verdicts', `${tag}.json`), JSON.stringify(okVerdicts(Object.keys(root2.key[tag])))); return { status: 0, stdout: JSON.stringify({ modelUsage: { 'claude-sonnet-5-5': { outputTokens: 10 } } }), stderr: '' }; });
  assert.equal((await gradeAll({ root: root2.root, spawn: sp2.spawn, sleep: async () => {}, log: () => {} })).status, 'INCOMPLETE');
});
test('graders: usage limit waits 15, 30 min then retries; past the 6 h cap = STOPPED (stopped.json), resumable; exit 3 = token-missing STOP', async () => {
  const a = gradeSetup(), waits = []; let n = 0; const vd = path.join(a.root, 'grade', 'verdicts');
  const sp = spawnWith(a.root, a.key, async ({ tag }) => { if (n++ < 2) return { status: 1, stdout: '', stderr: 'usage limit reached' }; fs.mkdirSync(vd, { recursive: true }); fs.writeFileSync(path.join(vd, `${tag}.json`), JSON.stringify(okVerdicts(Object.keys(a.key[tag])))); return { status: 0, stdout: JSON.stringify({ modelUsage: { 'claude-opus-5-5': { outputTokens: 10 } } }), stderr: '' }; });
  const r = await gradeAll({ root: a.root, spawn: sp.spawn, sleep: async (ms) => { waits.push(ms); }, log: () => {} }); assert.equal(r.status, 'DONE'); assert.deepEqual(waits.slice(0, 2), [15 * 60000, 30 * 60000]);
  const b = gradeSetup(), w2 = []; const sb = spawnWith(b.root, b.key, async () => ({ status: 1, stdout: '', stderr: 'rate limit' }));
  const rb = await gradeAll({ root: b.root, spawn: sb.spawn, sleep: async (ms) => { w2.push(ms); }, log: () => {} }); assert.equal(rb.status, 'STOPPED'); assert.equal(rb.reason, 'usage-limit'); assert.equal(w2.reduce((x, y) => x + y, 0), S4.usageCapMs); assert.ok(fs.existsSync(path.join(b.root, 'grade', 'stopped.json')));
  const c = gradeSetup(); const sc = spawnWith(c.root, c.key, async () => ({ status: 3, stdout: '', stderr: '' })); assert.equal((await gradeAll({ root: c.root, spawn: sc.spawn, sleep: async () => {}, log: () => {} })).reason, 'token-missing');
});

// ---- tally ----
const tallyData = (verdictOf = () => ({ correctness: 2, on_topic: 2 }), runs = RUNS()) => {
  const { root } = exp(runs); const key = JSON.parse(fs.readFileSync(path.join(root, 'blind', 'KEY.json'), 'utf8'));
  const verdicts = Object.fromEntries(Object.entries(key).map(([t, items]) => [t, Object.fromEntries(Object.entries(items).map(([id, m]) => [id, verdictOf(m, id)]))])); return { key, verdicts, runs };
};
test('tally: W/A/K per arm and per run from the key; wrong = correctness 0 or on_topic 0, acceptable = 2 and 2, else weak; counts add up to 126 per run', () => {
  const d = tallyData((m, id) => (id === ids[0].id ? { correctness: 0, on_topic: 2 } : id === ids[1].id && m.run === 'q2g-r1' ? { correctness: 2, on_topic: 0 } : id === ids[2].id ? { correctness: 1, on_topic: 2 } : { correctness: 2, on_topic: 2 })); const t = tally3(d);
  const r = (id) => t.runs.find((x) => x.id === id);
  assert.deepEqual([r('gem-r1').W, r('gem-r1').A, r('gem-r1').K], [1, 124, 1]); assert.deepEqual([r('q2g-r1').W, r('q2g-r1').A, r('q2g-r1').K], [2, 123, 1]); assert.deepEqual([r('q2g-r3').W, r('q2g-r3').A, r('q2g-r3').K], [1, 124, 1]);
  assert.equal(t.arms.q2g.W, 3); assert.equal(t.arms.q2g.K, 2); assert.equal(t.arms.q2g.answers, 252); assert.equal(t.arms.gem.answers, 126);
  assert.deepEqual(t.wrongBothQ2g, [ids[0].id]); assert.deepEqual(t.wrongGem, [ids[0].id]); assert.deepEqual(r('q2g-r1').wrongIds, [ids[0].id, ids[1].id].sort());
});
test('tally: holes by kind, first word p50/p90/max with a hole = Inf, guard fires by kind/action, hold on clean answers only', () => {
  const runs = RUNS(); runs['q2g-r1'] = mkRun('q2g-r1', 'q2g', 1, { hole: (i) => (i === 0 ? 'guard-final' : i === 1 ? 'empty' : i === 2 ? 'infra' : null), fw: (i) => 1000 + i });
  runs['q2g-r1'].records[10].guard = { fired: true, kind: 'meta_subject', action: 'retry', hold: { chars: 99, ms: 9999 } }; runs['q2g-r1'].records[11].guard = { fired: true, kind: 'error_object', action: 'strip' };
  runs['q2g-r1'].records[12].guard = { fired: false, hold: { chars: 30, ms: 250 } }; runs['q2g-r1'].records[13].guard = { fired: false, hold: { chars: 40, ms: 450 } };
  const t = tally3(tallyData(undefined, runs)); const r = t.runs.find((x) => x.id === 'q2g-r1');
  assert.deepEqual(r.holes, { empty: 1, 'guard-final': 1, infra: 1 }); assert.equal(r.A, 123); assert.equal(r.fw.max, Infinity); assert.equal(r.guard.fired, 2); assert.deepEqual(r.guard.byKind, { meta_subject: 1, error_object: 1 }); assert.deepEqual(r.guard.byAction, { retry: 1, strip: 1 });
  assert.equal(r.hold.n, 2); assert.equal(r.hold.max, 450); assert.equal(t.arms.q2g.hold.n, 2); assert.equal(t.arms.q2g.hold.max, 450); assert.equal(Number.isFinite(r.fw.p50), true);
});
test('tally refuses: a missing verdict file, a missing id, an unreadable score, an extra verdict id, an answer count that does not add up', () => {
  const d = tallyData(); const tag = Object.keys(d.key)[0], id = Object.keys(d.key[tag])[0];
  assert.throws(() => tally3({ ...d, verdicts: { ...d.verdicts, [tag]: undefined } }), /no verdict file/);
  const v2 = structuredClone(d.verdicts); delete v2[tag][id]; assert.throws(() => tally3({ ...d, verdicts: v2 }), /missing verdict/);
  const v3 = structuredClone(d.verdicts); v3[tag][id] = { correctness: 7, on_topic: 2 }; assert.throws(() => tally3({ ...d, verdicts: v3 }), /unreadable/);
  const v4 = structuredClone(d.verdicts); v4[tag].zzz = { correctness: 2, on_topic: 2 }; assert.throws(() => tally3({ ...d, verdicts: v4 }), /not in that file/);
  const r5 = structuredClone(d.runs); r5['gem-r1'].records.push({ ...r5['gem-r1'].records[0] }); assert.throws(() => tally3({ ...d, runs: r5 }), /graded \+/);
  assert.throws(() => tally3({ key: null, verdicts: null, runs: {} }), /no blind key/);
});
test('tally output: no ship decision words; carries the step 1 verdict beside the q2g numbers, the WoW footnote, the noise caveat', () => {
  const runs = RUNS(); runs['q2g-r1'].header.wow = true; runs['q2g-r1'].header.wowNames = ['Wow.exe']; const t = tally3({ ...tallyData(undefined, runs), step1: { verdict: 'PASS', label: 'PASS' } }); const txt = formatTally3(t);
  assert.match(txt, /step 1 beside these numbers: PASS/); assert.match(txt, /WoW PRESENT \(Wow\.exe\)/); assert.match(txt, /footnote: WoW was present during q2g-r1/); assert.match(txt, /noise/); assert.match(txt, /not distinguishable tonight/); assert.equal(/about 7/.test(txt), false); assert.equal(/\b(SHIP|REPLACE|KEEP)\b/.test(txt), false);
});
