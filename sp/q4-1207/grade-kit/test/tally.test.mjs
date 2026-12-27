import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tallyLean } from '../tally-lean.mjs';
import { ROSTERS } from './fixtures.mjs';

// verdict classes via classOf: g = correctness 2 & on_topic 2; w = either 0; k = anything else
const G = { correctness: 2, on_topic: 2 }, K = { correctness: 1, on_topic: 2 }, W = { correctness: 0, on_topic: 2 };
const arms = ['Q38-r1', 'Q38-r3', 'Q4-r1', 'Q4-r3', 'GEM'];
const key = {}; const tagOf = (a, r) => `${a}.${r}`.replace(/[^a-z0-9.]/gi, '');
for (const a of arms) for (const r of Object.keys(ROSTERS)) key[tagOf(a, r)] = { arm: a, roster: r, kind: 'quality', holes: [] };
// GEM has a hole at H2 (not sent, not graded)
key[tagOf('GEM', 'h40d')].holes = ['H2'];
const V = (b1, h, s) => ({ b1, h40d: h, s50m: s });
const verdictsByArm = {
  'Q38-r1': V({ A1: G, A2: G, A3: K }, { H1: G, H2: W }, { S1: G, S2: G }),  // acc 5, weak 1, wrong 1
  'Q38-r3': V({ A1: G, A2: K, A3: K }, { H1: G, H2: G }, { S1: W, S2: G }),  // acc 4, weak 2, wrong 1
  'Q4-r1': V({ A1: G, A2: G, A3: G }, { H1: G, H2: G }, { S1: G, S2: K }),   // acc 6, weak 1, wrong 0
  'Q4-r3': V({ A1: G, A2: G, A3: W }, { H1: K, H2: G }, { S1: G, S2: G }),   // acc 5, weak 1, wrong 1
  GEM: V({ A1: G, A2: G, A3: G }, { H1: G }, { S1: G, S2: G }),             // acc 6, weak 0, wrong 0, hole 1
};
const verdicts = {};
for (const a of arms) for (const r of Object.keys(ROSTERS)) verdicts[tagOf(a, r)] = verdictsByArm[a][r];

test('per arm and roster: acceptable / weak / wrong / hole', () => {
  const t = tallyLean({ rosters: ROSTERS, key, verdicts });
  assert.deepEqual(t.arms['Q38-r1'].ALL, { n: 7, acceptable: 5, weak: 1, wrong: 1, hole: 0 });
  assert.deepEqual(t.arms['Q38-r3'].ALL, { n: 7, acceptable: 4, weak: 2, wrong: 1, hole: 0 });
  assert.deepEqual(t.arms['Q4-r1'].ALL, { n: 7, acceptable: 6, weak: 1, wrong: 0, hole: 0 });
  assert.deepEqual(t.arms['Q4-r3'].ALL, { n: 7, acceptable: 5, weak: 1, wrong: 1, hole: 0 });
  assert.deepEqual(t.arms.GEM.ALL, { n: 7, acceptable: 6, weak: 0, wrong: 0, hole: 1 });
  assert.deepEqual(t.arms['Q38-r1'].h40d, { n: 2, acceptable: 1, weak: 0, wrong: 1, hole: 0 });
  assert.deepEqual(t.arms.GEM.h40d, { n: 2, acceptable: 1, weak: 0, wrong: 0, hole: 1 });
});

test('paired difference Q4 - Q38 (mean of 2 runs) with each model run-to-run noise |r1 - r3|', () => {
  const t = tallyLean({ rosters: ROSTERS, key, verdicts });
  // Q4 mean acc (6+5)/2 = 5.5 ; Q38 mean acc (5+4)/2 = 4.5 -> +1.0 ; noise Q4 |6-5| = 1, Q38 |5-4| = 1
  assert.equal(t.paired.ALL.q4Mean, 5.5);
  assert.equal(t.paired.ALL.q38Mean, 4.5);
  assert.equal(t.paired.ALL.diff, 1);
  assert.equal(t.paired.ALL.noiseQ4, 1);
  assert.equal(t.paired.ALL.noiseQ38, 1);
  // h40d: Q4 (1+2)... Q4-r1 h40d acc 2, Q4-r3 acc 1 -> 1.5 ; Q38 r1 acc 1, r3 acc 2 -> 1.5
  assert.equal(t.paired.h40d.diff, 0);
  assert.equal(t.paired.h40d.noiseQ4, 1);
  assert.equal(t.wrongPerArm['Q38-r1'], 1);
  assert.equal(t.wrongPerArm.GEM, 0);
});

test('refuses: ungraded tag, answered item with no verdict, verdict for a hole, unknown id, unreadable verdict', () => {
  const v = { ...verdicts }; delete v[tagOf('Q4-r1', 'b1')];
  assert.throws(() => tallyLean({ rosters: ROSTERS, key, verdicts: v }), /ungraded/);
  const v2 = { ...verdicts, [tagOf('Q4-r1', 'b1')]: { A1: G, A2: G } };
  assert.throws(() => tallyLean({ rosters: ROSTERS, key, verdicts: v2 }), /A3/);
  const v3 = { ...verdicts, [tagOf('GEM', 'h40d')]: { H1: G, H2: G } };
  assert.throws(() => tallyLean({ rosters: ROSTERS, key, verdicts: v3 }), /H2.*hole|hole.*H2/);
  const v4 = { ...verdicts, [tagOf('GEM', 'h40d')]: { H1: G, ZZ: G } };
  assert.throws(() => tallyLean({ rosters: ROSTERS, key, verdicts: v4 }), /ZZ/);
  const v5 = { ...verdicts, [tagOf('GEM', 'h40d')]: { H1: { correctness: 7, on_topic: 2 } } };
  assert.throws(() => tallyLean({ rosters: ROSTERS, key, verdicts: v5 }), /H1/);
});
