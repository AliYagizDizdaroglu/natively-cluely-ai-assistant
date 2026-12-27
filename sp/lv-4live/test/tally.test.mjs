// lv-1205 tally tests: PREREG.frozen.md sections 5-7 applied to synthetic verdicts. Written BEFORE lib/tally-core.mjs (watch them fail first).
import test from 'node:test';
import assert from 'node:assert/strict';
import { tally, classify, earlyStopFires, MARGINS } from '../lib/tally-core.mjs';

// 126 items: 20 EASY, 60 HARD main, 46 follow-up (the PREREG section 1 totals).
const ITEMS = [
  ...Array.from({ length: 20 }, (_, i) => ({ id: `E${i}`, roster: 'live40', cls: 'EASY' })),
  ...Array.from({ length: 60 }, (_, i) => ({ id: `H${i}`, roster: i < 30 ? 'holdout40' : 'scenario50', cls: 'HARD' })),
  ...Array.from({ length: 46 }, (_, i) => ({ id: `F${i}`, roster: i < 23 ? 'holdout40' : 'scenario50', cls: 'FU' })),
];
const OK = { correctness: 2, on_topic: 2, delivery: 2 };
const WEAK = { correctness: 1, on_topic: 2, delivery: 2 };
const WRONG = { correctness: 0, on_topic: 2, delivery: 2 };
// an arm sample: `acc` = how many of the first k items of each class are acceptable; `wrong` = how many of the NEXT items are wrong; the rest weak; `hole` ids
function arm({ easy = 20, hard, fu, wrongHard = 0, wrongFu = 0, holes = [], skip = [] }) {
  const verdicts = {}, holeMap = {};
  const per = { EASY: { acc: easy, wrong: 0 }, HARD: { acc: hard, wrong: wrongHard }, FU: { acc: fu, wrong: wrongFu } };
  const seen = { EASY: 0, HARD: 0, FU: 0 };
  for (const it of ITEMS) {
    if (skip.includes(it.id)) continue;
    const p = per[it.cls], k = seen[it.cls]++;
    if (holes.includes(it.id)) { holeMap[it.id] = 'noAnswer'; continue; }
    verdicts[it.id] = k < p.acc ? OK : k < p.acc + p.wrong ? WRONG : WEAK;
  }
  return { verdicts, holes: holeMap };
}
const EQ = () => arm({ hard: 42, fu: 32 });                  // MH 74/106 = 0.698
function arms(over = {}) {
  return { 'LIVE-r1': EQ(), 'LIVE-r2': EQ(), 'QWEN-r1': EQ(), 'QWEN-r3': EQ(), GEM: EQ(), ...over };
}
const run = (a, extra = {}) => tally({ items: ITEMS, arms: a, ...extra });

test('classify: acceptable = c2 && on2 && d>=1; wrong = c0; else weak', () => {
  assert.equal(classify({ correctness: 2, on_topic: 2, delivery: 1 }), 'acceptable');
  assert.equal(classify({ correctness: 2, on_topic: 2, delivery: 0 }), 'weak');
  assert.equal(classify({ correctness: 2, on_topic: 1, delivery: 2 }), 'weak');
  assert.equal(classify({ correctness: 0, on_topic: 2, delivery: 2 }), 'wrong');
  assert.equal(classify({ correctness: 0, on_topic: 0, delivery: 0 }), 'wrong');
  assert.equal(classify({ correctness: 1, on_topic: 2, delivery: 2 }), 'weak');
});

test('the margins are the PREREG section 6 table', () => {
  assert.deepEqual(MARGINS.GEM, { MH: 0.09, HARD: 0.12, FU: 0.14 });
  assert.deepEqual(MARGINS.QWEN, { MH: 0.08, HARD: 0.10, FU: 0.11 });
});

test('an equal pair (Live = Qwen = GEM): ACCEPTABLE vs both', () => {
  const t = run(arms());
  assert.equal(t.verdict.GEM, 'ACCEPTABLE'); assert.equal(t.verdict.QWEN, 'ACCEPTABLE');
  assert.equal(t.firedCheck, 'none');
  assert.ok(Math.abs(t.rates['LIVE'].MH.rate - 74 / 106) < 1e-9);
  assert.equal(t.rates['LIVE'].HARD.n, 60); assert.equal(t.rates['LIVE'].FU.n, 46); assert.equal(t.rates['LIVE'].EASY.n, 20);
});

