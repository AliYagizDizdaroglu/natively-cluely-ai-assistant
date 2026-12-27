// export-g.mjs: 14 blinded pairs files (8 fu + 6 full), one KEY, one seeded order; refusals as in fu/export-fu.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const NIGHT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const X = await import(pathToFileURL(path.join(NIGHT, 'export-g.mjs')).href);
const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

// synthetic rosters: 7 items in total, 2 of them follow-ups
const ALL = { b1: { ids: ['A1', 'A2'], meta: {} }, h40d: { ids: ['B1', 'B1F', 'B2'], meta: {} }, s50m: { ids: ['C1', 'C1F'], meta: {} } };
const QS = Object.fromEntries(Object.entries(ALL).map(([r, v]) => [r, Object.fromEntries(v.ids.map((id) => [id, `question ${id}`]))]));
const OPTS = { fuN: 2, fullN: 7 };
const ORDERS = { 1: ['b1', 'h40d', 's50m'], 2: ['h40d', 's50m', 'b1'], 3: ['s50m', 'b1', 'h40d'], 4: ['b1', 'h40d', 's50m'] };

function setup({ mutate } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'export-g-test-')); fs.mkdirSync(path.join(root, 'out'));
  const write = (id, repeat, ids, hdr = {}, recs = {}) => {
    const records = Object.entries(ALL).flatMap(([r, v]) => v.ids.filter((x) => ids(x)).map((x) => ({ id: x, roster: r, mode: 'NAT', status: 'ok', spoken: `answer text for ${x}`, ...(recs[`${r}:${x}`] ?? {}) })));
    fs.writeFileSync(path.join(root, 'out', `${id}.json`), JSON.stringify({ header: { id, model: 'B', repeat, status: 'complete', ...hdr }, records }));
  };
  for (const [k, rep] of [[1, 1], [2, 2], [3, 3], [4, 4]]) write(`g-fu${k}`, rep, (x) => /F$/.test(x));
  write('g-full1', 1, () => true); write('g-full2', 3, () => true);
  mutate?.({ root, write });
  return root;
}
const fakeJudge = ({ answersFile, exportDir, tag }) => {
  const store = J(answersFile); fs.mkdirSync(exportDir, { recursive: true });
  fs.writeFileSync(path.join(exportDir, `interview60.judge.pairs.${tag}.json`), JSON.stringify({ items: Object.keys(store).map((id) => ({ id })) }));
};
const run = (root, o = {}) => X.exportG({ root, all: ALL, questions: QS, judgeExport: fakeJudge, ...OPTS, ...o });

test('exports 14 pairs files, one KEY and one seeded order covering all 14', () => {
  const root = setup(); const r = run(root);
  assert.equal(r.files, 14);
  const key = J(path.join(root, 'blind', 'KEY.json')), order = J(path.join(root, 'grade', 'order.json'));
  assert.equal(Object.keys(key).length, 14); assert.deepEqual([...order].sort(), Object.keys(key).sort());
  const fu = Object.values(key).filter((e) => e.set === 'fu'), full = Object.values(key).filter((e) => e.set === 'full');
  assert.equal(fu.length, 8); assert.equal(full.length, 6);
  assert.deepEqual([...new Set(fu.map((e) => e.roster))].sort(), ['h40d', 's50m']);
  assert.deepEqual(fu.filter((e) => e.roster === 'h40d').map((e) => e.repeat).sort(), [1, 2, 3, 4]);
  assert.deepEqual(full.filter((e) => e.roster === 'b1').map((e) => e.repeat).sort(), [1, 3]);
  assert.ok(Object.values(key).every((e) => e.model === 'B'));
  assert.equal(fs.readdirSync(path.join(root, 'grade', 'export')).length, 14);
  for (const tag of Object.keys(key)) assert.match(tag, /^[0-9a-f]{6}$/);
});

test('fu files carry only the follow-up ids; full files carry every id of the roster', () => {
  const root = setup(); run(root); const key = J(path.join(root, 'blind', 'KEY.json'));
  for (const [tag, e] of Object.entries(key)) {
    const ans = J(path.join(root, 'grade', 'answers', `interview60.answers.${tag}.json`)), ids = Object.keys(ans).sort();
    const want = ALL[e.roster].ids.filter((id) => e.set === 'full' || /F$/.test(id)).sort();
    assert.deepEqual(ids, want, `${tag} ${e.set} ${e.roster}`); assert.equal(e.n, want.length);
    for (const a of Object.values(ans)) { assert.equal(a.model, tag); assert.equal(a.q, QS[e.roster][a.id]); }
  }
});

