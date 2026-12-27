// PREREG amendment 3: a G run's VRAM peak is recomputed from gpu.jsonl AFTER the previous model's unload (memMB <= S0 baseline + 1,024).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const NIGHT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = await import(pathToFileURL(path.join(NIGHT, 'tally-q4.mjs')).href);
const W = { startedAtMs: 1000, endedAtMs: 2000 }, BASE = 1000;
const S = (...p) => p.map(([t, memMB]) => ({ t, memMB, tempC: 50 }));

test('ownPeak: handoff present -> inherited high samples before the drop are excluded', () => {
  const r = T.ownPeak(S([1100, 15326], [1200, 15300], [1300, 1500], [1400, 14482], [1500, 14000]), W, BASE);
  assert.deepEqual(r, { peakMiB: 14482, handoffSeen: true });
});
test('ownPeak: handoff absent -> old full-window peak, flagged', () => {
  const r = T.ownPeak(S([1100, 15326], [1400, 14482]), W, BASE);
  assert.deepEqual(r, { peakMiB: 15326, handoffSeen: false });
});
test('ownPeak: memMB == baseline + 1024 counts as gone; baseline + 1025 does not', () => {
  assert.deepEqual(T.ownPeak(S([1100, 15000], [1200, BASE + 1024], [1300, 9000]), W, BASE), { peakMiB: 9000, handoffSeen: true });
  assert.equal(T.ownPeak(S([1100, 15000], [1200, BASE + 1025], [1300, 9000]), W, BASE).handoffSeen, false);
});
test('ownPeak: samples outside [startedAtMs, endedAtMs] are ignored (edges inclusive); unsorted input is fine', () => {
  const r = T.ownPeak(S([2001, 30000], [1500, 8000], [500, 100], [900, 20000], [1000, 15000], [2000, 8100], [1100, 1200]), W, BASE);
  assert.deepEqual(r, { peakMiB: 8100, handoffSeen: true });
});
test('ownPeak: no sample in the window refuses', () => {
  assert.throws(() => T.ownPeak(S([5, 1]), W, BASE), /REFUSED/);
});
test('ownPeak: a baseline that is not a number refuses', () => {
  assert.throws(() => T.ownPeak(S([1100, 1]), W, undefined), /REFUSED/);
});
