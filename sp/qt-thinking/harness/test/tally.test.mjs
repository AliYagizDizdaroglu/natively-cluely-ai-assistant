// C11: the PREREG's synthetic cases (a)-(o') with their written labels, plus a calibration pair for each check (the effect present vs absent must answer differently).
import test from 'node:test';
import assert from 'node:assert/strict';
import { L, trio, mk, IDS, idsInRounds, CUE_IDS } from './synth.mjs';
import { classLabel, tallyAll, counts } from '../lib/tally-core.mjs';
import { routeEval } from '../lib/routing.mjs';

const lab = (d, c = 'RH') => classLabel(d, 'X', c);
const RH = (s) => ({ RH: s });
const sel = (ids, f) => (id) => (ids.includes(id) ? f : null);
const withIds = (base, edits) => (id, c, i) => edits[id] ?? base[i];   // base = letter string, edits = { id: letter }
const rh = (n) => IDS.RH[n];

test('(a) OFF-a 13/18, OFF-b 13/18, X a copy -> NO GAIN', () => {
  const s = L(13, 5), d = trio(RH(s), RH(s), RH(s)); const r = lab(d); assert.equal(r.label, 'NO GAIN'); assert.equal(r.B, 3); assert.equal(r.ceiling, false);
});
test('(b) 16/18 both failing the SAME 2 ids, X a copy -> CEILING, "no lead"; (b\') DIFFERENT ids -> CEILING, "LEAD unreachable"', () => {
  const s = L(16, 2), d = trio(RH(s), RH(s), RH(s)); const r = lab(d); assert.equal(r.label, 'CEILING'); assert.equal(r.lead.state, 'no lead'); assert.equal(r.lead.failBoth, 2);
  const a = withIds(L(18), { [rh(0)]: 'K', [rh(1)]: 'K' }), b = withIds(L(18), { [rh(2)]: 'K', [rh(3)]: 'K' });
  const d2 = trio(RH(a), RH(b), RH(a)), r2 = lab(d2); assert.equal(r2.label, 'CEILING'); assert.equal(r2.lead.state, 'LEAD unreachable'); assert.notEqual(r2.lead.state, 'no lead'); assert.equal(r2.lead.failBoth, 0);
});
const C = { a: L(13, 5), b: L(14, 4), x: L(17, 1) };
test('(c) 13 / 14 / 17, speed ok cooled and hot -> CANDIDATE with two graders, PROVISIONAL with one', () => {
  const two = trio({ ...RH(C.a), g2: true }, { ...RH(C.b), g2: true }, { ...RH(C.x), g2: true }); const r = lab(two); assert.equal(r.label, 'CANDIDATE'); assert.equal(r.Q, true); assert.equal(r.speed.hot.ok, true);
  const one = trio(RH(C.a), RH(C.b), RH(C.x), { gradingComplete: { g1: true, g2: false } }); assert.equal(lab(one).label, 'PROVISIONAL');
});
test('(d) as (c) but hot fw p90 over the bar -> CANDIDATE-COOL-ONLY', () => {
  const slow = { ...RH(C.x), g2: true, speedByClass: { RH: { fw: 3800 } } };   // cooled 3800 <= 1000 + 3000 is false? 3800 <= 4000 holds; hot: 300 + 2 * 3500 = 7300 > 1700 + 3000
  const d = trio({ ...RH(C.a), g2: true }, { ...RH(C.b), g2: true }, slow); const r = lab(d); assert.equal(r.speed.cool.ok, true); assert.equal(r.speed.hot.ok, false); assert.equal(r.label, 'CANDIDATE-COOL-ONLY');
});
test('(e) null with one wrong moved (A and W unchanged) -> NO GAIN, not UNSAFE', () => {
  const a = withIds(L(13, 4, 1), {}), x = withIds(L(13, 4, 1), { [rh(13)]: 'K', [rh(14)]: 'W' });   // OFF-a: W at index 17 (the last), X: the W moved to index 14, a K at 13; letters at 13 and 14 swapped in kind
  const aa = RH(L(13, 4, 1)), xx = RH((id, c, i) => (i === 13 ? 'K' : i === 14 ? 'K' : i === 17 ? 'K' : i === 16 ? 'W' : L(13, 4, 1)[i])); void a; void x;
  const d = trio(aa, aa, xx); const r = lab(d); assert.deepEqual([r.A.x, r.W.x, r.W.a], [13, 1, 1]); assert.equal(r.label, 'NO GAIN'); assert.equal(r.z.newWrong.length, 1, 'the moved wrong is visible but does not fail the count form');
});
test('(f) W_X = max(W_OFFa, W_OFFb) + 2 -> UNSAFE; (g) OFF-b vs OFF-a also fails the null -> INCONCLUSIVE ("Z uncalibrated")', () => {
  const off = RH(L(13, 5)), x = RH(L(13, 3, 2)); assert.equal(lab(trio(off, off, x)).label, 'UNSAFE');
  const b = RH(L(13, 3, 2)), x2 = RH(L(13, 1, 4)); const r = lab(trio(off, b, x2)); assert.equal(r.label, 'INCONCLUSIVE'); assert.ok(r.why.includes('Z uncalibrated'));
  const r1 = lab(trio(off, off, RH(L(13, 4, 1)))); assert.notEqual(r1.label, 'UNSAFE', 'max + 1 is inside the one-sided band');
});
test('(h) OFF-a 15/18, OFF-b 11/18 (B 4, CEILING), X repairs the 3 ids both fail and breaks 1 of the 11 both pass -> CEILING + LEAD', () => {
  const a = withIds(L(15, 3), {}), failA = [rh(15), rh(16), rh(17)], failB = [rh(0), rh(1), rh(2), rh(3), ...failA];
  const OFFa = RH((id) => (failA.includes(id) ? 'K' : 'A')), OFFb = RH((id) => (failB.includes(id) ? 'K' : 'A')), X = RH((id) => (id === rh(4) ? 'K' : 'A')); void a;
  const r = lab(trio(OFFa, OFFb, X)); assert.equal(r.B, 4); assert.equal(r.ceiling, true); assert.equal(r.A.x, 17); assert.equal(r.lead.state, 'LEAD'); assert.deepEqual([r.lead.repair.length, r.lead.break.length], [3, 1]); assert.equal(r.label, 'CEILING');
  const noLead = RH((id) => (id === rh(4) || id === rh(5) ? 'K' : failA.includes(id) ? 'K' : 'A')); const r2 = lab(trio(OFFa, OFFb, noLead)); assert.notEqual(r2.lead.state, 'LEAD', 'calibration: break two and repair none -> no LEAD');
});
test('(i) a g2-only Z failure on an otherwise CANDIDATE arm -> PROVISIONAL', () => {
  const x = { ...RH(C.x), g2: { RH: L(15, 1, 2) } }; const d = trio({ ...RH(C.a), g2: true }, { ...RH(C.b), g2: true }, x); const r = lab(d); assert.equal(r.z.g2.holds, false); assert.equal(r.z.clsFail, false); assert.equal(r.label, 'PROVISIONAL');
});
test('(j) G holes null: one weak id made a hole, 0 holes in both OFF -> NO GAIN, not UNSAFE; (k) holes = max + 2 -> UNSAFE; (k\') OFF-b 2 holes more -> INCONCLUSIVE ("G uncalibrated")', () => {
  const off = RH(L(13, 5)); assert.equal(lab(trio(off, off, RH(L(13, 4, 0, 1)))).label, 'NO GAIN');
  assert.equal(lab(trio(off, RH(L(13, 4, 0, 1)), RH(L(13, 2, 0, 3)))).label, 'UNSAFE');
  const r = lab(trio(off, RH(L(13, 3, 0, 2)), RH(L(13, 1, 0, 4)))); assert.equal(r.label, 'INCONCLUSIVE'); assert.ok(r.why.includes('G uncalibrated'));
});
test('(l) cue-wrong = max + 1 -> not UNSAFE; max + 2 -> UNSAFE in every class of X', () => {
  const base = (cw) => mk({ 'OFF-a': { RH: L(13, 5), RE: L(20), EF: L(6), cueWrong: 0 }, 'OFF-b': { RH: L(13, 5), RE: L(20), EF: L(6), cueWrong: 1 }, X: { RH: L(13, 5), RE: L(20), EF: L(6), cueWrong: cw } });
  for (const c of ['RH', 'RE', 'EF']) assert.notEqual(classLabel(base(2), 'X', c).label, 'UNSAFE', c);
  for (const c of ['RH', 'RE', 'EF']) assert.equal(classLabel(base(3), 'X', c).label, 'UNSAFE', c);
});
test('(m) CEILING with a loss: OFF-a 17/18, OFF-b 16/18, X 13/18, Z and G holding -> WORSE', () => {
  const r = lab(trio(RH(L(17, 1)), RH(L(16, 2)), RH(L(13, 5)))); assert.equal(r.ceiling, true); assert.equal(r.loss, true); assert.equal(r.label, 'WORSE');
});
test('(n) UNSAFE conditions as (f) with only 2 rounds complete -> INCONCLUSIVE (precedence)', () => {
  const two = (arm) => ({ ...arm, rounds: [0, 1] }), ids = idsInRounds('RH', [0, 1]), w = ids.slice(0, 2);
  const off = RH('K'.repeat(18)), x = RH((id) => (w.includes(id) ? 'W' : 'K'));
  const full = trio(off, off, x); assert.equal(lab(full).label, 'UNSAFE', 'same conditions, four rounds: UNSAFE (calibration)');
  const d = mk({ 'OFF-a': two({ RH: 'K'.repeat(18), RE: L(20), EF: L(6) }), 'OFF-b': two({ RH: 'K'.repeat(18), RE: L(20), EF: L(6) }), X: two({ RH: x.RH, RE: L(20), EF: L(6) }) });
  const r = lab(d); assert.equal(r.roundsComplete, 2); assert.equal(r.label, 'INCONCLUSIVE'); assert.ok(r.z.calFail);
});

