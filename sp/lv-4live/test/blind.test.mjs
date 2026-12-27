import test from 'node:test';
import assert from 'node:assert/strict';
import { exportBlind, ARM_ORDER, mulberry32, shuffle } from '../lib/blind-core.mjs';
import { validateVerdicts } from '../lib/verdicts.mjs';

// 40 chains of 1-3 items
const items = [], chains = [];
let n = 0;
for (let c = 0; c < 40; c++) {
  const ids = Array.from({ length: 1 + (c % 3) }, () => `I${n++}`);
  chains.push({ chain: `C${c}`, items: ids, scored: ids });
  for (const id of ids) items.push({ id, roster: 'live40', chain: `C${c}`, scored: true, noAudio: false, level: 'main', topic: 't', q: `question ${id}` });
}
const answers = Object.fromEntries(ARM_ORDER.map((arm) => [arm, Object.fromEntries(items.map((i) => [i.id, { spoken: `answer ${arm} ${i.id}` }]))]));
answers['LIVE-r2']['I3'] = { hole: 'noAnswer' };
answers.GEM['I5'] = { hole: 'empty' };

test('13 packets + 1 duplicate = 14 grader files; every chain wholly inside one packet; sizes balanced', () => {
  const r = exportBlind({ items, chains, answers, seed: 20261205, rubric: 'R' });
  assert.equal(Object.keys(r.packets).length, 14); assert.equal(r.order.length, 14);
  const dup = Object.keys(r.key.duplicateOf)[0], orig = r.key.duplicateOf[dup];
  assert.deepEqual(r.packets[dup].items, r.packets[orig].items);
  const real = Object.keys(r.packets).filter((t) => t !== dup);
  assert.equal(real.length, 13);
  for (const c of chains) assert.equal(real.filter((t) => c.items.every((id) => r.key.packets[t].includes(id))).length, 1, `chain ${c.chain} split or duplicated`);
  const sizes = real.map((t) => r.packets[t].items.length);
  assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 20, `packet sizes ${sizes}`);
  assert.equal(sizes.reduce((a, b) => a + b, 0), items.length * 5 - 2, 'answers sent = items x 5 minus holes');
});
test('holes are not sent and are listed in the key; every sent key maps to an arm', () => {
  const r = exportBlind({ items, chains, answers, seed: 20261205, rubric: 'R' });
  assert.deepEqual(r.key.holes.map((h) => `${h.arm} ${h.id}`).sort(), ['GEM I5', 'LIVE-r2 I3']);
  const all = Object.entries(r.packets).filter(([t]) => !r.key.duplicateOf[t]).flatMap(([, p]) => p.items);
  for (const a of all) { assert.ok(ARM_ORDER.includes(r.key.key[a.key])); assert.match(a.answer, new RegExp(`^answer ${r.key.key[a.key]} ${a.id}$`)); }
  assert.equal(all.filter((a) => a.id === 'I3').length, 4); assert.equal(all.filter((a) => a.id === 'I5').length, 4);
});
test('no arm-revealing field in the packet files: only key, id, kind, level, topic, question, answer; model is "blind"', () => {
  const r = exportBlind({ items, chains, answers, seed: 20261205, rubric: 'R' });
  for (const p of Object.values(r.packets)) {
    assert.deepEqual(Object.keys(p).sort(), ['items', 'model', 'rubric']); assert.equal(p.model, 'blind');
    for (const it of p.items) assert.deepEqual(Object.keys(it).sort(), ['answer', 'id', 'key', 'kind', 'level', 'question', 'topic']);
  }
  const s = JSON.stringify(Object.values(r.packets).map((p) => ({ ...p, items: p.items.map(({ answer, ...rest }) => rest) })));
  assert.doesNotMatch(s, /LIVE|QWEN|GEM/);
});
test('the arm order within an item is shuffled (not always the same), and the export is reproducible from the seed', () => {
  const a = exportBlind({ items, chains, answers, seed: 20261205, rubric: 'R' }), b = exportBlind({ items, chains, answers, seed: 20261205, rubric: 'R' });
  assert.deepEqual(a.key, b.key); assert.deepEqual(a.order, b.order);
  const firsts = new Set(items.map((i) => a.key.key[`${i.id}#1`]));
  assert.ok(firsts.size >= 4, `first-position arms ${[...firsts]}`);
  const c = exportBlind({ items, chains, answers, seed: 1, rubric: 'R' });
  assert.notDeepEqual(a.key.key, c.key.key);
});
test('a no-audio item is not exported and not a hole; an arm missing an item refuses', () => {
  const its = items.map((i) => (i.id === 'I7' ? { ...i, noAudio: true } : i));
  const r = exportBlind({ items: its, chains, answers, seed: 20261205, rubric: 'R' });
  assert.ok(!Object.values(r.packets).some((p) => p.items.some((x) => x.id === 'I7')));
  assert.ok(!r.key.holes.some((h) => h.id === 'I7')); assert.deepEqual(r.key.noAudio, ['I7']);
  const bad = structuredClone(answers); delete bad.GEM.I9;
  assert.throws(() => exportBlind({ items, chains, answers: bad, seed: 20261205, rubric: 'R' }), /GEM has no entry for I9/);
});
test('validateVerdicts: missing keys, out-of-range and non-integer scores are bad', () => {
  const ok = { correctness: 2, on_topic: 2, delivery: 1, reason: 'x' };
  assert.equal(validateVerdicts({ a: ok, b: ok }, ['a', 'b']).valid, true);
  assert.deepEqual(validateVerdicts({ a: ok }, ['a', 'b']).missing, ['b']);
  assert.deepEqual(validateVerdicts({ a: ok, b: { ...ok, delivery: 3 } }, ['a', 'b']).malformed, ['b']);
  assert.deepEqual(validateVerdicts({ a: ok, b: { ...ok, correctness: 1.5 } }, ['a', 'b']).malformed, ['b']);
  assert.deepEqual(validateVerdicts({ a: ok, b: { correctness: 2 } }, ['a', 'b']).malformed, ['b']);
  assert.equal(validateVerdicts(null, ['a']).valid, false);
});
test('mulberry32 / shuffle are deterministic', () => {
  assert.deepEqual(shuffle([1, 2, 3, 4, 5], mulberry32(7)), shuffle([1, 2, 3, 4, 5], mulberry32(7)));
});
