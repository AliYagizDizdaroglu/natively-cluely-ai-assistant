// Known answers k1-k14 for a8-decide.mjs (A8.3, rev1 A8r.4, rev2 A8r2.2) plus the definitions, the pre-grading check and the slot
// validity rule. Real verdicts only where the brief says so (k1/k2: the flight's G-sitting verdicts under E/blind, keys under
// E/R-keyhold); everything else is synthetic. Counts only; no answer text exists in any input of this file.
//   node a8-decide.cal.mjs > a8-decide.cal.txt
import fs from 'node:fs';
import path from 'node:path';
import { makeChecker } from './a8-cal-util.mjs';
import { entriesFor, isT, isD, inS, inSprime, GRADER_MODEL } from './a8-common.mjs';
const D = await import(process.env.A8_DECIDE ?? './a8-decide.mjs');
const c = makeChecker('a8-decide known answers (k1-k14)');

// ---- synthetic grids ----
const V = { Y: { correctness: 2, on_topic: 2, delivery: 2 }, w: { correctness: 1, on_topic: 2, delivery: 1 }, X: { correctness: 0, on_topic: 2, delivery: 1 }, o: { correctness: 2, on_topic: 1, delivery: 1 } };
const FE = entriesFor('front'), BE = entriesFor('back');
const GRID = { front: { entries: FE.map((e) => e.entry), reps: 8 }, back: { entries: BE.map((e) => e.entry), reps: 3 } };
/** fn(entry, leg, rep, arm) -> 'Y'|'w'|'X'|'o'|null (null = no row: a hole). */
function synth(fn, grid = GRID) {
    const rows = [];
    for (const leg of ['front', 'back']) for (const [ei, entry] of grid[leg].entries.entries()) {
        const [source, id] = entry.split(':');
        for (let rep = 1; rep <= grid[leg].reps; rep++) for (const arm of ['N', 'B', 'F']) {
            const code = fn({ entry, source, id, ei }, leg, rep, arm);
            if (code) rows.push({ entry, source, id, leg, rep, arm, v1: V[code], v2: V[code], empty: false });
        }
    }
    return rows;
}
const CTX = { voidConditions: [], priorBad: 0, verdictOpened: true, slotsInvalid: [] };
// the neutral PASS base: S entries (front) F = B = 'Y', N = 'w'; everything else 'w' (R1 0<=0, R2 +0, R3 0, R4 = 72 -> PASS)
const base = (e, leg, rep, arm) => (leg === 'front' && inS(e.source, e.id) && arm !== 'N' ? 'Y' : 'w');
const run = (fn, ctx = {}, grid = GRID) => D.decide({ rows: synth(fn, grid), grid, ctx: { ...CTX, ...ctx } });
const rungs = (r) => `${r.bars.r1.status}/${r.bars.r2.status}/${r.bars.r3.status}/${r.bars.r4.status} -> ${r.ladder}`;

// ---- definitions (PREREGISTER 2; A8.3) ----
const g = (cc, on, dd) => ({ correctness: cc, on_topic: on, delivery: dd });
c.ok('consensus-acceptable needs BOTH graders at 2/2/>=1', D.consensusOf(g(2, 2, 1), g(2, 2, 2)).acceptable && !D.consensusOf(g(2, 2, 1), g(1, 2, 2)).acceptable && !D.consensusOf(g(2, 2, 0), g(2, 2, 2)).acceptable);
c.ok('consensus-wrong needs BOTH graders (correctness 0 or on_topic 0)', D.consensusOf(g(0, 2, 1), g(2, 0, 1)).wrong && !D.consensusOf(g(0, 2, 1), g(1, 2, 1)).wrong);
c.ok('consensus off-topic needs BOTH graders on_topic <= 1', D.consensusOf(g(2, 1, 1), g(2, 0, 1)).off && !D.consensusOf(g(2, 1, 1), g(2, 2, 1)).off);
c.ok('an empty prose answer without transientError scores 0/0/0 for both graders: wrong, off-topic, not acceptable', (() => { const x = D.consensusOf(null, null, true); return x.wrong && x.off && !x.acceptable; })());
c.ok('threshold formulas: R3 n=104 -> -8/-16; R4 n=72 -> +15/+4', (() => { const a = D.r3Lines(104), b = D.r4Lines(72); return a.pass === -8 && a.fail === -16 && b.pass === 15 && b.fail === 4; })());

