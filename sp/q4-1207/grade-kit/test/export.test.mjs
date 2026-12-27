import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exportLean } from '../export-lean.mjs';
import { ROSTERS, QUESTIONS, LV_ITEMS, makeBlocks, makeGem, fakeJudge } from './fixtures.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lean-'));
const run = (o = {}) => { const outDir = o.outDir ?? tmp(); const r = exportLean({ blocks: makeBlocks(o.blocksOpt), rosters: ROSTERS, questions: QUESTIONS, gem: makeGem(o.gemHoles), lvItems: LV_ITEMS, outDir, judgeExport: fakeJudge, seed: 1207, ...o.over }); return { outDir, r }; };
const pairs = (outDir) => fs.readdirSync(path.join(outDir, 'grade', 'export')).filter((f) => f.includes('.pairs.'));

test('15 pairs files (5 arms x 3 rosters), unique 6-hex tags, order is a permutation', () => {
  const { outDir } = run();
  assert.equal(pairs(outDir).length, 15);
  const key = JSON.parse(fs.readFileSync(path.join(outDir, 'blind', 'KEY.json'), 'utf8'));
  const tags = Object.keys(key);
  assert.equal(tags.length, 15);
  assert.equal(new Set(tags).size, 15);
  for (const t of tags) assert.match(t, /^[0-9a-f]{6}$/);
  const order = JSON.parse(fs.readFileSync(path.join(outDir, 'grade', 'order.json'), 'utf8'));
  assert.deepEqual([...order].sort(), [...tags].sort());
  const arms = new Set(Object.values(key).map((e) => e.arm));
  assert.deepEqual([...arms].sort(), ['GEM', 'Q38-r1', 'Q38-r3', 'Q4-r1', 'Q4-r3']);
  assert.equal(Object.values(key).filter((e) => e.roster === 'b1').length, 5);
});

test('KEY lives outside the grader folder; pairs files carry only the tag (no arm names)', () => {
  const { outDir } = run();
  const keyPath = path.resolve(outDir, 'blind', 'KEY.json');
  assert.ok(fs.existsSync(keyPath));
  assert.ok(!keyPath.startsWith(path.resolve(outDir, 'grade') + path.sep));
  for (const f of pairs(outDir)) {
    const text = fs.readFileSync(path.join(outDir, 'grade', 'export', f), 'utf8');
    assert.ok(!/Q38|Q4-|GEM-|"GEM"/.test(text.replace(/answer GEM/g, 'answer G')), `arm label leaked into ${f}`);
  }
});

test('answers: Q/B text comes from the blocks, GEM from the lv-1205 arm, per roster', () => {
  const { outDir } = run();
  const key = JSON.parse(fs.readFileSync(path.join(outDir, 'blind', 'KEY.json'), 'utf8'));
  const tagOf = (arm, roster) => Object.entries(key).find(([, e]) => e.arm === arm && e.roster === roster)[0];
  const p = (tag) => JSON.parse(fs.readFileSync(path.join(outDir, 'grade', 'export', `interview60.judge.pairs.${tag}.json`), 'utf8')).items;
  assert.deepEqual(p(tagOf('Q4-r3', 'h40d')).map((i) => i.answer), ['answer B3 H1', 'answer B3 H2']);
  assert.deepEqual(p(tagOf('Q38-r1', 'b1')).map((i) => i.answer), ['answer Q1 A1', 'answer Q1 A2', 'answer Q1 A3']);
  assert.deepEqual(p(tagOf('GEM', 's50m')).map((i) => i.answer), ['answer GEM S1', 'answer GEM S2']);
});

test('holes: empty spoken is not sent, is recorded in KEY, counted in totals', () => {
  const { outDir, r } = run({ gemHoles: ['H2'], blocksOpt: { holes: ['b9/s50m:S1'] } });
  const key = JSON.parse(fs.readFileSync(path.join(outDir, 'blind', 'KEY.json'), 'utf8'));
  const gemH = Object.values(key).find((e) => e.arm === 'GEM' && e.roster === 'h40d');
  assert.deepEqual(gemH.holes, ['H2']);
  const q4s = Object.values(key).find((e) => e.arm === 'Q4-r3' && e.roster === 's50m');
  assert.deepEqual(q4s.holes, ['S1']);
  const tag = Object.entries(key).find(([, e]) => e === gemH)[0];
  const items = JSON.parse(fs.readFileSync(path.join(outDir, 'grade', 'export', `interview60.judge.pairs.${tag}.json`), 'utf8')).items;
  assert.deepEqual(items.map((i) => i.id), ['H1']);
  assert.equal(r.holes, 2);
  assert.equal(r.files, 15);
});

test('refuses on id mismatch: GEM id set, lv-1205 scored set, block records', () => {
  const gem = makeGem(); delete gem.H2;
  assert.throws(() => run({ over: { gem } }), /GEM.*H2|H2.*GEM/);
  const gem2 = { ...makeGem(), ZZ: { spoken: 'x' } };
  assert.throws(() => run({ over: { gem: gem2 } }), /ZZ/);
  assert.throws(() => run({ over: { lvItems: LV_ITEMS.filter((i) => i.id !== 'S2') } }), /S2/);
  const gem3 = { ...makeGem(), H1: { ttftMs: 1 } };
  assert.throws(() => run({ over: { gem: gem3 } }), /H1/);
  const blocks = makeBlocks(); blocks[2].records.pop();
  assert.throws(() => run({ over: { blocks } }), /b2.*(S2|record)|record.*b2/);
  const blocks2 = makeBlocks(); blocks2[0].records.push({ id: 'EXTRA', roster: 'b1', status: 'ok', spoken: 'x' });
  assert.throws(() => run({ over: { blocks: blocks2 } }), /EXTRA/);
});

test('refuses on wrong block metadata: model, repeat, status, kind, too old', () => {
  const mut = (fn) => { const b = makeBlocks(); fn(b); return b; };
  assert.throws(() => run({ over: { blocks: mut((b) => { b[0].header.model = 'B'; }) } }), /b1/);
  assert.throws(() => run({ over: { blocks: mut((b) => { b[1].header.repeat = 2; }) } }), /b10/);
  assert.throws(() => run({ over: { blocks: mut((b) => { b[2].header.status = 'void-external'; }) } }), /b2/);
  assert.throws(() => run({ over: { blocks: mut((b) => { b[3].header.kind = 'ER-quality'; }) } }), /b9/);
  assert.throws(() => run({ over: { blocks: mut((b) => { b[0].header.startedAtMs = Date.parse('2026-12-06T08:00:00Z'); }) } }), /b1.*(old|before)/);
  assert.throws(() => run({ over: { blocks: makeBlocks().slice(1) } }), /b1/);
});

test('refuses to overwrite an existing KEY', () => {
  const { outDir } = run();
  assert.throws(() => run({ outDir }), /REFUSED.*KEY/);
});