test('a clearly worse Live: NOT ACCEPTABLE vs both (MH rate below the margin)', () => {
  const worse = () => arm({ hard: 30, fu: 24 });               // MH 54/106 = 0.51 vs 0.70
  const t = run(arms({ 'LIVE-r1': worse(), 'LIVE-r2': worse() }));
  assert.equal(t.verdict.GEM, 'NOT ACCEPTABLE'); assert.equal(t.verdict.QWEN, 'NOT ACCEPTABLE');
});

test('exactly at the margin passes; one item under fails (vs GEM, MH margin 0.09)', () => {
  // GEM 74/106 = 0.6981; need Live >= 0.6981 - 0.09 = 0.6081 -> 64.46 items on average -> 65 passes (0.6132), 64 fails (0.6038)
  const live = (hard, fu) => arm({ hard, fu });
  const at = run(arms({ 'LIVE-r1': live(36, 29), 'LIVE-r2': live(36, 29) }));      // 65
  assert.equal(at.verdict.GEM, 'ACCEPTABLE', JSON.stringify(at.rates.LIVE.MH));
  const under = run(arms({ 'LIVE-r1': live(36, 28), 'LIVE-r2': live(36, 28) }));   // 64
  assert.equal(under.verdict.GEM, 'NOT ACCEPTABLE');
});

test('INCONCLUSIVE vs X: MH passes but one class misses its margin', () => {
  // GEM HARD 42/60 = 0.70, FU 32/46 = 0.696. Live HARD 33/60 = 0.55 (< 0.70 - 0.12 = 0.58) while FU 40/46 = 0.87; MH = 73/106 passes
  const l = () => arm({ hard: 33, fu: 40 });
  const t = run(arms({ 'LIVE-r1': l(), 'LIVE-r2': l() }));
  assert.equal(t.verdict.GEM, 'INCONCLUSIVE');
  assert.equal(t.verdict.QWEN, 'INCONCLUSIVE');
});

test('safety vs GEM: LIVE wrong (both reps)/2 <= GEM wrong + 2', () => {
  // GEM 0 wrong; Live 5 wrong in each rep -> 5 > 0 + 2 -> NOT ACCEPTABLE even with equal rates
  const lw = () => arm({ hard: 42, fu: 32, wrongHard: 5 });
  const t = run(arms({ 'LIVE-r1': lw(), 'LIVE-r2': lw() }));
  assert.equal(t.safety.GEM.pass, false); assert.equal(t.verdict.GEM, 'NOT ACCEPTABLE');
  // 2 wrong per rep: 2 <= 0 + 2 passes
  const ok = () => arm({ hard: 42, fu: 32, wrongHard: 2 });
  const t2 = run(arms({ 'LIVE-r1': ok(), 'LIVE-r2': ok() }));
  assert.equal(t2.safety.GEM.pass, true); assert.equal(t2.verdict.GEM, 'ACCEPTABLE');
});

test('safety vs QWEN: LIVE wrong (MH, both reps) <= QWEN wrong (MH, both reps) + 3', () => {
  const qw = () => arm({ hard: 42, fu: 32, wrongHard: 1 });       // Qwen 1 wrong per rep -> 2
  const l = (n) => () => arm({ hard: 42, fu: 32, wrongHard: n });
  const pass = run(arms({ 'QWEN-r1': qw(), 'QWEN-r3': qw(), 'LIVE-r1': l(3)(), 'LIVE-r2': l(2)() }));   // 5 <= 2 + 3
  assert.equal(pass.safety.QWEN.pass, true);
  const fail = run(arms({ 'QWEN-r1': qw(), 'QWEN-r3': qw(), 'LIVE-r1': l(3)(), 'LIVE-r2': l(3)() }));   // 6 > 5
  assert.equal(fail.safety.QWEN.pass, false); assert.equal(fail.verdict.QWEN, 'NOT ACCEPTABLE');
});

