// bq-1204 gate tests: synthetic verdict sets with known answers (PREREG r3). Run: node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { classOf, buildFile, matchRepeats, computeQuality, qualityGates, categoryMembers, CATEGORY_DEFS,
  gateS1, gateS2, gateS3, gateS4, gateM1, gateL1, gateF1, gateC1, gateG1, fails34, decide } from '../lib/gates.mjs';

// ---- synthetic rosters: 43 / 44 / 39 ids with metadata that fills every category -------------------------------------
function mkRosters() {
  const mk = (n, f) => { const ids = Array.from({ length: n }, (_, i) => `x${i}`); return { ids, meta: Object.fromEntries(ids.map((id, i) => [id, f(i)])) }; };
  return {
    b1: mk(43, (i) => ({ class: i < 20 ? 'E' : i < 29 ? 'H' : i < 38 ? 'QF' : 'AF', level: i < 29 ? 'main' : 'followup', topic: 't' })),
    h40d: mk(44, (i) => ({ level: ['followup', 'reasoning', 'coding', 'design', 'cloud', 'verbal', 'sql'][i % 7], topic: i % 11 === 0 ? 'Algorithms & data structures, spoken' : 'other' })),
    s50m: mk(39, (i) => ({ level: ['followup', 'reasoning', 'coding', 'codingHeavy', 'design', 'cloud', 'verbal'][i % 7], topic: 'z' })),
  };
}
const R = mkRosters();
// A file: model, repeat, mode, roster, per-id class from a function (id, rosterName, repeat) -> 'g'|'k'|'w'|undefined(missing)
function mkFiles(model, repeats, clsFn, { er = [2] } = {}) {
  const out = [];
  for (const repeat of repeats) for (const roster of Object.keys(R)) {
    const classes = {}, missing = {};
    for (const id of R[roster].ids) { const c = clsFn(id, roster, repeat); if (c === undefined) missing[id] = 'missing:empty'; else classes[id] = c; }
    out.push({ model, repeat, mode: er.includes(repeat) ? 'ER' : 'NAT', roster, classes, missing, tag: `${model}${repeat}${roster}` });
  }
  return out;
}
const allGood = () => 'g';
const NB = 600;

test('classOf: good = 2/2, wrong = any 0 in correctness/on_topic, else weak', () => {
  assert.equal(classOf({ correctness: 2, on_topic: 2 }), 'g'); assert.equal(classOf({ correctness: 1, on_topic: 2 }), 'k');
  assert.equal(classOf({ correctness: 0, on_topic: 2 }), 'w'); assert.equal(classOf({ correctness: 2, on_topic: 0 }), 'w');
});

test('buildFile: no verdict = wrong (missing:<reason>); verdicts + missing = roster n; wrong counts REFUSE', () => {
  const ids = ['a', 'b', 'c'];
  const f = buildFile({ ids }, { a: { correctness: 2, on_topic: 2 }, b: { correctness: 0, on_topic: 2 } }, { c: 'empty' });
  assert.deepEqual(f.classes, { a: 'g', b: 'w' }); assert.deepEqual(f.missing, { c: 'missing:empty' });
  const g = buildFile({ ids }, { a: { correctness: 2, on_topic: 2 } }, {}); assert.equal(g.missing.b, 'missing:other'); assert.equal(g.missing.c, 'missing:other');
  assert.throws(() => buildFile({ ids }, { a: { correctness: 2, on_topic: 2 }, zz: { correctness: 2, on_topic: 2 } }, {}), /unknown verdict key/);
  assert.throws(() => buildFile({ ids }, { a: { correctness: 'x', on_topic: 2 } }, {}), /unreadable verdict/);
});

test('categories: sizes and membership follow PREREG 2.3 on the synthetic metadata', () => {
  const m = categoryMembers(R);
  assert.equal(m.easy.length, 20); assert.equal(m['hard main'].length, 9);
  assert.ok(Object.keys(CATEGORY_DEFS).length >= 6);
});

