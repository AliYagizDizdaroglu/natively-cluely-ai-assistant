import test from 'node:test';
import assert from 'node:assert/strict';
import { binomTailGE, signTestTwoSided, chiSquareSf, rng, pctIdx, median, p90, p10 } from '../lib/stats.mjs';
const close = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

test('binomTailGE exact', () => { close(binomTailGE(5, 10), 0.623046875); close(binomTailGE(0, 4), 1); close(binomTailGE(5, 5), 1 / 32); });
test('signTest exact two-sided', () => { close(signTestTwoSided(8, 2), 0.109375); close(signTestTwoSided(5, 5), 1); close(signTestTwoSided(0, 0), 1); });
test('chiSquareSf known values', () => { close(chiSquareSf(4, 2), Math.exp(-2), 1e-9); close(chiSquareSf(3.841458820694124, 1), 0.05, 1e-6); close(chiSquareSf(0, 5), 1); });
test('rng is seeded and reproducible', () => { const a = rng(1204), b = rng(1204); assert.deepEqual([a(), a(), a()], [b(), b(), b()]); assert.notEqual(rng(1)(), rng(2)()); });
test('percentiles are nearest rank (PREREG r3 2.2): element ceil(X/100 * n), 1-based', () => {
  assert.equal(pctIdx(10000, 0.3), 2999);                       // element 3000 -> index 2999
  assert.equal(pctIdx(10000, 0.95), 9499);
  assert.equal(p90([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), 9);        // ceil(9) = 9th, not the 10th
  assert.equal(p90([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]), 10);   // ceil(9.9) = 10th
  assert.equal(p10([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), 1);        // ceil(1) = 1st
  assert.equal(p90([5]), 5); assert.equal(median([3, 1, 2]), 2); assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(p90([1, Infinity]), Infinity);                   // a missing first word sorts last and is never dropped
  assert.equal(p90([1, 2, 3, 4, 5, 6, 7, 8, 9, Infinity]), 9);  // 1 of 10 infinite: p90 is still the 9th
  assert.equal(p90([1, 2, 3, 4, 5, 6, 7, 8, Infinity, Infinity]), Infinity);
});