// ---- k1: the flight's real G-sitting verdicts fed as F := block, B := block, N := no-block (eq source) ----
const gs = await D.loadGSitting();
c.ok('k1 setup: 40 front + 24 back graded answers -> block answers become B and F rows, no-block answers N rows (60 front + 36 back rows)', gs.rows.length === 96 && gs.rows.filter((r) => r.leg === 'front').length === 60 && gs.rows.filter((r) => r.leg === 'back').length === 36, `rows ${gs.rows.length} (front ${gs.rows.filter((r) => r.leg === 'front').length}, back ${gs.rows.filter((r) => r.leg === 'back').length})`);
const k1 = D.decide({ rows: gs.rows, grid: gs.grid, ctx: CTX });
c.out('# k1 printed report (the flight\'s real G-sitting verdicts as F := block, B := block, N := no-block; counts and Y/X/o/w letters only):');
for (const l of k1.lines) c.out(`#   ${l}`);
c.ok('k1 R3 delta 0 -> PASS (eq S1Q04F+S1Q06F+S2Q08F, n=15)', k1.bars.r3.delta === 0 && k1.bars.r3.status === 'PASS' && k1.bars.r3.n === 15, `delta ${k1.bars.r3.delta} n ${k1.bars.r3.n} lines ${k1.bars.r3.passLine}/${k1.bars.r3.failLine}`);
const pi = (id) => k1.perEntry[`eq:${id}`];
c.ok('k1 per-item F-N reproduces RESULT: S1Q04F +2, S1Q06F +3, S2Q08F +2 (in S); S2Q05F -4 (in T)', pi('S1Q04F').fMinusN === 2 && pi('S1Q06F').fMinusN === 3 && pi('S2Q08F').fMinusN === 2 && pi('S2Q05F').fMinusN === -4, ['S1Q04F', 'S1Q06F', 'S2Q08F', 'S2Q05F'].map((i) => `${i} ${pi(i).fMinusN}`).join(' '));
c.ok('k1 block/no-block acceptable per item = RESULT (2/0, 4/1, 4/2, 0/4)', [['S1Q04F', 2, 0], ['S1Q06F', 4, 1], ['S2Q08F', 4, 2], ['S2Q05F', 0, 4]].every(([i, b, n]) => pi(i).accB === b && pi(i).accN === n), ['S1Q04F', 'S1Q06F', 'S2Q08F', 'S2Q05F'].map((i) => `${i} ${pi(i).accB}/${pi(i).accN}`).join(' '));
c.ok('k1 per-rep strings = RESULT table (block: Y w w Y w for S1Q04F ... no-block: Y Y w Y Y for S2Q05F)', pi('S1Q04F').strings.B === 'YwwYw' && pi('S2Q05F').strings.N === 'YYwYY' && pi('S2Q05F').strings.B === 'wwwww' && pi('S1Q06F').strings.B === 'YYwYY', `${pi('S1Q04F').strings.B} ${pi('S2Q05F').strings.N} ${pi('S2Q05F').strings.B} ${pi('S1Q06F').strings.B}`);
c.ok('k1 back leg acceptable block/no-block = RESULT (2/1, 3/0, 1/1, 1/0)', [['S1Q04F', 2, 1], ['S1Q06F', 3, 0], ['S2Q05F', 1, 1], ['S2Q08F', 1, 0]].every(([i, b, n]) => k1.perEntryBack[`eq:${i}`].accB === b && k1.perEntryBack[`eq:${i}`].accN === n));
c.ok('k1 no wrong, no off-topic in either arm (RESULT: 0/0)', k1.bars.r1.status === 'PASS' && k1.bars.r2.n === 20 && k1.bars.r2.delta === 0);

// ---- k2: F := N's verdicts -> R3 = -(B - N), R4 = 0 -> FAIL ----
const k2rows = gs.rows.filter((r) => r.arm !== 'F').concat(gs.rows.filter((r) => r.arm === 'N').map((r) => ({ ...r, arm: 'F' })));
const k2 = D.decide({ rows: k2rows, grid: gs.grid, ctx: CTX });
c.ok('k2 R4 = 0 -> FAIL', k2.bars.r4.delta === 0 && k2.bars.r4.status === 'FAIL', `delta ${k2.bars.r4.delta} lines ${k2.bars.r4.passLine}/${k2.bars.r4.failLine}`);
c.ok('k2 R3 = -(B - N) = -7 -> FAIL', k2.bars.r3.delta === -7 && k2.bars.r3.status === 'FAIL', `delta ${k2.bars.r3.delta} lines ${k2.bars.r3.passLine}/${k2.bars.r3.failLine}`);
c.ok('k2 ladder FAIL', k2.ladder === 'FAIL', rungs(k2));

// ---- k3: one synthetic consensus-wrong added to F in T while S' has F < B -> R1 FAIL (no netting) ----
const k3 = run((e, leg, rep, arm) => {
    if (leg === 'front' && isT(e.source, e.id) && e.entry === 'eq:S2Q05F' && rep === 1 && arm === 'F') return 'X';          // a wrong in F, cell front T
    if (leg === 'front' && e.entry === 's50m:S1Q04F' && arm === 'B' && rep <= 2) return 'X';                                  // two wrongs in B inside S': F < B there
    return base(e, leg, rep, arm);
});
c.ok('k3 R1 FAIL although S\' has F < B (no netting)', k3.bars.r1.status === 'FAIL' && k3.bars.r1.cells.find((x) => x.cell === 'front T').breached && !k3.bars.r1.cells.find((x) => x.cell === "front S'").breached, rungs(k3));
c.ok("k3 the breach names its entry and rep", k3.bars.r1.cells.find((x) => x.cell === 'front T').rows.some((r) => r.entry === 'eq:S2Q05F' && r.rep === 1), JSON.stringify(k3.bars.r1.cells.find((x) => x.cell === 'front T').rows));
c.ok('k3 ladder FAIL', k3.ladder === 'FAIL' && /PARKED/.test(k3.consequence));
c.ok('k3 control: without the F wrong the same grid PASSES', (() => { const r = run((e, leg, rep, arm) => (leg === 'front' && e.entry === 's50m:S1Q04F' && arm === 'B' && rep <= 2 ? 'X' : base(e, leg, rep, arm))); return r.bars.r1.status === 'PASS'; })());