test('matchRepeats r3: counts, ER-first rule, latest-first drop', () => {
  const Q = mkFiles('Q', [1, 2, 3, 4], allGood), B = mkFiles('B', [1, 3, 4], allGood);   // B lacks its ER repeat (2)
  const m = matchRepeats([...Q, ...B]);
  assert.deepEqual(m.Q, [1, 3, 4]); assert.deepEqual(m.B, [1, 3, 4]);                      // Q's ER repeat dropped first
  const m2 = matchRepeats([...mkFiles('Q', [1, 2, 3, 4], allGood), ...mkFiles('B', [1, 2, 3], allGood)]);
  assert.deepEqual(m2.Q, [1, 2, 3]); assert.deepEqual(m2.B, [1, 2, 3]);                    // latest (4) dropped
  const m3 = matchRepeats([...mkFiles('Q', [1, 2, 3, 4], allGood), ...mkFiles('B', [2, 3, 4], allGood)]); // B lacks r1, has ER
  assert.deepEqual(m3.B, [2, 3, 4]); assert.deepEqual(m3.Q, [1, 2, 3]);                    // none lacks ER -> latest first: Q drops 4
  // an incomplete repeat (one roster missing) is not a complete repeat
  const part = mkFiles('B', [1, 2, 3, 4], allGood).filter((f) => !(f.repeat === 4 && f.roster === 's50m'));
  assert.deepEqual(matchRepeats([...mkFiles('Q', [1, 2, 3, 4], allGood), ...part]).B, [1, 2, 3]);
});

test('EQUAL pair: D = 0, Q1/W1/W2 PASS, category flag clear', () => {
  const files = [...mkFiles('Q', [1, 2, 3, 4], allGood), ...mkFiles('B', [1, 2, 3, 4], allGood)];
  const q = computeQuality({ rosters: R, files, nboot: NB });
  assert.equal(q.R, 4); assert.equal(q.D, 0); assert.equal(q.W.B, 0); assert.equal(q.W.Q, 0);
  const g = qualityGates(q, { g1ok: true });
  assert.equal(g.Q1.state, 'PASS'); assert.equal(g.W1.state, 'PASS'); assert.equal(g.W2.state, 'PASS'); assert.equal(g.cat.state, 'PASS'); assert.equal(g.R.state, 'PASS');
});

test('CLEARLY WORSE Bonsai (-15 good per 43, stable): D exact, Q1 KEEP', () => {
  const worse = (id, roster) => (R[roster].ids.indexOf(id) < 15 ? 'k' : 'g');   // first 15 of every roster weak in B
  const files = [...mkFiles('Q', [1, 2, 3, 4], allGood), ...mkFiles('B', [1, 2, 3, 4], worse)];
  const q = computeQuality({ rosters: R, files, nboot: NB });
  const expected = -43 * 45 / 126;
  assert.ok(Math.abs(q.D - expected) < 1e-9, `${q.D} vs ${expected}`);
  const g = qualityGates(q, { g1ok: true });
  assert.equal(g.Q1.state, 'KEEP');
  assert.equal(decide({ ...passAll(), Q1: g.Q1 }).verdict, 'KEEP QWEN');
});