test('a hole in ANY arm is not acceptable and is not wrong; answered-only rate differs', () => {
  const holes = ['H0', 'H1', 'H2', 'F0'];
  const t = run(arms({ GEM: arm({ hard: 42, fu: 32, holes }), 'QWEN-r1': arm({ hard: 42, fu: 32, holes }) }));
  // GEM: items H0..H2 (acceptable in EQ) and F0 become holes -> MH acceptable 74 - 4 = 70 of 106
  assert.equal(t.rates.GEM.MH.acceptable, 70); assert.equal(t.rates.GEM.MH.holes, 4); assert.equal(t.rates.GEM.MH.wrong, 0);
  assert.ok(Math.abs(t.rates.GEM.MH.rate - 70 / 106) < 1e-9);
  assert.ok(Math.abs(t.rates.GEM.MH.answeredOnlyRate - 70 / 102) < 1e-9);
  // QWEN mean over its two samples: (70 + 74) / 2 / 106
  assert.ok(Math.abs(t.rates.QWEN.MH.rate - 72 / 106) < 1e-9);
});

test('a Live hole counts against Live (not acceptable) in its rate', () => {
  const holes = ['H5', 'F5'];
  const t = run(arms({ 'LIVE-r1': arm({ hard: 42, fu: 32, holes }), 'LIVE-r2': arm({ hard: 42, fu: 32 }) }));
  assert.ok(Math.abs(t.rates.LIVE.MH.rate - ((72 + 74) / 2) / 106) < 1e-9);
  assert.equal(t.reliability.liveHoles, 2); assert.equal(t.reliability.denominator, 252);
});

test('a voided / no-audio item is excluded from ALL arms and from the reliability count', () => {
  const noAudio = ['H0', 'F0', 'E0'];
  const sk = { skip: noAudio };
  const a = {
    'LIVE-r1': arm({ hard: 42, fu: 32, ...sk }), 'LIVE-r2': arm({ hard: 42, fu: 32, ...sk }),
    'QWEN-r1': arm({ hard: 42, fu: 32, ...sk }), 'QWEN-r3': arm({ hard: 42, fu: 32, ...sk }), GEM: arm({ hard: 42, fu: 32, ...sk }),
  };
  const t = run(a, { noAudio });
  assert.equal(t.rates.LIVE.HARD.n, 59); assert.equal(t.rates.LIVE.FU.n, 45); assert.equal(t.rates.LIVE.EASY.n, 19);
  assert.equal(t.reliability.denominator, 2 * 123);
  assert.deepEqual(t.excluded.noAudio.sort(), ['E0', 'F0', 'H0']);
  // an arm that still answers a no-audio item is a harness error: refuse
  assert.throws(() => run(arms(), { noAudio }), /no-audio|noAudio/i);
});

test('an arm item with neither verdict nor hole refuses', () => {
  const a = arms(); delete a.GEM.verdicts.H3;
  assert.throws(() => run(a), /neither a verdict nor a hole/);
});

test('check order 1: not run / early stop / budget stop decide before anything else', () => {
  const notRun = run({}, { status: { r1: 'complete', r2: 'not-run-service' } });
  assert.equal(notRun.verdict.GEM, 'NOT RUN (service)'); assert.equal(notRun.verdict.QWEN, 'NOT RUN (service)'); assert.equal(notRun.firedCheck, '1');
  const early = run({}, { status: { r1: 'complete', r2: 'early-stop' } });
  assert.equal(early.verdict.GEM, 'NOT ACCEPTABLE (reliability)'); assert.equal(early.firedCheck, '1');
  const budget = run({}, { status: { r1: 'budget-stop' } });
  assert.equal(budget.verdict.GEM, 'NO VERDICT (budget stop)'); assert.equal(budget.firedCheck, '1');
});

test('check order 2 before 3: noise > 0.21 (INCONCLUSIVE) wins over a reliability failure', () => {
  const holes = Array.from({ length: 14 }, (_, i) => `H${i + 10}`);
  const a = arms({ 'QWEN-r1': arm({ hard: 55, fu: 40 }), 'QWEN-r3': arm({ hard: 30, fu: 20 }), 'LIVE-r1': arm({ hard: 42, fu: 32, holes }) });
  const t = run(a);
  assert.equal(t.noise.fires, true); assert.equal(t.reliability.fires, true);
  assert.equal(t.firedCheck, '2'); assert.equal(t.verdict.GEM, 'INCONCLUSIVE'); assert.equal(t.verdict.QWEN, 'INCONCLUSIVE');
});

