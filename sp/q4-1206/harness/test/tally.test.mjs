import test from 'node:test';
import assert from 'node:assert/strict';
import { tallyData } from '../lib/tally-core.mjs';
import { mkRosters, synth } from './synth.mjs';

const R = mkRosters();
const run = (opts = {}, extra = {}) => { const s = synth(R, opts); return { s, t: tallyData({ rosters: R, blocks: s.blocks, key: s.key, verdicts: s.verdicts, events: s.events, nboot: 400, ...extra }) }; };

test('EQUAL pair, healthy speed/memory: every gate PASS -> SWITCH-WORTHY; D = 0', () => {
  const { t } = run();
  assert.equal(t.quality.D, 0); assert.equal(t.quality.R, 4);
  for (const [k, g] of Object.entries(t.gates)) assert.equal(g.state, 'PASS', `${k}: ${JSON.stringify(g)}`);
  assert.equal(t.decision.verdict, 'SWITCH-WORTHY');
});
test('clearly worse Bonsai (-15 good per 43 on every roster): KEEP QWEN on Q1', () => {
  const { t } = run({ good: (id, r) => (R[r].ids.indexOf(id) < 15 ? 'k' : 'g') });
  assert.equal(t.gates.Q1.state, 'KEEP'); assert.equal(t.decision.verdict, 'KEEP QWEN'); assert.ok(t.decision.keeps.includes('Q1'));
});
test('a missing answer (no verdict, record status empty) counts as WRONG with its reason', () => {
  const { t, s } = run({ good: (id, r, rep) => (r === 'b1' && id === 'x0' && rep === 1 ? undefined : 'g'), edit: (b) => { if (b.header.blockNo === 2) { const q = b.records.find((x) => x.roster === 'b1' && x.id === 'x0'); q.status = 'empty'; q.spoken = ''; q.words = 0; q.flags.empty = true; } } });
  assert.equal(t.quality.W.B, 1); assert.equal(t.quality.W.Q, 0);
  assert.equal(t.files.find((f) => f.model === 'B' && f.repeat === 1 && f.roster === 'b1').missing, 1);
  assert.deepEqual(t.missingReasons.B, { 'missing:empty': 1 });
  assert.equal(t.counts.B.empty, 1);                                   // empty-after-filter counted for 3.4
  assert.equal(t.gates.L1.state, 'PASS');                              // 1 of 504 empty: well inside -10 pp
});
test('VOIDED block excluded: its completed re-run replaces it; with no re-run the repeat is missing and matching drops Q\'s latest', () => {
  const rerun = (s) => { const b9 = s.blocks.find((b) => b.header.blockNo === 9); return { header: { ...b9.header, id: 'b9-rerun', rerunOf: 9, startedAtMs: 99999 }, records: b9.records.map((r) => ({ ...r })) }; };
  const base = synth(R); const voided = { header: { ...base.blocks.find((b) => b.header.blockNo === 9).header, status: 'void-external', cause: 'wow', startedAtMs: 9000 }, records: [] };
  const withRerun = run({ edit: (b) => { if (b.header.blockNo === 9 && !b.header.rerunOf) b.header.status = 'void-external'; }, extraBlocks: [rerun(base)] }).t;
  assert.equal(withRerun.quality.R, 4); assert.deepEqual(withRerun.quality.matched.B, [1, 2, 3, 4]);
  const noRerun = run({ edit: (b) => { if (b.header.blockNo === 9) b.header.status = 'void-external'; } }).t;
  assert.equal(noRerun.quality.R, 3); assert.deepEqual(noRerun.quality.matched.B, [1, 2, 4]); assert.deepEqual(noRerun.quality.matched.Q, [1, 2, 3]);
  assert.equal(noRerun.gates.R.state, 'PASS');
});
test('R < 3 (two B repeats voided): Q1/W1/W2/cat UNDECIDED; verdict INCONCLUSIVE, never KEEP from quality', () => {
  const { t } = run({ good: () => 'w', edit: (b) => { if ([9, 12].includes(b.header.blockNo)) b.header.status = 'void-external'; } });
  assert.equal(t.quality.R, 2);
  for (const k of ['Q1', 'W1', 'W2', 'cat']) assert.equal(t.gates[k].state, 'UNDECIDED', k);
  assert.notEqual(t.decision.verdict, 'KEEP QWEN');
});
test('refuses: a verdict key outside the roster, an ungraded file, a calibration without its original', () => {
  const s = synth(R);
  s.verdicts.t1a.NOTANID = { correctness: 2, on_topic: 2 };
  assert.throws(() => tallyData({ rosters: R, blocks: s.blocks, key: s.key, verdicts: s.verdicts, events: [], nboot: 50 }), /unknown verdict key/);
  const s2 = synth(R); delete s2.verdicts.t2b;
  assert.throws(() => tallyData({ rosters: R, blocks: s2.blocks, key: s2.key, verdicts: s2.verdicts, events: [], nboot: 50 }), /ungraded/);
  const s3 = synth(R); s3.key.calB.of = 'nope';
  assert.throws(() => tallyData({ rosters: R, blocks: s3.blocks, key: s3.key, verdicts: s3.verdicts, events: [], nboot: 50 }), /calibration original/);
  const s4 = synth(R); s4.key.t1a.block = 'b999';
  assert.throws(() => tallyData({ rosters: R, blocks: s4.blocks, key: s4.key, verdicts: s4.verdicts, events: [], nboot: 50 }), /no completed block/);
});
test('G1: a calibration that disagrees (6 weak flips on the b1 file) -> G1 FAIL, quality gates UNDECIDED', () => {
  const s = synth(R);
  for (const id of R.b1.ids.slice(0, 6)) s.verdicts.calB[id] = { correctness: 1, on_topic: 2, delivery: 2 };
  const t = tallyData({ rosters: R, blocks: s.blocks, key: s.key, verdicts: s.verdicts, events: [], nboot: 50 });
  assert.equal(t.gates.G1.state, 'FAIL'); assert.equal(t.gates.Q1.state, 'UNDECIDED');
  const none = synth(R); delete none.key.calB; delete none.key.calQ;
  assert.equal(tallyData({ rosters: R, blocks: none.blocks, key: none.key, verdicts: none.verdicts, events: [], nboot: 50 }).gates.G1.state, 'UNDECIDED');
});
test('r3 first word: a Bonsai hang in COLD is VALID, +Infinity, a deadline miss in p90 and counted (never dropped)', () => {
  const { t } = run({ edit: (b) => { if (b.header.blockNo === 4) { const r = b.records[0]; r.status = 'hang'; r.ttft = null; r.reqErrors = 2; delete r.promptTokens; delete r.promptTotal; delete r.promptMs; }
    if (b.header.blockNo === 5) { const r = b.records[0]; r.status = 'hang'; r.ttft = null; delete r.promptMs; } } });     // no token counts at all: still VALID
  assert.equal(t.speed.S2.bMiss, 1); assert.equal(t.speed.nCold.B, 43); assert.equal(t.speed.nCold.Q, 43); assert.equal(t.speed.S2.qMiss, 1);
  assert.equal(t.gates.S2.state, 'PASS');                                                                                        // misses 1 <= Q's 1   assert.equal(t.counts.B.errors, 2);
});
test('COLD validity: Bonsai prompt_n < 90 % of the prompt is invalid (excluded, counted); Qwen prompt time < 40 % of the median invalid', () => {
  const { t } = run({ edit: (b) => { if (b.header.blockNo === 4) for (let i = 0; i < 10; i++) { b.records[i].promptTokens = 100; b.records[i].cachedTokens = 4900; } if (b.header.blockNo === 5) for (let i = 0; i < 4; i++) b.records[i].promptMs = 100; } });
  assert.equal(t.speed.nCold.B, 33); assert.equal(t.speed.invalidCold.B, 10); assert.equal(t.speed.nCold.Q, 39); assert.equal(t.speed.invalidCold.Q, 4);
  assert.equal(t.gates.S2.state, 'UNDECIDED');                       // 33 < 35 valid
});
test('3.4 error scope: request-error-voided B block counts fully, externally voided B block is excused; load-fail event counts', () => {
  const clone = (s, no, over) => { const b = s.blocks.find((x) => x.header.blockNo === no); return { header: { ...b.header, ...over }, records: b.records.map((r) => ({ ...r, reqErrors: 1 })) }; };
  const base = synth(R);
  const ext = run({ extraBlocks: [clone(base, 2, { id: 'bX', status: 'void-external', startedAtMs: 1 })] }).t;
  assert.equal(ext.counts.B.errors, 0);
  const req = run({ extraBlocks: [{ header: { ...base.blocks.find((b) => b.header.blockNo === 2).header, id: 'bY', status: 'void-request', startedAtMs: 1, restarts: 1 }, records: [{ id: 'x0', roster: 'b1', mode: 'NAT', status: 'error', ttft: null, reqErrors: 2, spoken: '', flags: {}, checks: {} }] }] }).t;
  assert.equal(req.counts.B.errors, 2); assert.equal(req.counts.B.restarts, 1); assert.equal(req.gates.F34.state, 'KEEP');
  const lf = run({ events: [{ type: 'load-fail', model: 'B', block: 4, attempt: 1 }, { type: 'load-fail', model: 'B', block: 4, attempt: 2 }] }).t;
  assert.equal(lf.counts.B.errors, 2); assert.equal(lf.gates.F34.state, 'KEEP');
});
test('C1 failure makes only S1 and S4 UNDECIDED (S2/S3 still decided); never a KEEP', () => {
  const { t } = run({ edit: (b) => { if (b.header.blockNo === 6) b.records.forEach((r) => { r.ttft = 2000; }); } });
  assert.equal(t.gates.C1.state, 'FAIL'); assert.equal(t.gates.S1.state, 'UNDECIDED'); assert.equal(t.gates.S4.state, 'UNDECIDED');
  assert.equal(t.gates.S2.state, 'PASS'); assert.equal(t.gates.S3.state, 'PASS'); assert.equal(t.decision.verdict, 'INCONCLUSIVE');
});
test('S4: effect state unknown -> UNDECIDED; M1 footprint uses non-LOAD blocks only', () => {
  const { t } = run({ edit: (b) => { if (b.header.mode === 'LOAD') b.header.effect = 'unknown'; } });
  assert.equal(t.gates.S4.state, 'UNDECIDED'); assert.equal(t.gates.M1.fB, 8700); assert.equal(t.gates.M1.fQ, 13500);
});
test('S4 decode reference = B median tok/s over its matched NAT repeats on the SAME 15 b1 items', () => {
  const { t } = run({ edit: (b) => { if (b.header.blockNo === 2) b.records.forEach((r) => { r.tokPerS = r.roster === 'b1' && Number(r.id.slice(1)) % 3 === 0 ? 45 : 5; }); } });
  assert.equal(t.speed.S4ref.bNatRef, 39);                    // blocks 9 and 12 stay at 39; block 2 (45 on the 15 items) is in too: median of 45,39,39 = 39
  assert.ok(t.gates.S4.state === 'PASS');
});
test('L1: empty/missing answers fail the budget (a hanging Bonsai must not look shorter)', () => {
  const { t } = run({ good: (id, r, rep) => (rep === 1 && R[r].ids.indexOf(id) < 20 ? undefined : 'g'), edit: (b) => { if (b.header.blockNo === 2) b.records.forEach((r) => { if (R[r.roster].ids.indexOf(r.id) < 20) { r.status = 'hang'; r.ttft = null; r.spoken = ''; r.words = 0; r.reqErrors = 2; } }); } });
  assert.equal(t.gates.L1.state, 'FAIL'); assert.ok(Math.abs(t.gates.L1.bRate - (1 - 60 / 504)) < 1e-9);   // 60 of the 504 B answers empty = 11.9 pp; median words over non-empty unchanged
  assert.equal(t.gates.L1.bMedian, 40); assert.equal(t.decision.verdict, 'KEEP QWEN'); // errors 120 >= 2 also trips 3.4
});
test('L1 alone failing (long Bonsai answers) gives the conditional verdict', () => {
  const { t } = run({ edit: (b) => { if (b.header.model === 'B' && ['NAT-quality', 'ER-quality'].includes(b.header.kind)) b.records.forEach((r) => { r.words = 60; }); if (b.header.model === 'Q' && ['NAT-quality', 'ER-quality'].includes(b.header.kind)) b.records.forEach((r) => { r.words = 40; }); } });
  assert.equal(t.gates.L1.state, 'FAIL'); assert.equal(t.decision.verdict, 'SWITCH-WORTHY (conditional on length)');
});