test('MISSING answer counts wrong (W, SW), and 5 extra wrong with W_Q = 0 is a KEEP by the binomial (precedence within a gate)', () => {
  // B has the same 5 questions of b1 unanswered in every repeat -> 20 wrong over 4 repeats? use 1 missing id in repeat 1 only first
  const miss1 = (id, roster, repeat) => (roster === 'b1' && id === 'x0' && repeat === 1 ? undefined : 'g');
  const q1 = computeQuality({ rosters: R, files: [...mkFiles('Q', [1, 2, 3, 4], allGood), ...mkFiles('B', [1, 2, 3, 4], miss1)], nboot: NB });
  assert.equal(q1.W.B, 1); assert.equal(q1.W.Q, 0); assert.equal(q1.perFile.find((f) => f.model === 'B' && f.repeat === 1 && f.roster === 'b1').missing, 1);
  // W_Q = 0, W_B = 5, spread so no question is stable-wrong: PASS by +5 but binomial P = 1/32 = 0.031 -> KEEP
  const five = (id, roster, repeat) => (roster === 'b1' && repeat === 1 && R.b1.ids.indexOf(id) < 5 ? 'w' : 'g');
  const q5 = computeQuality({ rosters: R, files: [...mkFiles('Q', [1, 2, 3, 4], allGood), ...mkFiles('B', [1, 2, 3, 4], five)], nboot: NB });
  assert.equal(q5.W.B, 5);
  const g = qualityGates(q5, { g1ok: true });
  assert.equal(g.W1.state, 'KEEP'); assert.ok(Math.abs(g.W1.p - 1 / 32) < 1e-9);
  // W_B = 4, W_Q = 0: P(X>=4; n=4) = 1/16 = 0.0625 -> no KEEP, PASS (4 <= 0+5)
  const four = (id, roster, repeat) => (roster === 'b1' && repeat === 1 && R.b1.ids.indexOf(id) < 4 ? 'w' : 'g');
  const q4 = computeQuality({ rosters: R, files: [...mkFiles('Q', [1, 2, 3, 4], allGood), ...mkFiles('B', [1, 2, 3, 4], four)], nboot: NB });
  assert.equal(qualityGates(q4, { g1ok: true }).W1.state, 'PASS');
});

test('W1 band: W_Q + 5 passes, W_Q + 6 without a significant binomial is INCONCLUSIVE', () => {
  const q = (WB, WQ) => ({ R: 4, D: 0, ci: { p30: 0, p95: 0 }, W: { B: WB, Q: WQ }, SW: { B: 0, Q: 0 }, categories: {} });
  assert.equal(qualityGates(q(15, 10), { g1ok: true }).W1.state, 'PASS');           // +5, P(X>=15; n=25) = 0.21
  assert.equal(qualityGates(q(16, 10), { g1ok: true }).W1.state, 'INCONCLUSIVE');   // +6, P = 0.16
  assert.equal(qualityGates(q(24, 10), { g1ok: true }).W1.state, 'KEEP');           // P(X>=24; n=34) < 0.05
});
test('W2 stable wrong: a question wrong in MORE than half of B\'s repeats; +2 is KEEP, +1 PASS', () => {
  const stable = (n) => (id, roster) => (roster === 'h40d' && R.h40d.ids.indexOf(id) < n ? 'w' : 'g');
  const g1 = qualityGates(computeQuality({ rosters: R, files: [...mkFiles('Q', [1, 2, 3, 4], allGood), ...mkFiles('B', [1, 2, 3, 4], stable(1))], nboot: NB }), { g1ok: true });
  const g2 = qualityGates(computeQuality({ rosters: R, files: [...mkFiles('Q', [1, 2, 3, 4], allGood), ...mkFiles('B', [1, 2, 3, 4], stable(2))], nboot: NB }), { g1ok: true });
  assert.equal(g1.W2.state, 'PASS'); assert.equal(g2.W2.state, 'KEEP');
});

test('R < 3 matched: Q1, W1, W2 and the category flag are UNDECIDED (no PASS, no KEEP) even for a hopeless B; R gate INCONCLUSIVE', () => {
  const bad = () => 'w';
  const q = computeQuality({ rosters: R, files: [...mkFiles('Q', [1, 2], allGood), ...mkFiles('B', [1, 2], bad)], nboot: NB });
  assert.equal(q.R, 2);
  const g = qualityGates(q, { g1ok: true });
  for (const k of ['Q1', 'W1', 'W2', 'cat']) assert.equal(g[k].state, 'UNDECIDED', k);
  assert.equal(g.R.state, 'INCONCLUSIVE');
});

test('G1 fail: quality gates UNDECIDED and never KEEP', () => {
  const bad = () => 'w';
  const q = computeQuality({ rosters: R, files: [...mkFiles('Q', [1, 2, 3, 4], allGood), ...mkFiles('B', [1, 2, 3, 4], bad)], nboot: NB });
  const g = qualityGates(q, { g1ok: false });
  for (const k of ['Q1', 'W1', 'W2', 'cat']) assert.equal(g[k].state, 'UNDECIDED', k);
});

