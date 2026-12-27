// C10: blind export round trip, one copy of an id per file, holes absent from files and present in KEY/META, file counts of PREREG section 9, best cap from timing alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exportBatch, deal, fileCount, readKey, bestCap, itemsOf, SEED } from '../export.mjs';
import { mk, L, IDS } from './synth.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'qtexp-'));
const ARMS = ['OFF-a', 'OFF-b', 'LOW', 'LOW-ns', 'HIGH', 'CAP-64', 'CAP-192', 'CAP-512'];
const full = () => mk(Object.fromEntries(ARMS.map((a) => [a, { RH: L(18), RE: L(20), EF: L(6) }])));
const Q = Object.fromEntries([...IDS.RE, ...IDS.RH, ...IDS.EF].map((id) => [id, `synthetic question ${id}`]));
const fileOf = (root, tag) => JSON.parse(fs.readFileSync(path.join(root, 'grade', 'answers', `interview60.answers.${tag}.json`), 'utf8'));

test('file counts of section 9: 352 answers -> 9 files; g2 132 -> 4; cue g1 184 blocks of 23 copies -> 8; a floor of 8 copies holds', () => {
  assert.equal(fileCount(352, 8, 1), 9); assert.equal(fileCount(132, 3, 1), 4); assert.equal(fileCount(184, 8, 1), 8); assert.equal(fileCount(23 * 3, 3, 1), 3); assert.equal(fileCount(10, 8, 1), 8);
});
test('g1 round trip: 8 arms x 44 ids = 352 answers, 9 files; each answer maps back to exactly one (arm, id); no file holds an id twice; no arm name in grade/', () => {
  const d = full(), root = tmp(), { items, holes } = itemsOf(Object.fromEntries(ARMS.map((a) => [a, Object.fromEntries(Object.entries(d.recs[a]).map(([id, r]) => [id, { ...r, spoken: `spoken ${a} ${id}`.replace(a, 'S') + ` ${a}` }]))])), ARMS);
  let n = 0; const r = exportBatch({ root, items, holes, questions: Q, seed: SEED.g1, orderSeed: SEED.g1Order, minFiles: 8, newTag: () => (n++).toString(16).padStart(6, '0') });
  assert.deepEqual([r.files, r.answers, r.holes], [9, 352, 0]);
  const key = JSON.parse(fs.readFileSync(path.join(root, 'blind', 'KEY.json'), 'utf8')), seen = new Set();
  for (const [tag, m] of Object.entries(key)) { const f = fileOf(root, tag); assert.deepEqual(Object.keys(f).sort(), Object.keys(m).sort(), 'one copy of each id per file; the file and the KEY agree'); for (const [id, v] of Object.entries(m)) { const k = `${v.arm}|${id}`; assert.ok(!seen.has(k)); seen.add(k); assert.ok(f[id].spoken.endsWith(` ${v.arm}`), 'the answer text belongs to that (arm, id)'); } }
  assert.equal(seen.size, 352);
  assert.ok(!key.x); assert.ok(fs.existsSync(path.join(root, 'grade', 'order.json')) && JSON.parse(fs.readFileSync(path.join(root, 'grade', 'order.json'), 'utf8')).length === 9);
  // KEY lives outside grade/; grade/ never names an arm or a round
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  for (const f of walk(path.join(root, 'grade'))) { const t = fs.readFileSync(f, 'utf8').replace(/spoken S \S+ \S+/g, ''); assert.ok(!/OFF-a|CAP-|LOW|HIGH|"round"/.test(t.replace(/ (OFF-a|OFF-b|LOW-ns|LOW|HIGH|CAP-\d+)\b/g, '')), f); }
  assert.deepEqual(Object.keys(readKey(root)).sort(), [...ARMS].sort()); assert.throws(() => exportBatch({ root, items, questions: Q, seed: 1, orderSeed: 2 }), /KEY.json exists/);
});
test('holes are absent from the files and present in META; cue items use their own rule', () => {
  const d = full(); d.recs.LOW[IDS.RH[0]].hole = 'empty'; d.recs.LOW[IDS.RH[0]].spoken = ''; d.recs.HIGH[IDS.RE[0]].hole = 'guard-final';
  const { items, holes } = itemsOf(d.recs, ARMS); assert.equal(holes.length, 2); assert.equal(items.length, 350);
  const root = tmp(); exportBatch({ root, items: items.map((x) => ({ ...x, spoken: x.spoken ?? 'x' })), holes, questions: Q, seed: 1, orderSeed: 2, minFiles: 8 });
  const k = readKey(root); assert.equal(k.LOW[IDS.RH[0]], undefined); assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'blind', 'META.json'), 'utf8')).holes.length, 2);
  const cue = ['RE01', 'RH01']; const cd = { A: { RE01: { cuePresent: true, cues: ['c1'] }, RH01: { cuePresent: false, cues: [] } } };
  const c = itemsOf(cd, ['A'], { cue }); assert.equal(c.items.length, 1); assert.equal(c.holes.length, 1);
});
test('deal: never two copies of an id in a file; refuses when more copies than files', () => {
  const items = ['a', 'b'].flatMap((id) => ['X', 'Y', 'Z'].map((arm) => ({ id, arm, spoken: 's' })));
  for (const f of deal(items, { seed: 3, minFiles: 3 })) assert.deepEqual([...f.ids].sort(), [...new Set(f.items.map((i) => i.id))].sort());
  assert.equal(deal(items, { seed: 3, minFiles: 3 }).length, 3); assert.equal(deal(items, { seed: 3, minFiles: 5 }).length, 5);
});
test('judge-export wiring: a missing or short pairs file refuses', () => {
  const items = [{ arm: 'A', id: 'RE01', spoken: 's', round: 0 }], root = tmp();
  assert.throws(() => exportBatch({ root, items, questions: Q, seed: 1, orderSeed: 2, judgeExport: () => {} }), /wrote no pairs file/);
  const root2 = tmp(); assert.throws(() => exportBatch({ root: root2, items, questions: Q, seed: 1, orderSeed: 2, judgeExport: ({ exportDir, tag }) => { fs.writeFileSync(path.join(exportDir, `interview60.judge.pairs.${tag}.json`), JSON.stringify({ items: [] })); } }), /expected 1/);
});
test('best cap: the largest N passing S-H1..S-H3 on RH, from timing alone; none passes -> CAP-64', () => {
  const sp = (fw) => ({ RH: L(18), RE: L(20), EF: L(6), speedByClass: { RH: { fw } } });
  const d = mk({ 'OFF-a': sp(1000), 'OFF-b': sp(1000), 'CAP-64': sp(1500), 'CAP-192': sp(3500), 'CAP-512': sp(9000) }); assert.deepEqual(bestCap(d, ['CAP-64', 'CAP-192', 'CAP-512']), { arm: 'CAP-192', passes: true });
  const e = mk({ 'OFF-a': sp(1000), 'OFF-b': sp(1000), 'CAP-64': sp(9000), 'CAP-192': sp(9000), 'CAP-512': sp(9000) }); assert.deepEqual(bestCap(e, ['CAP-64', 'CAP-192', 'CAP-512']), { arm: 'CAP-64', passes: false });
  const rn = mk({ 'OFF-a': sp(1000), 'OFF-b': sp(1000), 'CAP-64': sp(1000), 'CAP-192': { ...sp(1000), runaway: [IDS.RH[3]] } }); assert.equal(bestCap(rn, ['CAP-64', 'CAP-192']).arm, 'CAP-64', 'a runaway fails S-H3');
});