// ---- k4 / k13: R2 ----
const offF = (n) => (e, leg, rep, arm) => { if (leg === 'front' && isT(e.source, e.id) && arm === 'F' && e.id === 'S2Q05F' && e.source === 's50m' && rep <= n) return 'o'; if (leg === 'front' && isT(e.source, e.id) && arm === 'F' && e.id === 'S2Q05F' && e.source === 's50l' && rep <= Math.max(0, n - 8)) return 'o'; return base(e, leg, rep, arm); };
c.ok('k4 +2 off-topic in F -> R2 PASS', run(offF(2)).bars.r2.status === 'PASS' && run(offF(2)).bars.r2.delta === 2);
c.ok('k4 +3 off-topic in F -> R2 PASS', run(offF(3)).bars.r2.status === 'PASS' && run(offF(3)).bars.r2.delta === 3);
c.ok('k4 +4 off-topic in F -> R2 FAIL', run(offF(4)).bars.r2.status === 'FAIL' && run(offF(4)).ladder === 'FAIL', rungs(run(offF(4))));
c.ok('k13 R2 at n = 130: +4 FAIL, +3 PASS', D.judgeR2(130, 4) === 'FAIL' && D.judgeR2(130, 3) === 'PASS' && D.judgeR2(144, 4) === 'FAIL' && D.judgeR2(40, 4) === 'FAIL' && D.judgeR2(40, 3) === 'PASS');

// ---- k5: holes ----
const holeAt = (list) => (e, leg, rep, arm) => (list.some(([en, l, r, a]) => en === e.entry && l === leg && r === rep && a === arm) ? null : base(e, leg, rep, arm));
const k5 = run(holeAt([['eq:S1Q04F', 'front', 1, 'F'], ['s50m:D1', 'front', 1, 'N']]));
c.ok('k5 two holes in one (leg, rep) -> INCOMPLETE (all bars would otherwise PASS)', k5.ladder === 'INCOMPLETE' && k5.holes.some((h) => h.leg === 'front' && h.rep === 1 && h.incomplete === 2), `${rungs(k5)}; holes ${JSON.stringify(k5.holes)}`);
const k5b = run(holeAt([['eq:S1Q04F', 'front', 1, 'F'], ['s50m:D1', 'front', 2, 'N']]));
c.ok('k5 control: one hole in each of two reps -> not INCOMPLETE; the bars use their own complete-pair n', k5b.ladder === 'PASS' && k5b.bars.r3.n === 103 && k5b.bars.r4.n === 71, `n r3 ${k5b.bars.r3.n} r4 ${k5b.bars.r4.n}; ${rungs(k5b)}`);
c.ok('k5 a hole in (leg, rep) of the back leg counts per leg', run(holeAt([['eq:S1Q04F', 'back', 1, 'F'], ['s50m:S1Q06F', 'back', 1, 'B']])).ladder === 'INCOMPLETE');

// ---- k6 / k11 / k12 / k14: R3 and R4 lines ----
const r4With = (d) => (e, leg, rep, arm) => { if (leg !== 'front' || !inS(e.source, e.id)) return 'w'; const k = FE.filter((x) => inS(x.source, x.id)).findIndex((x) => x.entry === e.entry) * 8 + (rep - 1); return arm === 'N' ? 'w' : (k < d ? 'Y' : 'w'); };
for (const [d, want] of [[15, 'PASS'], [14, 'INCONCLUSIVE'], [5, 'INCONCLUSIVE'], [4, 'FAIL'], [0, 'FAIL']]) c.ok(`k6 R4 at F-N = +${d} (n=72) -> ${want}`, (() => { const r = run(r4With(d)); return r.bars.r4.delta === d && r.bars.r4.n === 72 && r.bars.r4.status === want; })(), `lines ${D.r4Lines(72).pass}/${D.r4Lines(72).fail}`);
const r3With = (k) => (e, leg, rep, arm) => { if (leg === 'front' && inS(e.source, e.id) && arm !== 'N') return 'Y'; if (leg === 'front' && isD(e.id) && !isT(e.source, e.id)) { const idx = FE.filter((x) => isD(x.id) && !isT(x.source, x.id)).findIndex((x) => x.entry === e.entry) * 8 + (rep - 1); if (arm === 'B') return 'Y'; if (arm === 'F') return idx < k ? 'w' : 'Y'; } return 'w'; };
for (const [k, want] of [[0, 'PASS'], [8, 'PASS'], [9, 'INCONCLUSIVE'], [15, 'INCONCLUSIVE'], [16, 'FAIL']]) c.ok(`k6 R3 at F-B = -${k} (n=104) -> ${want}`, (() => { const r = run(r3With(k)); return r.bars.r3.delta === -k && r.bars.r3.n === 104 && r.bars.r3.status === want; })());
c.ok('k11 R3 at n = 98: lines -8 / -16; -8 PASS, -16 FAIL (integration: 6 B-rows missing in 6 different reps)', (() => {
    const miss = new Set([1, 2, 3, 4, 5, 6].map((r) => `eq:S1Q04F|${r}`));        // B rows of six F=B pairs (S entry, rep 1..6): n 104 -> 98, delta untouched
    const mk = (k) => { const f = r3With(k); return (e, leg, rep, arm) => (arm === 'B' && leg === 'front' && miss.has(`${e.entry}|${rep}`) ? null : f(e, leg, rep, arm)); };
    const a = run(mk(8)), b = run(mk(16)); const L = D.r3Lines(98);
    return a.bars.r3.n === 98 && b.bars.r3.n === 98 && L.pass === -8 && L.fail === -16 && a.bars.r3.delta === -8 && a.bars.r3.status === 'PASS' && b.bars.r3.delta === -16 && b.bars.r3.status === 'FAIL';
})());
c.ok('k12 R3 at n = 91: lines -7 / -14; -7 PASS, -8 INCONCLUSIVE', (() => { const L = D.r3Lines(91); return L.pass === -7 && L.fail === -14 && D.judgeR3(91, -7) === 'PASS' && D.judgeR3(91, -8) === 'INCONCLUSIVE' && D.judgeR3(91, -14) === 'FAIL'; })());
c.ok('k14 R4 at n = 64: lines +13 / +4 (max(3, ceil(3.05)=4)); +13 PASS, +12 INCONCLUSIVE, +4 FAIL', (() => { const L = D.r4Lines(64); return L.pass === 13 && L.fail === 4 && D.judgeR4(64, 13) === 'PASS' && D.judgeR4(64, 12) === 'INCONCLUSIVE' && D.judgeR4(64, 4) === 'FAIL'; })());