test('check order 3: LIVE holes > 12 of 252 -> NOT ACCEPTABLE (reliability) for BOTH, even when the rates are equal', () => {
  const mk = (n) => arm({ hard: 42, fu: 32, holes: Array.from({ length: n }, (_, i) => `E${i}`) });
  // 13 holes in rep 1 (EASY ids only, so MH rates stay equal), 0 in rep 2 -> 13 > 12
  const t = run(arms({ 'LIVE-r1': mk(13) }));
  assert.equal(t.reliability.liveHoles, 13); assert.equal(t.reliability.fires, true);
  assert.equal(t.firedCheck, '3'); assert.equal(t.verdict.GEM, 'NOT ACCEPTABLE (reliability)'); assert.equal(t.verdict.QWEN, 'NOT ACCEPTABLE (reliability)');
  // exactly 12 does not fire
  const t12 = run(arms({ 'LIVE-r1': mk(12) }));
  assert.equal(t12.reliability.liveHoles, 12); assert.equal(t12.reliability.fires, false);
});

test('check 4: Live stability cap applies AFTER the table (ACCEPTABLE -> INCONCLUSIVE; NOT ACCEPTABLE stays)', () => {
  // Live reps differ by > 0.21 on MH: r1 = 0.85, r2 = 0.55 -> mean 0.70, equal to the comparators -> table ACCEPTABLE -> capped
  const a = arms({ 'LIVE-r1': arm({ hard: 55, fu: 36 }), 'LIVE-r2': arm({ hard: 30, fu: 25 }) });
  const t = run(a);
  assert.equal(t.stability.fires, true); assert.equal(t.firedCheck, '4');
  assert.equal(t.verdict.GEM, 'INCONCLUSIVE'); assert.equal(t.verdict.QWEN, 'INCONCLUSIVE');
  // unstable AND clearly worse: stays NOT ACCEPTABLE
  const b = arms({ 'LIVE-r1': arm({ hard: 40, fu: 30 }), 'LIVE-r2': arm({ hard: 5, fu: 5 }) });
  const t2 = run(b);
  assert.equal(t2.stability.fires, true); assert.equal(t2.verdict.GEM, 'NOT ACCEPTABLE'); assert.equal(t2.verdict.QWEN, 'NOT ACCEPTABLE');
  // an INCONCLUSIVE table verdict stays INCONCLUSIVE (not changed by the cap)
  const c = arms({ 'LIVE-r1': arm({ hard: 33, fu: 45 }), 'LIVE-r2': arm({ hard: 33, fu: 25 }) });
  assert.equal(run(c).verdict.GEM, 'INCONCLUSIVE');
});

test('grader exclusion: > 10% of MH excluded -> INCONCLUSIVE (after checks 1-3); at most 10% is fine', () => {
  const ex = ITEMS.filter((i) => i.cls !== 'EASY').slice(0, 11).map((i) => i.id);   // 11 of 106 = 10.4%
  const sk = { skip: ex };
  const mk = () => ({ 'LIVE-r1': arm({ hard: 42, fu: 32, ...sk }), 'LIVE-r2': arm({ hard: 42, fu: 32, ...sk }), 'QWEN-r1': arm({ hard: 42, fu: 32, ...sk }), 'QWEN-r3': arm({ hard: 42, fu: 32, ...sk }), GEM: arm({ hard: 42, fu: 32, ...sk }) });
  const t = run(mk(), { gradeExcluded: ex });
  assert.equal(t.verdict.GEM, 'INCONCLUSIVE'); assert.equal(t.firedCheck, 'grader-exclusion');
  const ex10 = ex.slice(0, 10);   // 9.4%
  const t10 = run((() => { const s = { skip: ex10 }; return { 'LIVE-r1': arm({ hard: 42, fu: 32, ...s }), 'LIVE-r2': arm({ hard: 42, fu: 32, ...s }), 'QWEN-r1': arm({ hard: 42, fu: 32, ...s }), 'QWEN-r3': arm({ hard: 42, fu: 32, ...s }), GEM: arm({ hard: 42, fu: 32, ...s }) }; })(), { gradeExcluded: ex10 });
  assert.notEqual(t10.firedCheck, 'grader-exclusion');
});

test('earlyStopFires: LIVE holes in rep 1 > 20% of the scored items', () => {
  assert.equal(earlyStopFires(25, 126), false);
  assert.equal(earlyStopFires(26, 126), true);
  assert.equal(earlyStopFires(25, 123), true);   // 20% of 123 = 24.6, 25 > 24.6
});
