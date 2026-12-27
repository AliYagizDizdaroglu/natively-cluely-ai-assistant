import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { exportBlind, assertSameKeySets, seededShuffle } from '../export-blind.mjs';
import { mkRosters, synth } from './synth.mjs';

const R = mkRosters();
const questions = Object.fromEntries(Object.entries(R).map(([r, o]) => [r, Object.fromEntries(o.ids.map((id) => [id, `Question text for ${id}?`]))]));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bqx-'));

test('blind export: 24 quality files + 2 calibration copies, random unique 6-hex tags, KEY outside the grader files, no model label in any pairs file', () => {
  const out = tmp(); const s = synth(R);
  const r = exportBlind({ blocks: s.blocks, rosters: R, questions, outDir: out });
  const key = JSON.parse(fs.readFileSync(path.join(out, 'blind', 'KEY.json'), 'utf8'));
  const tags = Object.keys(key); assert.equal(tags.length, 26); assert.equal(new Set(tags).size, 26);
  assert.ok(tags.every((t) => /^[0-9a-f]{6}$/.test(t)));
  assert.equal(Object.values(key).filter((e) => e.kind === 'quality').length, 24); assert.equal(Object.values(key).filter((e) => e.kind === 'calib').length, 2);
  const calib = Object.entries(key).filter(([, e]) => e.kind === 'calib');
  for (const [, e] of calib) { assert.equal(e.roster, 'b1'); assert.equal(e.repeat, 1); assert.equal(key[e.of].roster, 'b1'); assert.equal(key[e.of].repeat, 1); }
  assert.deepEqual(calib.map(([, e]) => e.model).sort(), ['B', 'Q']);
  for (const t of tags) {
    const f = path.join(out, 'grade', 'export', `interview60.judge.pairs.${t}.json`); assert.ok(fs.existsSync(f), t);
    const txt = fs.readFileSync(f, 'utf8'); const j = JSON.parse(txt);
    assert.ok(j.items.length > 0); assert.ok(j.items.every((i) => i.model === t));
    assert.ok(!/bonsai|qwen|\bb(1[0-4]|[1-9])\b/i.test(JSON.stringify(j.items)) && !/bonsai|qwen/i.test(f) && !/bonsai|qwen/i.test(j.rubric), 'no arm/block label in items, rubric or file name');
    assert.ok(txt.length > 0);
  }
  assert.equal(r.order.length, 26); assert.deepEqual([...r.order].sort(), [...tags].sort());
  assert.ok(fs.existsSync(path.join(out, 'grade', 'order.json')));
  // sizes: 43/44/39 delivered answers per file
  const sizes = Object.entries(key).filter(([, e]) => e.kind === 'quality').map(([t, e]) => [e.roster, JSON.parse(fs.readFileSync(path.join(out, 'grade', 'export', `interview60.judge.pairs.${t}.json`), 'utf8')).items.length]);
  for (const [roster, n] of sizes) assert.equal(n, R[roster].ids.length);
});
test('a missing / empty answer is NOT in the pairs file (the tally scores it wrong from the roster)', () => {
  const out = tmp(); const s = synth(R, { edit: (b) => { if (b.header.blockNo === 2) { const q = b.records.find((x) => x.roster === 'b1' && x.id === 'x0'); q.status = 'empty'; q.spoken = ''; } } });
  exportBlind({ blocks: s.blocks, rosters: R, questions, outDir: out });
  const key = JSON.parse(fs.readFileSync(path.join(out, 'blind', 'KEY.json'), 'utf8'));
  const tag = Object.entries(key).find(([, e]) => e.kind === 'quality' && e.model === 'B' && e.repeat === 1 && e.roster === 'b1')[0];
  assert.equal(JSON.parse(fs.readFileSync(path.join(out, 'grade', 'export', `interview60.judge.pairs.${tag}.json`), 'utf8')).items.length, 42);
});
test('voided blocks are not exported; their completed re-run is', () => {
  const out = tmp(); const base = synth(R);
  const rerun = { header: { ...base.blocks.find((b) => b.header.blockNo === 9).header, id: 'b9-rerun', rerunOf: 9, startedAtMs: 99999 }, records: base.blocks.find((b) => b.header.blockNo === 9).records };
  const s = synth(R, { edit: (b) => { if (b.header.blockNo === 9 && !b.header.rerunOf) b.header.status = 'void-external'; }, extraBlocks: [rerun] });
  exportBlind({ blocks: s.blocks, rosters: R, questions, outDir: out });
  const key = JSON.parse(fs.readFileSync(path.join(out, 'blind', 'KEY.json'), 'utf8'));
  assert.ok(Object.values(key).some((e) => e.block === 'b9-rerun')); assert.ok(!Object.values(key).some((e) => e.block === 'b9'));
});
test('refuses to overwrite an existing KEY (blind tags are never regenerated)', () => {
  const out = tmp(); const s = synth(R); exportBlind({ blocks: s.blocks, rosters: R, questions, outDir: out });
  assert.throws(() => exportBlind({ blocks: s.blocks, rosters: R, questions, outDir: out }), /KEY.json exists/);
});
test('key-set assertion: pairs files whose item fields differ are refused', () => {
  assert.doesNotThrow(() => assertSameKeySets({ a: [{ id: 1, question: 'q', answer: 'a', model: 'a' }], b: [{ model: 'b', answer: 'a', id: 2, question: 'q' }] }));
  assert.throws(() => assertSameKeySets({ a: [{ id: 1, question: 'q' }], b: [{ id: 1, question: 'q', extra: 1 }] }), /key set/);
});
test('seeded shuffle is deterministic and a permutation', () => {
  const a = seededShuffle(['a', 'b', 'c', 'd', 'e', 'f'], 1204), b = seededShuffle(['a', 'b', 'c', 'd', 'e', 'f'], 1204);
  assert.deepEqual(a, b); assert.deepEqual([...a].sort(), ['a', 'b', 'c', 'd', 'e', 'f']);
});