// ---- k7 / k9: the ladder ----
const k7 = run((e, leg, rep, arm) => (leg === 'front' && e.entry === 'eq:S2Q05F' && rep === 1 && arm === 'F' ? 'X' : base(e, leg, rep, arm)), { voidConditions: ['a VOID condition found after grading in the back leg'] });
c.ok('k7 an R1 breach together with a model-stage VOID condition -> FAIL, not VOID', k7.ladder === 'FAIL' && k7.voidConditions.length === 1, rungs(k7));
const k9a = run(base, { voidConditions: ['filter-chain sha differs between arms'], priorBad: 0 });
const k9b = run(base, { voidConditions: ['filter-chain sha differs between arms'], priorBad: 1 });
c.ok('k9 a first VOID found after a verdict was opened -> PARKED (F2c)', k9a.ladder === 'VOID' && /PARKED/.test(k9a.consequence), `${k9a.ladder}: ${k9a.consequence}`);
c.ok('k9 a second VOID -> PARKED', k9b.ladder === 'VOID' && /PARKED/.test(k9b.consequence), `${k9b.ladder}: ${k9b.consequence}`);
const k9c = D.decide({ rows: synth(base), grid: GRID, ctx: { ...CTX, verdictOpened: false, voidConditions: ['x'], priorBad: 0 } });
c.ok('k9 control: a first VOID before any verdict is opened -> the ONE whole-sitting re-run, not PARKED', k9c.ladder === 'VOID' && /re-run/.test(k9c.consequence) && !/PARKED/.test(k9c.consequence), k9c.consequence);
c.ok('ladder PASS when everything passes', run(base).ladder === 'PASS', rungs(run(base)));
c.ok('ladder INCONCLUSIVE (R4 +14) is treated as FAIL -> PARKED', (() => { const r = run(r4With(14)); return r.ladder === 'INCONCLUSIVE' && /PARKED/.test(r.consequence); })());
c.ok('the T cell gates R1 but not R3/R4 (a T-only acceptable loss does not move R3)', (() => { const r = run((e, leg, rep, arm) => (leg === 'front' && e.id === 'S2Q05F' && arm === 'F' ? 'w' : leg === 'front' && e.id === 'S2Q05F' && arm === 'B' ? 'Y' : base(e, leg, rep, arm))); return r.bars.r3.status === 'PASS' && r.bars.r3.delta === 0 && r.bars.r3.n === 104; })());

// ---- k10: an invalid grader slot -> the tool refuses to print any bar ----
const k10 = D.decide({ rows: synth(base), grid: GRID, ctx: { ...CTX, slotsInvalid: ['blind-3.g2: model claude-opus-5 is not claude-opus-5-5'] } });
c.ok('k10 an invalid slot: REFUSED, no bar, no ladder line', k10.refused === true && k10.bars === undefined && k10.lines.every((l) => !/^R[1-4]/.test(l)), k10.lines.join(' | ').slice(0, 140));
const slots = [{ file: 'blind-1', grader: 'g1', model: GRADER_MODEL, memory: 'ABSENT', audit: 'clean', verdicts: true }, { file: 'blind-1', grader: 'g2', model: 'claude-opus-5', memory: 'ABSENT', audit: 'clean', verdicts: true }, { file: 'blind-2', grader: 'g1', model: GRADER_MODEL, memory: 'LOADED', audit: 'clean', verdicts: true }, { file: 'blind-2', grader: 'g2', model: GRADER_MODEL, memory: 'ABSENT', audit: 'dirty', verdicts: true }, { file: 'blind-3', grader: 'g1', model: GRADER_MODEL, memory: 'ABSENT', audit: 'clean', verdicts: false }];
const bad = D.checkSlots(slots, ['blind-1', 'blind-2', 'blind-3']);
c.ok('slot validity: wrong model, memory LOADED, audit dirty, missing verdicts and a never-launched slot are all named', bad.length === 5 && bad.some((x) => /model/.test(x)) && bad.some((x) => /memory/i.test(x)) && bad.some((x) => /audit/i.test(x)) && bad.some((x) => /verdicts/i.test(x)) && bad.some((x) => /blind-3\.g2/.test(x)), bad.join(' | ').slice(0, 220));
c.ok('slot validity: all slots valid -> none named', D.checkSlots(['blind-1', 'blind-2'].flatMap((f) => ['g1', 'g2'].map((gg) => ({ file: f, grader: gg, model: GRADER_MODEL, memory: 'ABSENT', audit: 'clean', verdicts: true }))), ['blind-1', 'blind-2']).length === 0);