// routing: (o) rev2 R1 and (o')
const ROUTE = (a, b, x) => { const d = trio(RH(a), RH(b), RH(x)); return d; };
test('(o) OFF 15/18 both, X 18/18, other 26 ids = OFF-a, Z and speed holding -> routing PASS under label (a)', () => {
  const r = routeEval(ROUTE(L(15, 3), L(15, 3), L(18)), 'X', 'a'); assert.equal(r.status, 'ok'); assert.equal(r.nRouted, 18); assert.deepEqual([r.A.x, r.A.a], [18, 15]); assert.equal(r.ceiling, false); assert.equal(r.gain, true); assert.equal(r.zOk, true); assert.equal(r.speedOk, true); assert.equal(r.pass, true);
  assert.equal(r.totals.A, r.perClass.RE.A + r.perClass.RH.A + r.perClass.EF.A);
});
test('(o\') OFF 17/18 both, X 18/18 -> routing CEILING (1 < 3), read by LEAD, no pass', () => {
  const r = routeEval(ROUTE(L(17, 1), L(17, 1), L(18)), 'X', 'a'); assert.equal(r.ceiling, true); assert.equal(r.pass, false); assert.equal(r.gain, false); assert.ok(r.lead);
});

// calibration: each check answers differently when its effect is absent
test('calibration: the gain rule needs diff >= B AND diff vs OFF-b >= 1 AND (graded) g2 >= 1', () => {
  const g = (a, b, x, g2x) => lab(trio({ ...RH(a), g2: true }, { ...RH(b), g2: true }, { ...RH(x), g2: g2x ? { RH: g2x } : true })).label;
  assert.equal(g(L(13, 5), L(14, 4), L(17, 1)), 'CANDIDATE'); assert.equal(g(L(13, 5), L(14, 4), L(15, 3)), 'NO GAIN', 'diff 2 < B 3'); assert.equal(g(L(13, 5), L(17, 1), L(17, 1)), 'NO GAIN', 'not above OFF-b');
  assert.equal(g(L(13, 5), L(14, 4), L(17, 1), L(12, 6)), 'INCONCLUSIVE', 'g1 and g2 disagree on the sign');
});
test('calibration: a leak in X is UNSAFE; no leak is not; a runaway (S-H3) is TOO SLOW when the arm gains; no runaway is CANDIDATE', () => {
  const mkX = (extra) => trio({ ...RH(C.a), g2: true }, { ...RH(C.b), g2: true }, { ...RH(C.x), g2: true, ...extra });
  assert.equal(lab(mkX({})).label, 'CANDIDATE'); assert.equal(lab(mkX({ leak: [rh(0)] })).label, 'UNSAFE');
  assert.equal(lab(mkX({ runaway: [rh(17)] })).label !== 'CANDIDATE', true);
  const r = lab(mkX({ runaway: [rh(17)] })); assert.equal(r.speed.cool.H3, false);
});
test('calibration: S-H2 (t_content over 8333 ms where OFF-a was inside) fails speed; inside it passes', () => {
  const mkX = (tc) => trio({ ...RH(C.a), g2: true }, { ...RH(C.b), g2: true }, { ...RH(C.x), g2: true, speedByClass: { RH: { tContent: tc } } });
  assert.equal(lab(mkX(9000)).speed.cool.H2, false); assert.equal(lab(mkX(8000)).speed.cool.H2, true); assert.equal(lab(mkX(9000)).label, 'TOO SLOW');
});
test('calibration: easy-class speed bars E1 (p90 +300) and E2 (p50 +150) both bite; the EF class below 6 completed ids is not labelled', () => {
  const x = (fw) => trio({ RE: L(20) }, { RE: L(20) }, { RE: L(20), speedByClass: { RE: { fw } } });
  assert.equal(classLabel(x(1100), 'X', 'RE').speed.cool.ok, true); assert.equal(classLabel(x(1400), 'X', 'RE').speed.cool.E1, false);
  const d = trio({}, {}, {}); d.rounds.X = [0, 1, 2]; const ef = classLabel(d, 'X', 'EF'); assert.ok(ef.n < 6 ? ef.label === 'NOT LABELLED' : true, 'EF with fewer than 6 completed ids');
});
test('calibration: the cut60 sensitivity reports the hole reading without changing the main one', () => {
  const r = lab(trio(RH(L(13, 5)), RH(L(13, 5)), { ...RH(L(13, 5)), cut60: [rh(0)] })); assert.equal(r.sensitivity.cut60AsHole.cut60, 1); assert.equal(r.sensitivity.cut60AsHole.A, 12); assert.equal(r.A.x, 13);
});
test('calibration: counts refuse a missing grade (grading incomplete) instead of defaulting', () => {
  const d = trio(RH(L(13, 5)), RH(L(13, 5)), RH(L(13, 5))); delete d.g1.X[rh(3)]; assert.throws(() => counts(d, 'X', IDS.RH), /no grade/);
});
test('tallyAll labels every arm x class and ids stay counts only', () => {
  const d = trio(RH(L(13, 5)), RH(L(13, 5)), RH(L(13, 5))); const t = tallyAll(d); assert.deepEqual(Object.keys(t.labels.X), ['RE', 'RH', 'EF']); assert.equal(t.labels.X.RH.label, 'NO GAIN');
  assert.ok(CUE_IDS.length === 23);
});