test('category red flag: D < -10 per 43 in a category with n >= 10 caps at INCONCLUSIVE (not KEEP)', () => {
  const m = categoryMembers(R);
  const hit = new Set(m.easy.map((x) => `${x.roster}/${x.id}`));        // B weak on every easy question: D_easy = -43
  const files = [...mkFiles('Q', [1, 2, 3, 4], allGood), ...mkFiles('B', [1, 2, 3, 4], (id, roster) => (hit.has(`${roster}/${id}`) ? 'k' : 'g'))];
  const g = qualityGates(computeQuality({ rosters: R, files, nboot: NB }), { g1ok: true });
  assert.equal(g.cat.state, 'INCONCLUSIVE'); assert.ok(g.cat.hits.includes('easy'));
});

test('G1 calibration bar on roster n = 43: same class >= 37, |d good| <= 2, |d wrong| <= 1', () => {
  const ids = R.b1.ids;
  const orig = Object.fromEntries(ids.map((id) => [id, 'g'])), same = { ...orig };
  assert.equal(gateG1([{ orig: { classes: orig, missing: {} }, regrade: { classes: same, missing: {} } }]).state, 'PASS');
  const six = { ...orig }; ids.slice(0, 6).forEach((id) => (six[id] = 'k'));                 // 37 same, d good = 6 -> fails |d good| <= 2
  assert.equal(gateG1([{ orig: { classes: orig, missing: {} }, regrade: { classes: six, missing: {} } }]).state, 'FAIL');
  const two = { ...orig }; ids.slice(0, 2).forEach((id) => (two[id] = 'k'));                  // 41 same, dgood 2, dwrong 0
  assert.equal(gateG1([{ orig: { classes: orig, missing: {} }, regrade: { classes: two, missing: {} } }]).state, 'PASS');
  const wr = { ...orig }; ids.slice(0, 2).forEach((id) => (wr[id] = 'w'));                    // dwrong 2 -> FAIL
  assert.equal(gateG1([{ orig: { classes: orig, missing: {} }, regrade: { classes: wr, missing: {} } }]).state, 'FAIL');
  assert.equal(gateG1([]).state, 'UNDECIDED');
});