// ---- k8: the pre-grading check ----
const recFor = (leg, entry, arm, rep, over = {}) => ({ entry, leg, arm, rep, model: leg === 'front' ? 'gemini-3.5-flash-lite' : 'gemini-3.1-flash-lite', thinking: leg === 'front' ? 'HIGH' : 'LOW', builderRun: 'RUN1', filterSha12: 'FSHA', at: '2026-12-01T10:00:00.000Z', end: '2026-12-01T10:00:05.000Z', stopAt: '2026-12-02T06:58:00.000Z', ...over });
const stores = (mod = () => ({})) => { const s = { front: {}, back: {} }; for (const leg of ['front', 'back']) for (const entry of GRID[leg].entries) for (let rep = 1; rep <= GRID[leg].reps; rep++) for (const arm of ['N', 'B', 'F']) s[leg][`${entry}|${arm}|r${rep}`] = recFor(leg, entry, arm, rep, mod(leg, entry, arm, rep)); return s; };
const pc = (st, over = {}) => D.precheck({ stores: st, grid: GRID, expect: { builderRun: 'RUN1', resetIso: '2026-12-01T07:00:00.000Z', ...over } });
c.ok('k8 precheck: a clean record set -> OK', pc(stores()).status === 'OK', pc(stores()).status);
const k8 = pc(stores((leg, entry, arm, rep) => (leg === 'front' && entry === 'eq:S1Q04F' && arm === 'F' && rep === 3 ? { model: 'gemini-3.1-flash-lite' } : {})));
c.ok('k8 one F record on the wrong model -> VOID (before any blind file)', k8.status === 'VOID' && k8.reasons.some((x) => /model/.test(x)), k8.reasons.join(' | ').slice(0, 160));
c.ok('precheck: a record at the wrong thinking level -> VOID', pc(stores((leg, entry, arm, rep) => (leg === 'back' && rep === 1 && arm === 'B' && entry === 'eq:S1Q06F' ? { thinking: 'HIGH' } : {}))).status === 'VOID');
c.ok('precheck: two filter shas -> VOID', pc(stores((leg, entry, arm, rep) => (arm === 'F' && rep === 2 ? { filterSha12: 'OTHER' } : {}))).status === 'VOID');
c.ok('precheck: two builder runs, or not the manifest\'s -> VOID', pc(stores((leg, entry, arm, rep) => (rep === 1 && arm === 'N' ? { builderRun: 'RUN2' } : {}))).status === 'VOID' && pc(stores(), { builderRun: 'RUN9' }).status === 'VOID');
c.ok('precheck: a leg that straddles a reset (a record after the stop) -> VOID', pc(stores((leg, entry, arm, rep) => (leg === 'back' && rep === 3 && entry === 'eq:S2Q08F' && arm === 'F' ? { end: '2026-12-02T07:00:30.000Z' } : {}))).status === 'VOID');
c.ok('precheck: a leg split across quota days (records before the reset) -> VOID', pc(stores((leg, entry, arm, rep) => (leg === 'front' && rep === 1 && arm === 'N' && entry === 'eq:S1Q04F' ? { at: '2026-12-01T06:59:00.000Z' } : {}))).status === 'VOID');
c.ok('precheck: two incomplete triples in one (leg, rep) after the fill -> INCOMPLETE, not VOID', (() => { const st = stores(); st.front['eq:S1Q04F|F|r1'].transientError = 'x'; st.front['s50m:D1|N|r1'].transientError = 'y'; const r = pc(st); return r.status === 'INCOMPLETE' && r.holes.some((h) => h.leg === 'front' && h.rep === 1 && h.incomplete === 2); })());
c.ok('precheck: one hole per rep -> OK (counted, not incomplete)', (() => { const st = stores(); st.front['eq:S1Q04F|F|r1'].transientError = 'x'; st.front['s50m:D1|N|r2'].transientError = 'y'; const r = pc(st); return r.status === 'OK' && r.holeCount === 2; })());
c.ok('precheck: VOID outranks INCOMPLETE in its own output (the arms are invalid either way)', (() => { const st = stores((leg, entry, arm, rep) => (arm === 'F' && rep === 3 && leg === 'front' ? { model: 'x' } : {})); st.front['eq:S1Q04F|F|r1'].transientError = 'x'; st.front['s50m:D1|N|r1'].transientError = 'y'; return pc(st).status === 'VOID'; })());
c.ok('precheck: wrong record count (a slot with no record at all) -> named', (() => { const st = stores(); delete st.front['eq:S1Q04F|F|r8']; const r = pc(st); return r.status !== 'OK' && r.reasons.some((x) => /record/.test(x)); })());