test('nothing that names a run reaches the grader-visible files', () => {
  const root = setup(); run(root);
  for (const d of ['export', 'answers']) for (const f of fs.readdirSync(path.join(root, 'grade', d))) {
    assert.ok(!/g-fu|g-full|G-fu|G-full|GSQ|IQ3|\"arm\"|\"repeat\"/.test(f + fs.readFileSync(path.join(root, 'grade', d, f), 'utf8')), d + '/' + f + ' leaks a run name');
  }
});

test('the order is seeded: same seed and same tags give the same order, another seed another order', () => {
  const tags = () => { let i = 0; return () => String(100000 + i++); };
  const a = run(setup(), { seed: 5, newTag: tags() }), b = run(setup(), { seed: 5, newTag: tags() }), c = run(setup(), { seed: 6, newTag: tags() });
  assert.equal(a.order.length, 14); assert.deepEqual(a.order, b.order); assert.notDeepEqual(a.order, c.order);
  assert.deepEqual([...a.order].sort(), [...c.order].sort());
});

test('the order is a permutation of 14 distinct (set, repeat, roster) entries', () => {
  const root = setup(); const r = run(root); const key = J(path.join(root, 'blind', 'KEY.json'));
  assert.equal(new Set(r.order.map((t) => key[t].set + '-' + key[t].repeat + '-' + key[t].roster)).size, 14);
});

test('refuses an existing KEY (tags are never regenerated)', () => {
  const root = setup(); run(root);
  assert.throws(() => run(root), /REFUSED.*KEY\.json exists/);
});

test('refuses an incomplete run, a wrong model, a wrong repeat', () => {
  assert.throws(() => run(setup({ mutate: ({ write }) => write('g-fu3', 3, (x) => /F$/.test(x), { status: 'void-quality' }) })), /REFUSED: g-fu3 status\/model\/repeat void-quality/);
  assert.throws(() => run(setup({ mutate: ({ write }) => write('g-fu2', 2, (x) => /F$/.test(x), { model: 'Q' }) })), /REFUSED: g-fu2 .*Q/);
  assert.throws(() => run(setup({ mutate: ({ write }) => write('g-full2', 1, () => true) })), /REFUSED: g-full2 .*1/);
});

test('refuses a missing run file', () => {
  const root = setup(); fs.rmSync(path.join(root, 'out', 'g-full1.json'));
  assert.throws(() => run(root), /REFUSED.*g-full1.*missing/);
});

test('refuses wrong id sets (a missing follow-up, an extra id, a duplicate)', () => {
  assert.throws(() => run(setup({ mutate: ({ write }) => write('g-fu1', 1, (x) => x === 'B1F') })), /REFUSED: g-fu1 s50m ids differ/);
  assert.throws(() => run(setup({ mutate: ({ write }) => write('g-fu4', 4, (x) => /F$/.test(x) || x === 'B1') })), /REFUSED: g-fu4 h40d ids differ/);
  assert.throws(() => run(setup({ mutate: ({ write }) => write('g-full1', 1, (x) => x !== 'A2') })), /REFUSED: g-full1 b1 ids differ/);
  const dup = setup(); const f = path.join(dup, 'out', 'g-full2.json'), b = J(f); b.records.push({ ...b.records[0] }); fs.writeFileSync(f, JSON.stringify(b));
  assert.throws(() => run(dup), /REFUSED: g-full2 .* ids differ/);
});

test('refuses when the rosters do not hold the PREREG counts (31 follow-ups, 126 questions)', () => {
  assert.throws(() => X.exportG({ root: setup(), all: ALL, questions: QS, judgeExport: fakeJudge }), /REFUSED: .* 2 follow-ups.*31/);
  assert.throws(() => X.exportG({ root: setup(), all: ALL, questions: QS, judgeExport: fakeJudge, fuN: 2 }), /REFUSED: .* 7 .*126/);
});

test('holes: an empty spoken is not sent, is listed in the KEY and the pairs count matches', () => {
  const root = setup({ mutate: ({ write }) => write('g-full1', 1, () => true, {}, { 'b1:A2': { spoken: '  ' } }) });
  const r = run(root); assert.equal(r.holes, 1);
  const key = J(path.join(root, 'blind', 'KEY.json')); const e = Object.values(key).find((x) => x.holes.length);
  assert.deepEqual(e.holes, ['A2']); assert.equal(e.set, 'full'); assert.equal(e.roster, 'b1');
});

test('refuses when the judge export writes a pairs file with the wrong item count', () => {
  const bad = ({ answersFile, exportDir, tag }) => { fs.mkdirSync(exportDir, { recursive: true }); fs.writeFileSync(path.join(exportDir, `interview60.judge.pairs.${tag}.json`), JSON.stringify({ items: [] })); };
  assert.throws(() => run(setup(), { judgeExport: bad }), /pairs file .*0 items/);
});

test('nothing is written to out/ and no answer text is printed by the exporter', () => {
  const root = setup(); const before = fs.readdirSync(path.join(root, 'out')).sort().join();
  const logs = []; const orig = console.log; console.log = (...a) => logs.push(a.join(' '));
  try { run(root); } finally { console.log = orig; }
  assert.equal(fs.readdirSync(path.join(root, 'out')).sort().join(), before);
  assert.ok(!logs.join('\n').includes('answer text'));
});
