// The tally and the simulation must not disagree: run sim-gates.mjs's OWN verdict() (extracted from its source text) against
// lib/gates.mjs on a grid of (D* percentiles, wrong counts, stable-wrong counts, category flags), rule A = the frozen rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { qualityGates, decide } from '../lib/gates.mjs';
import { binomTailGE } from '../lib/stats.mjs';

const src = fs.readFileSync(new URL('../sim-gates.mjs', import.meta.url), 'utf8');
const start = src.indexOf('function verdict(r, c) {'), end = src.indexOf('const CFGS = [];');
assert.ok(start > 0 && end > start, 'verdict() found in sim-gates.mjs');
const simVerdict = new Function(`${src.slice(start, end)}; return verdict;`)();
const RULE_A = { boot: 'qr', lvl: 3, delta: 3, k: 5, sw: 1, catD: 10, catW: 5 };   // PREREG 3.1/3.3 as frozen: P30 >= -3, W+5, SW+1, D < -10 / W+5

test('the frozen thresholds equal sim-gates rule A (lvl 3 = the 30th percentile)', () => {
  assert.ok(/const LOWQ = \[0\.05, 0\.10, 0\.20, 0\.30\]/.test(src));
});
test('tally gates and sim-gates verdict() agree on a grid (S/K/I)', () => {
  let n = 0;
  for (const p30 of [-6, -3.01, -3, -2.99, 0]) for (const p95 of [-4, -3.01, -3, -1, 2]) for (const [WB, WQ] of [[0, 0], [3, 0], [4, 0], [5, 0], [6, 0], [5, 3], [8, 3], [9, 3], [12, 12], [2, 9]]) for (const [SWB, SWQ] of [[0, 0], [1, 0], [2, 0], [3, 1], [2, 2]]) for (const cat of [{ D: -5, dW: 0 }, { D: -10, dW: 0 }, { D: -10.1, dW: 0 }, { D: 0, dW: 4 }, { D: 0, dW: 5 }]) {
    const pW = binomTailGE(WB, WB + WQ);
    const sim = simVerdict({ qr: { low: [0, 0, 0, p30], up95: p95 }, q: { low: [0, 0, 0, p30], up95: p95 }, pW, SW: [SWQ, SWB], W: [WQ, WB], cat: [cat] }, RULE_A);
    const q = { R: 4, D: 0, ci: { p30, p95 }, W: { B: WB, Q: WQ }, SW: { B: SWB, Q: SWQ }, categories: { c: { n: 20, D: cat.D, W: { B: cat.dW, Q: 0 } } } };
    const g = qualityGates(q, { g1ok: true }), states = [g.Q1, g.W1, g.W2, g.cat].map((x) => x.state);
    const mine = states.includes('KEEP') ? 'K' : states.every((s) => s === 'PASS') ? 'S' : 'I';
    assert.equal(mine, sim, JSON.stringify({ p30, p95, WB, WQ, SWB, SWQ, cat, states }));
    n++;
  }
  assert.ok(n > 1000);
});