// ---- reports ----
c.ok('latency report: paired medians F-B and F-N of TTFT, words, thoughts; F10 lines named', (() => {
    const recs = [];
    for (const leg of ['front']) for (const entry of GRID.front.entries) for (let rep = 1; rep <= 8; rep++) for (const arm of ['N', 'B', 'F']) recs.push({ ...recFor(leg, entry, arm, rep), ttft: 1000 + (arm === 'F' ? 1200 : 0), words: 60 + (arm === 'F' ? 11 : 0), thoughts: 100 + (arm === 'F' ? 160 : 0), spoken: 'x' });
    const r = D.latencyReport(recs);
    return r.fMinusN.ttft === 1200 && r.fMinusN.words === 11 && r.fMinusN.thoughts === 160 && r.f10.length === 3 && r.pairsFN === 144;
})());
const rep = D.formatReport(k1);
c.ok('the printed report shows every clause with its n and its computed line', ['R1', 'R2', 'R3', 'R4'].every((x) => rep.some((l) => l.startsWith(x) && /n=\d+/.test(l))) && rep.some((l) => /LADDER/.test(l)), `${rep.length} lines`);
c.ok('the printed report holds no per-answer text field', rep.every((l) => !/spoken|answer text/i.test(l)));
const tmpd = (await import('node:path')).join((await import('./a8-common.mjs')).A8, 'cal-tmp-decide2'); fs.mkdirSync(tmpd, { recursive: true });
// ================= fix round 1 =================
// I3: the second-VOID rule is enforced where it bites (precheck time, before any verdict), and tested with the clause alone deciding
await c.run('I3 k9b (real): verdictOpened:false, priorBad:1, a VOID -> PARKED (only the priorBad clause can say so)', async () => { const r = run(base, { verdictOpened: false, voidConditions: ['filter-chain sha differs between arms'], priorBad: 1 }); return r.ladder === 'VOID' && /PARKED/.test(r.consequence) && /second/.test(r.consequence); });
await c.run('I3 k9a (real): verdictOpened:false, priorBad:0, a VOID -> the ONE whole-sitting re-run', async () => { const r = run(base, { verdictOpened: false, voidConditions: ['x'], priorBad: 0 }); return /re-run/.test(r.consequence) && !/PARKED/.test(r.consequence); });
await c.run('I3 consequenceFor(status, priorBad): VOID/INCOMPLETE with no earlier bad sitting -> the ONE re-run; with one -> PARKED (F2c); OK -> proceed', async () => /re-run/.test(D.consequenceFor('VOID', 0)) && /re-run/.test(D.consequenceFor('INCOMPLETE', 0)) && /PARKED/.test(D.consequenceFor('VOID', 1)) && /PARKED/.test(D.consequenceFor('INCOMPLETE', 2)) && !/PARKED|re-run/.test(D.consequenceFor('OK', 3)));
await c.run('I3 priorBadCount reads SITTINGS history: earlier VOID/INCOMPLETE sittings count, OK ones and the current one do not', async () => D.priorBadCount([{ id: 'A', status: 'VOID' }, { id: 'B', status: 'OK' }, { id: 'C', status: 'INCOMPLETE' }, { id: 'CUR', status: 'VOID' }], 'CUR') === 2 && D.priorBadCount([], 'CUR') === 0);
await c.run('I3 recordSitting upserts by sitting id (a rerun of the same precheck does not double count)', async () => { const f = path.join(tmpd, 'SITTINGS.json'); fs.rmSync(f, { force: true }); D.recordSitting(f, { id: 'S1', status: 'VOID' }); D.recordSitting(f, { id: 'S1', status: 'VOID' }); D.recordSitting(f, { id: 'S2', status: 'OK' }); const h = JSON.parse(fs.readFileSync(f, 'utf8')); return h.length === 2 && D.priorBadCount(h, 'S2') === 1; });
// M8: precheck refuses without the quota reset
await c.refuses('M8 precheck with no quota-day reset (an empty front store gave none) refuses instead of skipping the one-quota-day check', async () => { D.precheck({ stores: stores(), grid: GRID, expect: { builderRun: 'RUN1' } }); }, /reset/i);
// I5: a slot whose three attempts are all invalid
await c.run('I5 a slot with 3 invalid attempts (exhausted) -> decide REFUSES with INCOMPLETE, no remedy: PARKED, no bar line', async () => { const r = D.decide({ rows: synth(base), grid: GRID, ctx: { ...CTX, slotsExhausted: ['blind-04.g1: 3 invalid attempts'] } }); return r.refused === true && r.ladder === 'INCOMPLETE' && /PARKED/.test(r.consequence) && r.lines.every((l) => !/^R[1-4]/.test(l)); });
await c.run('I5 checkSlots names an exhausted slot as invalid and as exhausted', async () => { const bad = D.checkSlots([{ file: 'blind-04', grader: 'g1', model: 'claude-opus-5', memory: 'ABSENT', audit: 'clean', verdicts: true, attempts: 3, exhausted: true }, { file: 'blind-04', grader: 'g2', model: GRADER_MODEL, memory: 'ABSENT', audit: 'clean', verdicts: true }], ['blind-04']); return bad.length === 1 && /exhausted/.test(bad[0]) && D.exhaustedSlots([{ file: 'blind-04', grader: 'g1', exhausted: true }]).length === 1; });