// ---- speed -------------------------------------------------------------------------------------------------------------
const rep = (v, n) => Array(n).fill(v);
test('S1: first word +Infinity is a deadline miss and enters p90; KEEP/PASS/INCONCLUSIVE bands', () => {
  const Q = rep(300, 43);
  assert.equal(gateS1({ bFW: rep(900, 43), qFW: Q, c1ok: true }).state, 'PASS');
  assert.equal(gateS1({ bFW: rep(1800, 43), qFW: Q, c1ok: true }).state, 'INCONCLUSIVE');       // 1.5-2.5 s: usefulness
  assert.equal(gateS1({ bFW: rep(3000, 43), qFW: Q, c1ok: true }).state, 'KEEP');
  const oneHang = [...rep(900, 42), Infinity];
  const r = gateS1({ bFW: oneHang, qFW: Q, c1ok: true });
  assert.equal(r.bMiss, 1); assert.equal(r.state, 'KEEP');                                          // miss >= 1 and > Q's 0
  assert.equal(gateS1({ bFW: rep(900, 43), qFW: Q, c1ok: false }).state, 'UNDECIDED');            // C1 failed
  assert.equal(gateS1({ bFW: [], qFW: Q, c1ok: true }).state, 'UNDECIDED');
});
test('S2: needs >= 35 valid each; p90 band max(7500, Q+300); misses <= Q', () => {
  assert.equal(gateS2({ bFW: rep(5000, 40), qFW: rep(5000, 40) }).state, 'PASS');
  assert.equal(gateS2({ bFW: rep(5000, 34), qFW: rep(5000, 40) }).state, 'UNDECIDED');
  assert.equal(gateS2({ bFW: rep(8000, 40), qFW: rep(5000, 40) }).state, 'KEEP');
  assert.equal(gateS2({ bFW: rep(8000, 40), qFW: rep(7900, 40) }).state, 'PASS');                  // within Q + 300
  assert.equal(gateS2({ bFW: [...rep(5000, 39), Infinity], qFW: rep(5000, 40) }).state, 'KEEP');   // a miss that Q did not have
});
test('S3: same bar, no sample minimum', () => {
  assert.equal(gateS3({ bFW: rep(7000, 20), qFW: rep(3000, 20) }).state, 'PASS');
  assert.equal(gateS3({ bFW: rep(7600, 20), qFW: rep(3000, 20) }).state, 'KEEP');
  assert.equal(gateS3({ bFW: [], qFW: rep(3000, 20) }).state, 'UNDECIDED');
});
test('S4: fps / FW / decode parts; camera & effect-state conditions are UNDECIDED; C1 fail UNDECIDED', () => {
  const base = { baseline: 30, bFps: rep(28, 15), qFps: rep(29, 15), bFW: rep(900, 15), qFW: rep(300, 15), bDecode: 38, bNatRef: 39, started: true, effect: 'on', c1ok: true };
  assert.equal(gateS4(base).state, 'PASS');
  assert.equal(gateS4({ ...base, bFps: rep(20, 15) }).state, 'KEEP');                               // < 0.85 x 30 = 25.5
  assert.equal(gateS4({ ...base, bDecode: 30 }).state, 'KEEP');                                      // < 90 % of 39
  assert.equal(gateS4({ ...base, bFW: rep(1800, 15) }).state, 'INCONCLUSIVE');                       // 1.5-2.5 s
  assert.equal(gateS4({ ...base, bFW: rep(3000, 15) }).state, 'KEEP');
  assert.equal(gateS4({ ...base, baseline: 20 }).state, 'UNDECIDED');
  assert.equal(gateS4({ ...base, started: false }).state, 'UNDECIDED');
  assert.equal(gateS4({ ...base, effect: 'unknown' }).state, 'UNDECIDED');
  assert.equal(gateS4({ ...base, c1ok: false, bFps: rep(5, 15) }).state, 'UNDECIDED');              // UNDECIDED never fires KEEP
});
test('C1: Q ER p90 <= 1000 ms and cache-hit >= 90 %; failure is informational (never KEEP)', () => {
  assert.equal(gateC1({ qErFW: rep(400, 43), qCacheHit: rep(true, 43) }).state, 'PASS');
  assert.equal(gateC1({ qErFW: rep(1500, 43), qCacheHit: rep(true, 43) }).state, 'FAIL');
  assert.equal(gateC1({ qErFW: rep(400, 43), qCacheHit: [...rep(true, 38), ...rep(false, 5)] }).state, 'FAIL');
  assert.equal(gateC1({ qErFW: [], qCacheHit: [] }).state, 'UNDECIDED');
});
test('M1: footprint_B <= footprint_Q - 3000 and fully on GPU; else KEEP', () => {
  assert.equal(gateM1({ fB: 8700, fQ: 13500, bOnGpu: true }).state, 'PASS');
  assert.equal(gateM1({ fB: 11000, fQ: 13500, bOnGpu: true }).state, 'KEEP');
  assert.equal(gateM1({ fB: 8700, fQ: 13500, bOnGpu: false }).state, 'KEEP');
  assert.equal(gateM1({ fB: NaN, fQ: 13500, bOnGpu: true }).state, 'UNDECIDED');
});
test('L1: empty/missing FAILS the budget (denominator = all roster ids); median over non-empty only', () => {
  const ans = (words, n) => rep({ empty: false, words }, n);
  const Q = ans(50, 100), Bok = ans(50, 100);
  assert.equal(gateL1({ B: Bok, Q }).state, 'PASS');
  // 15 empty answers of 100: budget rate 85 % vs 100 %: -15 pp -> FAIL, though the median words (non-empty only) are unchanged
  const Bmiss = [...ans(50, 85), ...rep({ empty: true, words: 0 }, 15)];
  const r = gateL1({ B: Bmiss, Q }); assert.equal(r.state, 'FAIL'); assert.equal(r.bMedian, 50); assert.ok(Math.abs(r.bRate - 0.85) < 1e-9);
  assert.equal(gateL1({ B: [...ans(50, 92), ...rep({ empty: true, words: 0 }, 8)], Q }).state, 'PASS');   // -8 pp
  assert.equal(gateL1({ B: ans(70, 100), Q: ans(50, 100) }).state, 'FAIL');                       // median 70 > 1.25 x 50, and budget still ok (<=70)
  assert.equal(gateL1({ B: ans(62, 100), Q: ans(50, 100) }).state, 'PASS');                       // 62 <= 62.5
});
test('F1: per non-budget check, B fail rate <= Q + 5 pp over non-empty answers; fail = KEEP', () => {
  const mk = (n, fails) => Array.from({ length: n }, (_, i) => ({ ends_cleanly: i >= fails, budget: false }));
  assert.equal(gateF1({ B: mk(100, 4), Q: mk(100, 0) }).state, 'PASS');
  assert.equal(gateF1({ B: mk(100, 6), Q: mk(100, 0) }).state, 'KEEP');                           // budget is excluded: all-false budget ignored
});
test('3.4 fails regardless thresholds', () => {
  const z = { garbage: 0, language: 0, runaway: 0, leak: 0, empty: 0, errors: 0, restarts: 0 };
  assert.equal(fails34({ B: z, Q: z }).state, 'PASS');
  assert.equal(fails34({ B: { ...z, garbage: 2 }, Q: z }).state, 'KEEP');
  assert.equal(fails34({ B: { ...z, garbage: 2 }, Q: { ...z, garbage: 2 } }).state, 'PASS');       // not > Q's
  assert.equal(fails34({ B: { ...z, garbage: 1 }, Q: z }).state, 'PASS');
  assert.equal(fails34({ B: { ...z, runaway: 3 }, Q: z }).state, 'KEEP'); assert.equal(fails34({ B: { ...z, runaway: 2 }, Q: z }).state, 'PASS');
  assert.equal(fails34({ B: { ...z, empty: 3 }, Q: z }).state, 'KEEP'); assert.equal(fails34({ B: { ...z, empty: 2 }, Q: z }).state, 'PASS');
  assert.equal(fails34({ B: { ...z, errors: 2 }, Q: z }).state, 'KEEP'); assert.equal(fails34({ B: { ...z, errors: 1 }, Q: z }).state, 'PASS');
  assert.equal(fails34({ B: { ...z, errors: 1, restarts: 1 }, Q: z }).state, 'KEEP');
  assert.equal(fails34({ B: { ...z, leak: 2 }, Q: { ...z, leak: 1 } }).state, 'KEEP');
});

