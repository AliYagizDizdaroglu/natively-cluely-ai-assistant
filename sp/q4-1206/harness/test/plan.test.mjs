import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCKS, kindOf, expectedE, planLaunch, canStart, parseStopAt, rosterOrder, verifyFrozen } from '../lib/plan.mjs';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto';

test('block table: 12 timed blocks + coding, models and modes as PREREG 1.4', () => {
  const by = Object.fromEntries(BLOCKS.map((b) => [b.no, b]));
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14].map((n) => by[n].model), ['Q', 'B', 'B', 'B', 'Q', 'Q', 'Q', 'B', 'B', 'Q', 'Q', 'B', 'BQ']);
  assert.deepEqual([1, 2, 3, 6, 9, 10, 11, 12].map((n) => by[n].mode), ['NAT', 'NAT', 'ER', 'ER', 'NAT', 'NAT', 'NAT', 'NAT']);
  assert.deepEqual([1, 2, 3, 6, 9, 10, 11, 12].map((n) => by[n].repeat), [1, 1, 2, 2, 3, 3, 4, 4]);
  assert.equal(by[7].broadcast, true); assert.equal(by[8].broadcast, true); assert.equal(by[9].broadcast, false);
});
test('kinds for the per-block time rule', () => {
  assert.equal(kindOf(1), 'NAT-quality'); assert.equal(kindOf(12), 'NAT-quality'); assert.equal(kindOf(3), 'ER-quality'); assert.equal(kindOf(6), 'ER-quality');
  assert.equal(kindOf(4), 'speed'); assert.equal(kindOf(5), 'speed'); assert.equal(kindOf(7), 'LOAD'); assert.equal(kindOf(14), 'coding'); assert.equal(kindOf(0), 'preflight');
});
test('roster order rotates by repeat', () => {
  assert.deepEqual(rosterOrder(1), ['b1', 'h40d', 's50m']); assert.deepEqual(rosterOrder(2), ['h40d', 's50m', 'b1']);
  assert.deepEqual(rosterOrder(3), ['s50m', 'b1', 'h40d']); assert.deepEqual(rosterOrder(4), ['b1', 'h40d', 's50m']);
});
test('E(set) reproduces the PREREG worked numbers (352 / 328 / 317 / 260 min)', () => {
  const nos = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const r = Math.round;
  assert.equal(r(expectedE({ nos: [...nos(0, 12), 14], ovl: true })), 352);
  assert.equal(r(expectedE({ nos: nos(0, 12), ovl: true })), 328);
  assert.equal(r(expectedE({ nos: nos(0, 12), ovl: false })), 317);
  assert.equal(r(expectedE({ nos: nos(0, 10), ovl: false })), 260);
});
test('launch cut: drop 14, then OVL, then the 11+12 pair, stopping as soon as E <= T; log what dropped', () => {
  const T = (min) => planLaunch({ T: min });
  assert.deepEqual(T(400).dropped, []);                              // everything fits
  assert.deepEqual(T(340).dropped, ['14']);                          // 352 > 340 >= 328
  assert.deepEqual(T(320).dropped, ['14', 'OVL']);                   // 328 > 320 >= 317
  assert.deepEqual(T(300).dropped, ['14', 'OVL', '11+12']);          // 317 > 300 >= 260
  const tight = T(200);                                              // nothing more than the three drops; runs in table order
  assert.deepEqual(tight.dropped, ['14', 'OVL', '11+12']); assert.equal(tight.overrun, true);
  assert.ok(!T(340).blocks.some((b) => b.no === 14)); assert.ok(T(320).blocks.find((b) => b.no === 4).ovl === false);
  assert.ok(!T(300).blocks.some((b) => b.no === 11 || b.no === 12));
  assert.ok(T(400).blocks.some((b) => b.no === 14) && T(400).blocks.find((b) => b.no === 4).ovl === true);
});
test('per-block time rule: 1.1 x last same-kind duration (first of kind: estimate); pair uses the sum', () => {
  const b = (n) => BLOCKS.find((x) => x.no === n);
  assert.equal(canStart({ blocks: [b(1)], leftMin: 27.4, history: {} }), false);        // estimate 25 x 1.1 = 27.5
  assert.equal(canStart({ blocks: [b(1)], leftMin: 27.6, history: {} }), true);
  assert.equal(canStart({ blocks: [b(2)], leftMin: 30, history: { 'NAT-quality': 30 } }), false); // last same kind took 30 -> 33
  assert.equal(canStart({ blocks: [b(2)], leftMin: 33.1, history: { 'NAT-quality': 30 } }), true);
  assert.equal(canStart({ blocks: [b(11), b(12)], leftMin: 54, history: {} }), false);   // (25 + 25) x 1.1 = 55
  assert.equal(canStart({ blocks: [b(11), b(12)], leftMin: 55.1, history: {} }), true);
  assert.equal(canStart({ blocks: [{ ...b(4), ovl: false }], leftMin: 11.1, history: {} }), true);  // 10 x 1.1 = 11 without OVL
  assert.equal(canStart({ blocks: [{ ...b(4), ovl: false }], leftMin: 10.9, history: {} }), false);
});
test('stop-at HH:MM resolves to the next occurrence after now', () => {
  const now = new Date(2026, 11, 4, 22, 30);
  assert.equal(parseStopAt('08:30', now).getTime(), new Date(2026, 11, 5, 8, 30).getTime());
  assert.equal(parseStopAt('23:00', now).getTime(), new Date(2026, 11, 4, 23, 0).getTime());
  assert.throws(() => parseStopAt('8h30', now), /stop-at/);
});
test('frozen PREREG hash gate: refuses on a different hash, accepts the right one', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bqf-')), 'PREREG.frozen.md'); fs.writeFileSync(f, 'abc');
  const h = crypto.createHash('sha256').update('abc').digest('hex').toUpperCase();
  assert.equal(verifyFrozen(f, h), h);
  assert.throws(() => verifyFrozen(f, 'E719E8F9AD01EDB0781285856D649A22767476E40C4AFC7CF2745D61FE6E9477'), /REFUSED/);
});