// N4 / N5: the precheck CLI (spawned): the history file follows the folder, and an opened verdict parks
{
    const { spawnSync } = await import('node:child_process');
    const { A8: A8dir } = await import('./a8-common.mjs');
    const mkDir = (name, withVerdicts) => { const d = path.join(tmpd, name); fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); const st = stores(); fs.writeFileSync(path.join(d, 'a8.records.front.json'), JSON.stringify(st.front)); fs.writeFileSync(path.join(d, 'a8.records.back.json'), JSON.stringify(st.back)); if (withVerdicts) { fs.mkdirSync(path.join(d, 'blind')); fs.writeFileSync(path.join(d, 'blind', 'verdicts.blind-01.g1.json'), '{}'); } return d; };
    const cli = (dir, env = {}) => { const e = { ...process.env, ...env }; if (!('A8_SITTINGS' in env)) delete e.A8_SITTINGS; if (!('A8_OUT_DIR' in env)) delete e.A8_OUT_DIR; return spawnSync(process.execPath, [path.join(A8dir, 'a8-decide.mjs'), '--precheck', '--dir', dir], { encoding: 'utf8', env: e }); };
    const realHist = path.join(A8dir, 'SITTINGS.json'); const existedBefore = fs.existsSync(realHist);
    const r1 = cli(mkDir('cli-reh', false));
    const touched = !existedBefore && fs.existsSync(realHist); if (touched) fs.rmSync(realHist);
    c.ok('N4 a rehearsal --precheck --dir (not the real run folder, no A8_SITTINGS) does NOT record a sitting: A8/SITTINGS.json is not created and the output says so', r1.status === 1 && /SITTINGS: not recorded/.test(r1.stdout) && !touched && /CONSEQUENCE: the ONE whole-sitting re-run/.test(r1.stdout), r1.stdout.split(String.fromCharCode(10)).filter((l) => /CONSEQUENCE|SITTINGS/.test(l)).join(' / ').slice(0, 160));
    const d2 = mkDir('cli-real', false); const hist2 = path.join(tmpd, 'SITTINGS.json'); fs.rmSync(hist2, { force: true });
    const r2 = cli(d2, { A8_OUT_DIR: d2 }); const r2b = cli(d2, { A8_OUT_DIR: d2 });
    const h2 = fs.existsSync(hist2) ? JSON.parse(fs.readFileSync(hist2, 'utf8')) : [];
    c.ok('N4 when --dir IS the real run folder the sitting is recorded beside it, once (a rerun upserts), and its own line is not counted as an earlier bad sitting', h2.length === 1 && h2[0].status === 'VOID' && /re-run/.test(r2b.stdout) && !/PARKED/.test(r2b.stdout), JSON.stringify(h2.map((x) => x.status)));
    const r3 = cli(mkDir('cli-open', true));
    if (!existedBefore && fs.existsSync(realHist)) fs.rmSync(realHist);          // a broken N4 clause must not leave a fake sitting in the real history
    c.ok('N5 any verdicts.* in blind/ counts as a verdict opened: a precheck VOID then reads PARKED, not the one re-run', /CONSEQUENCE: PARKED \(VOID found after a verdict was opened/.test(r3.stdout), r3.stdout.split(String.fromCharCode(10)).filter((l) => /CONSEQUENCE/.test(l)).join(' / ').slice(0, 160));
}
// ---- integration: a8-blind output -> synthetic verdict files -> loadSitting -> decide (the loaders agree with the builder) ----
{
    const fsm = await import('node:fs'); const pth = await import('node:path');
    const { A8, LEGS: LG, sha: shaf, sha12: sha12f } = await import('./a8-common.mjs');
    const BL = await import('./a8-blind.mjs');
    const base_ = pth.join(A8, 'cal-tmp-decide');
    fsm.rmSync(base_, { recursive: true, force: true }); fsm.mkdirSync(base_, { recursive: true });
    const stores = { front: {}, back: {} };
    for (const leg of ['front', 'back']) for (const e of entriesFor(leg)) for (let r_ = 1; r_ <= LG[leg].reps; r_++) for (const arm of ['N', 'B', 'F']) { const key = `${e.entry}|${arm}|r${r_}`; stores[leg][key] = { key, entry: e.entry, source: e.source, id: e.id, leg, arm, rep: r_, model: LG[leg].model, thinking: LG[leg].thinking, spoken: `placeholder ${sha12f(key)}` }; }
    const out = await BL.buildBlind({ stores, precheck: { status: 'OK', recordsSha: shaf(JSON.stringify(stores)) }, outBlind: pth.join(base_, 'blind'), outKeys: pth.join(base_, 'keyhold') });
    // verdicts: F and B acceptable on every S entry, N weak (so R3 = 0, R4 = +72), everything else weak
    const slotsOk = [];
    for (const f of out.index.files) {
        const key = JSON.parse(fsm.readFileSync(pth.join(base_, 'keyhold', `key.${f.name}.json`), 'utf8'));
        for (const g of ['g1', 'g2']) {
            const v = {};
            for (const [k, m] of Object.entries(key)) v[k] = { ...(inS(m.source, m.id) && m.leg === 'front' && m.arm !== 'N' ? V.Y : V.w), reason: 'SENTINEL-REASON-TEXT' };
            fsm.writeFileSync(pth.join(base_, 'blind', `verdicts.${f.name}.${g}.json`), JSON.stringify(v));
            slotsOk.push({ file: f.name, grader: g, model: GRADER_MODEL, memory: 'ABSENT', audit: 'clean', attempt: 1, attempts: 1, verdictsSha: shaf(fsm.readFileSync(pth.join(base_, 'blind', `verdicts.${f.name}.${g}.json`))) });
        }
    }
    fsm.writeFileSync(pth.join(base_, 'slots.json'), JSON.stringify(slotsOk));
    const S = D.loadSitting(pth.join(base_, 'blind'), pth.join(base_, 'keyhold'), pth.join(base_, 'slots.json'));
    c.ok('integration: 540 rows from 18 files x 2 graders; 36 slots all valid', S.rows.length === 540 && S.slots.length === 36 && D.checkSlots(S.slots, S.files).length === 0, `rows ${S.rows.length} slots ${S.slots.length}`);
    c.ok('integration: the verdict reason text is never loaded into a row', S.rows.every((r) => !('reason' in r.v1) && !('reason' in r.v2)) && !JSON.stringify(S.rows).includes('SENTINEL'));
    const res = D.decide({ rows: S.rows, grid: D.nominalGrid(), ctx: { ...CTX, slotsInvalid: D.checkSlots(S.slots, S.files) } });
    c.ok('integration: R3 n=104 delta 0 PASS; R4 n=72 +72 PASS; ladder PASS', res.bars.r3.n === 104 && res.bars.r3.delta === 0 && res.bars.r4.n === 72 && res.bars.r4.delta === 72 && res.ladder === 'PASS', rungs(res));
    // N2: a verdicts file that is not the attempt the slot was judged on (swapped after a8-slots bound its sha) -> that slot is invalid, decide refuses
    const swapF = pth.join(base_, 'blind', 'verdicts.blind-02.g1.json'); const swapOrig = fsm.readFileSync(swapF, 'utf8');
    fsm.writeFileSync(swapF, JSON.stringify({ ...JSON.parse(swapOrig), 'eq:S1Q04F#1': { correctness: 0, on_topic: 0, delivery: 0 } }));
    const Sw = D.loadSitting(pth.join(base_, 'blind'), pth.join(base_, 'keyhold'), pth.join(base_, 'slots.json')); const badSw = D.checkSlots(Sw.slots, Sw.files);
    c.ok('N2 a swapped verdicts file (sha differs from the one bound in slots.json) -> blind-02.g1 named invalid, decide REFUSES', badSw.length === 1 && /blind-02.g1/.test(badSw[0]) && /sha/.test(badSw[0]) && D.decide({ rows: Sw.rows, grid: D.nominalGrid(), ctx: { ...CTX, slotsInvalid: badSw } }).refused === true, badSw.join(' | ').slice(0, 160));
    fsm.writeFileSync(swapF, swapOrig);
    const noSha = JSON.parse(fsm.readFileSync(pth.join(base_, 'slots.json'), 'utf8')); delete noSha[0].verdictsSha; fsm.writeFileSync(pth.join(base_, 'slots2.json'), JSON.stringify(noSha));
    const Ns = D.loadSitting(pth.join(base_, 'blind'), pth.join(base_, 'keyhold'), pth.join(base_, 'slots2.json'));
    c.ok('N2 a slot with no bound sha (a hand-typed slot) is invalid: the binding is not optional', D.checkSlots(Ns.slots, Ns.files).length === 1);
    // one grader leaves a key out -> that slot's verdicts are incomplete -> the tool refuses
    const vf = pth.join(base_, 'blind', 'verdicts.blind-03.g2.json'); const vv = JSON.parse(fsm.readFileSync(vf, 'utf8')); delete vv[Object.keys(vv)[0]]; fsm.writeFileSync(vf, JSON.stringify(vv));
    const S2 = D.loadSitting(pth.join(base_, 'blind'), pth.join(base_, 'keyhold'), pth.join(base_, 'slots.json'));
    const bad2 = D.checkSlots(S2.slots, S2.files);
    c.ok('integration (k10): a verdicts file missing one key -> blind-03.g2 named invalid -> decide REFUSES to print a bar', bad2.length === 1 && /blind-03\.g2/.test(bad2[0]) && D.decide({ rows: S2.rows, grid: D.nominalGrid(), ctx: { ...CTX, slotsInvalid: bad2 } }).refused === true, bad2.join(' | '));
    // a verdict outside 0..2 is incomplete as well
    vv[Object.keys(vv)[0]] = { correctness: 3, on_topic: 2, delivery: 2 }; fsm.writeFileSync(vf, JSON.stringify(vv));
    c.ok('integration: a verdict score of 3 (out of range) -> the slot is invalid', D.checkSlots(D.loadSitting(pth.join(base_, 'blind'), pth.join(base_, 'keyhold'), pth.join(base_, 'slots.json')).slots, S.files).some((x) => /blind-03\.g2/.test(x)));
}
const fin = c.done();
process.exit(fin.fail ? 1 : 0);