// ---- verdict ------------------------------------------------------------------------------------------------------------
function passAll() {
  const p = { state: 'PASS' };
  return { Q1: p, W1: p, W2: p, R: p, G1: p, cat: p, S1: p, S2: p, S3: p, S4: p, M1: p, L1: p, F1: p, C1: p, F34: p };
}
test('decide: SWITCH-WORTHY, conditional on length, KEEP wins, INCONCLUSIVE names undecided gates', () => {
  assert.equal(decide(passAll()).verdict, 'SWITCH-WORTHY');
  assert.equal(decide({ ...passAll(), L1: { state: 'FAIL' } }).verdict, 'SWITCH-WORTHY (conditional on length)');
  assert.equal(decide({ ...passAll(), L1: { state: 'FAIL' }, S3: { state: 'KEEP' } }).verdict, 'KEEP QWEN');
  const d = decide({ ...passAll(), S4: { state: 'UNDECIDED' }, L1: { state: 'FAIL' } });
  assert.equal(d.verdict, 'INCONCLUSIVE'); assert.deepEqual(d.undecided, ['S4']);
  assert.equal(decide({ ...passAll(), cat: { state: 'INCONCLUSIVE' } }).verdict, 'INCONCLUSIVE');
  // an UNDECIDED / FAIL C1 or G1 is never a KEEP
  assert.equal(decide({ ...passAll(), C1: { state: 'FAIL' }, G1: { state: 'FAIL' } }).verdict, 'INCONCLUSIVE');
  // KEEP in one gate while others are UNDECIDED: KEEP stands (completed valid data)
  assert.equal(decide({ ...passAll(), M1: { state: 'KEEP' }, S4: { state: 'UNDECIDED' } }).verdict, 'KEEP QWEN');
});
