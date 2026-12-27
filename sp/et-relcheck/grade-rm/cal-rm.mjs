// cal-rm.mjs: calibration of the rematch tooling on cases whose answers are known. Calls NO model. Prints names and pass/fail only, never question or answer text.
// Every rule that matters is also BROKEN on purpose (a mutant) and the test that guards it must then FAIL ("watched failing").
//   node cal-rm.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as M from './librm.mjs';
import { decide, slotOf, commonSet, driftGate, latencyOf, failuresOf, latencyReport, DEFAULT_RULES, GROUPS } from './compose-rm.mjs';
const { GRM, ET, G4DIR, G6, APP_DIR, RUN_APP_FILE, APP_RUNS, NO_ANSWER } = M;

const items = await M.loadItems6();
let pass = 0, fail = 0; const fails = [];
const check = (name, ok) => { if (ok) pass++; else { fail++; fails.push(name); } console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); return ok; };
const throwsOk = (f) => { try { f(); return null; } catch (e) { return e.message; } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const pctRef = (arr, p) => { const s = arr.slice().sort((x, y) => x - y); const i = p * (s.length - 1), lo = Math.floor(i), hi = Math.ceil(i); return Math.round(s[lo] + (s[hi] - s[lo]) * (i - lo)); };
const sha12f = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 12);

// ---------------------------------------------------------------- the real REAL map; routed = P6-REAL slot is A/A' (27); plain = routed mains that are not REAL-invalid-with-oracle-EASY
const { rr, counts: realCounts } = M.realChecked(items.ids);
const NA = ['EF02', 'EF07'];
const baseCtx0 = { ids: items.ids, group: items.group, oracle: items.route, real: rr.real, aprimeNa: NA };
const routed = items.ids.filter((id) => slotOf('P6-REAL', id, 'r1', baseCtx0).kind === 'aa');
const RF = routed.filter((id) => items.group[id] === 'FOLLOW-UP'), RM = routed.filter((id) => items.group[id] !== 'FOLLOW-UP');
const INV_EASY = RM.filter((id) => rr.real[id].raw === 'invalid' && items.route[id] === 'EASY');
const plain = RM.filter((id) => !INV_EASY.includes(id));
const FU_A = items.followups.map((f) => f.id).filter((id) => !NA.includes(id));
const EASY_REAL = items.mains.filter((m) => m.route === 'EASY' && rr.real[m.id].raw === 'easy-answer').map((m) => m.id);

// ---------------------------------------------------------------- synthetic ctx
const ACC = (g = 2) => ({ correctness: g, on_topic: 2, delivery: 2 });
const mk = (v) => ({ g1: v, g2: v });
function ctxFor(edits = {}, { real = null } = {}) {
    const grades = {}, live = {};
    for (const s of ['ans-r1', 'ans-r2', 'bare-r1', 'bare-r2']) { grades[s] = {}; for (const id of items.ids) grades[s][id] = mk(ACC(2)); }
    grades.A = {}; grades.Aprime = {};
    for (const id of items.ids) { if (items.group[id] !== 'FOLLOW-UP') grades.A[id] = mk(ACC(2)); else if (FU_A.includes(id)) grades.Aprime[id] = mk(ACC(2)); }
    for (const [src, list] of Object.entries(edits)) for (const [ids, v] of list) for (const id of ids) grades[src][id] = typeof v === 'number' ? mk(ACC(v)) : v;
    const idx = Object.fromEntries(items.ids.map((id, i) => [id, i]));
    for (const s of ['ans-r1', 'ans-r2', 'bare-r1', 'bare-r2']) { live[s] = {}; for (const id of items.ids) live[s][id] = { id, outcome: 'answered', rawOutcome: 'answered', text: 'x', startMs: 1000 + idx[id] * 10 + (s.startsWith('app') ? 300 : 0), endMs: 4000 + idx[id] * 100 + (s.startsWith('app') ? 700 : 0) }; }
    const realMap = JSON.parse(JSON.stringify(rr.real)); if (real) real(realMap);
    return { ids: items.ids, group: items.group, oracle: items.route, real: realMap, grades, live, aprimeNa: NA };
}
// an independent recount of P3app and P6-REAL (explicit loops, no shared code with compose-rm)
function indep(ctx, rep) {
    const cls = (g) => (['g1', 'g2'].every((k) => g[k].correctness === 2 && g[k].on_topic === 2) ? 'c' : ['g1', 'g2'].some((k) => g[k].correctness === 0) ? 'x' : 'w');
    const out = { p3: { all: { c: 0, w: 0, x: 0 }, fu: { c: 0, w: 0, x: 0 } }, p6: { all: { c: 0, w: 0, x: 0 }, fu: { c: 0, w: 0, x: 0 } } };
    for (const id of ctx.ids) {
        if (id === 'EF02' || id === 'EF07') continue;
        const fu = ctx.group[id] === 'FOLLOW-UP', raw = ctx.real[id].raw ?? { EASY: 'easy-answer', HARD: 'hard', INVALID: 'invalid' }[ctx.real[id].route];
        const c3 = cls(ctx.grades[`ans-${rep}`][id]); out.p3.all[c3]++; if (fu) out.p3.fu[c3]++;
        const src = raw === 'easy-answer' ? `ans-${rep}` : fu ? 'Aprime' : 'A', c6 = cls(ctx.grades[src][id]); out.p6.all[c6]++; if (fu) out.p6.fu[c6]++;
    }
    return out;
}
const R = (over) => ({ ...DEFAULT_RULES, ...over });
const tests = []; const T = (name, fn, mut = []) => tests.push({ name, fn, mut });
const V = (ctx, rules) => decide(ctx, rules);
const flags = (d, rep) => [d.reps[rep].a, d.reps[rep].b, d.reps[rep].c];

// ---- the registered numbers, set-up
T('real REAL map: 18 easy-answer / 16 hard / 13 invalid; routed = 27 (14 mains + 13 follow-ups); EF02, EF07 are n/a under REAL and ORACLE; the common set is 45 with 14 follow-ups', () => {
    const d = V(ctxFor(), DEFAULT_RULES);
    return same(realCounts.invalidReasonsByLine, { late: 10, 'no-router-turn': 3 }) && routed.length === 27 && RM.length === 14 && RF.length === 13 && INV_EASY.length === 3 && plain.length >= 11 && same(d.common.r1.excluded, NA) && d.common.r1.ids.length === 45
        && d.rows.P3app.r1.ALL.n === 45 && d.rows.P3app.r1['FOLLOW-UP'].n === 14 && d.rows['P6-REAL'].r1.ALL.n === 45 && d.rows['P6-REAL'].r1['FOLLOW-UP'].n === 14 && d.rows.P3.r2.ALL.n === 45 && d.full.P3app.r1.ALL.n === 47 && d.full.P3app.r1['FOLLOW-UP'].n === 16;
});
T('same-item denominators: every row, every rep, every group has the same n (EASY 20, HARD 11, FOLLOW-UP 14, ALL 45)', () => {
    const d = V(ctxFor(), DEFAULT_RULES);
    return ['P3app', 'P6-REAL', 'P6-ORACLE', 'P6-REAL-cont', 'P6-ORACLE-cont', 'P3'].every((row) => ['r1', 'r2'].every((rep) => same(GROUPS.map((G) => d.rows[row][rep][G].n), [20, 11, 14, 45])));
});
// ---- the rule: one scenario per clause, per boundary, per rep
T('Z0 baseline (everything correct): all clauses pass on both reps; CANDIDATE; tie on (b) 0 <= 0 passes', (rules) => { const d = V(ctxFor(), rules); return same([flags(d, 'r1'), flags(d, 'r2'), d.verdict], [[true, true, true], [true, true, true], 'CANDIDATE']); }, ['ties']);
T('S1 (a) boundary: P3app weak on 2 routed items -> 43 >= 45 - 2 passes; CANDIDATE', (rules) => { const d = V(ctxFor({ 'ans-r1': [[plain.slice(0, 2), 1]] }), rules); return d.rows.P3app.r1.ALL.correct === 43 && same(flags(d, 'r1'), [true, true, true]) && d.verdict === 'CANDIDATE'; }, ['marginA-1']);
T('S2 (a) fails alone: P3app weak on 3 routed items in r1 -> 42 < 43; (b)(c) pass; r2 passes; verdict NOT', (rules) => { const d = V(ctxFor({ 'ans-r1': [[plain.slice(0, 3), 1]] }), rules); return same([flags(d, 'r1'), flags(d, 'r2'), d.verdict], [[false, true, true], [true, true, true], 'NOT']); }, ['clauseA', 'marginA+1', 'bothReps', 'excludeNA']);
T('S3 (b) fails alone: P3app wrong on 1 routed item in r2 (P6-REAL has 0 wrong) -> 1 > 0; (a)(c) pass; verdict NOT', (rules) => { const d = V(ctxFor({ 'ans-r2': [[plain.slice(0, 1), 0]] }), rules); return same([flags(d, 'r1'), flags(d, 'r2'), d.verdict], [[true, true, true], [true, false, true], 'NOT']); }, ['clauseB']);
T('S4 (b) tie passes: A wrong on one routed item and P3app wrong on a different one in r1 -> 1 <= 1; CANDIDATE', (rules) => { const d = V(ctxFor({ A: [[plain.slice(5, 6), 0]], 'ans-r1': [[plain.slice(0, 1), 0]] }), rules); return d.rows.P3app.r1.ALL.wrong === 1 && d.rows['P6-REAL'].r1.ALL.wrong === 1 && same(flags(d, 'r1'), [true, true, true]) && d.verdict === 'CANDIDATE'; }, ['ties']);
T('S5 (c) boundary: P3app weak on 2 routed follow-ups in r1 -> FOLLOW-UP 12 >= 14 - 2 passes; CANDIDATE', (rules) => { const d = V(ctxFor({ 'ans-r1': [[RF.slice(0, 2), 1]] }), rules); return d.rows.P3app.r1['FOLLOW-UP'].correct === 12 && same(flags(d, 'r1'), [true, true, true]) && d.verdict === 'CANDIDATE'; }, ['marginC-1']);
T('S6 (c) fails alone: P3app weak on 3 routed follow-ups in r1 while A is weak on one routed main (so (a) holds: 42 >= 44 - 2) -> FOLLOW-UP 11 < 12; verdict NOT', (rules) => {
    const d = V(ctxFor({ 'ans-r1': [[RF.slice(0, 3), 1]], A: [[plain.slice(0, 1), 1]] }), rules);
    return d.rows.P3app.r1['FOLLOW-UP'].correct === 11 && d.rows['P6-REAL'].r1.ALL.correct === 44 && same([flags(d, 'r1'), flags(d, 'r2'), d.verdict], [[true, true, false], [true, true, true], 'NOT']);
}, ['clauseC', 'marginC+1']);
T('S7 each rep alone: (a) failing on r2 only -> NOT, and failing on r1 only (S2) -> NOT; both reps must pass', (rules) => { const d = V(ctxFor({ 'ans-r2': [[plain.slice(0, 3), 1]] }), rules); return same([flags(d, 'r1'), flags(d, 'r2'), d.verdict], [[true, true, true], [false, true, true], 'NOT']); }, ['bothReps']);
T('S8 pooled never decides: r1 fails (a) (P3app 39 vs P6 42 - 2), r2 is better than P6 (45 vs 42); pooled passes (84 >= 84 - 2) but the verdict is NOT', (rules) => {
    const d = V(ctxFor({ 'ans-r1': [[plain.slice(0, 6), 1]], A: [[plain.slice(6, 9), 0]] }), rules);
    return d.rows.P3app.r1.ALL.correct === 39 && d.rows['P6-REAL'].r1.ALL.correct === 42 && d.rows.P3app.pooled.ALL.correct === 84 && d.rows['P6-REAL'].pooled.ALL.correct === 84 && d.pooled.ok === true && same([flags(d, 'r1'), flags(d, 'r2')], [[false, true, true], [true, true, true]]) && d.verdict === 'NOT';
}, ['decideOnPooled']);
T('S9 REAL-invalid -> A/A\': A wrong on the REAL-invalid RE09 (oracle EASY); P3app weak on 3 routed items; P6-REAL uses A for RE09 -> 42 >= 44 - 2 passes, CANDIDATE; all 13 invalid ids sit in A/A\' slots; P6-ORACLE uses app for RE09 (45/0)', (rules) => {
    const ctx = ctxFor({ A: [[INV_EASY.slice(0, 1), 0]], 'ans-r1': [[plain.slice(0, 3), 1]], 'ans-r2': [[plain.slice(0, 3), 1]] }), d = V(ctx, rules);
    const invIds = items.ids.filter((id) => rr.real[id].raw === 'invalid');
    const slotsOk = invIds.every((id) => { const s = slotOf('P6-REAL', id, 'r1', ctx, rules); return s.kind === 'aa' && s.src === (items.group[id] === 'FOLLOW-UP' ? 'Aprime' : 'A'); });
    return invIds.length === 13 && slotsOk && d.rows['P6-REAL'].r1.ALL.correct === 44 && d.rows['P6-REAL'].r1.ALL.wrong === 1 && d.rows['P6-ORACLE'].r1.ALL.correct === 45 && d.rows['P6-ORACLE'].r1.ALL.wrong === 0 && d.verdict === 'CANDIDATE';
}, ['invalidToAA']);
T('S10 n/a items leave BOTH sides: with the same grades as S2 the verdict must be NOT; P3app on the full 47 is reported beside (n 47) but is not what the rule uses', (rules) => { const d = V(ctxFor({ 'ans-r1': [[plain.slice(0, 3), 1]] }), rules); return d.verdict === 'NOT' && d.rows.P3app.r1.ALL.n === 45 && d.full.P3app.r1.ALL.n === 47 && d.full.P3app.r1.ALL.correct === 44; }, ['excludeNA']);
T('S11 grader disagreement = weak, on_topic 1 = weak (not acceptable), correctness 0 by ONE grader = wrong: P3app r1 -> c 42, w 2, x 1', (rules) => {
    const ctx = ctxFor({ 'ans-r1': [[[plain[0]], { g1: ACC(2), g2: ACC(1) }], [[plain[1]], { g1: ACC(2), g2: ACC(0) }], [[plain[2]], mk({ correctness: 2, on_topic: 1, delivery: 2 })]] }), c = V(ctx, rules).rows.P3app.r1.ALL;
    return same([c.n, c.correct, c.weak, c.wrong, c.g1acc, c.g2acc, c.g1wrong, c.g2wrong], [45, 42, 2, 1, 44, 42, 0, 1]);
});
T('continuity and reference rows never decide: bare-r1 / bare-r2 wrong everywhere, verdict unchanged (CANDIDATE); P3 and the -cont rows follow the bare grades; the P6-REAL-cont EASY slot is bare-rK', (rules) => {
    const bad = items.ids.filter(() => true), d = V(ctxFor({ 'bare-r1': [[bad, 0]], 'bare-r2': [[bad, 0]] }), rules), ids45 = items.ids.filter((id) => !NA.includes(id));
    const nEasyReal = ids45.filter((id) => rr.real[id].raw === 'easy-answer').length;
    return d.verdict === 'CANDIDATE' && d.rows.P3.r1.ALL.wrong === 45 && d.rows.P3.r1.ALL.correct === 0 && d.rows['P6-REAL-cont'].r1.ALL.wrong === nEasyReal && d.rows['P6-REAL'].r1.ALL.wrong === 0 && d.rows['P6-ORACLE-cont'].r1.ALL.wrong === ids45.filter((id) => items.route[id] === 'EASY').length;
});
T('P6-REAL vs P6-ORACLE: REAL easy-answer for a follow-up (EF01) uses ans-rK, ORACLE (I: HARD) uses A\'; mains differ nowhere (REAL = ORACLE on the 31 mains except invalid)', (rules) => {
    const ctx = ctxFor();
    return slotOf('P6-REAL', 'EF01', 'r1', ctx, rules).src === 'ans-r1' && slotOf('P6-ORACLE', 'EF01', 'r1', ctx, rules).src === 'Aprime' && slotOf('P6-REAL-cont', 'EF01', 'r2', ctx, rules).src === 'bare-r2'
        && slotOf('P6-REAL', 'EF02', 'r1', ctx, rules).kind === 'na' && slotOf('P6-ORACLE', 'EF07', 'r2', ctx, rules).kind === 'na' && slotOf('P3app', 'EF02', 'r1', ctx, rules).src === 'ans-r1';
});
T('the common set refuses (STOP) if REAL and ORACLE disagree on which items are n/a (the registration\'s single set would not exist)', (rules) => /differ between P6-REAL/.test(throwsOk(() => commonSet(ctxFor({}, { real: (m) => { m.EF02.route = 'EASY'; } }), 'r1', rules)) ?? ''));
T('independent recount (explicit loops) equals decide() on 7 scenarios: P3app and P6-REAL, ALL and FOLLOW-UP, c/w/x', (rules) => {
    const sc = [{}, { 'ans-r1': [[plain.slice(0, 3), 1]] }, { 'ans-r2': [[plain.slice(0, 1), 0]] }, { A: [[plain.slice(5, 6), 0]], 'ans-r1': [[plain.slice(0, 1), 0]] }, { 'ans-r1': [[RF.slice(0, 3), 1]], A: [[plain.slice(0, 1), 1]] }, { Aprime: [[RF.slice(0, 4), 0]], 'ans-r2': [[RF.slice(1, 2), 0]] }, { 'ans-r1': [[EASY_REAL.slice(0, 3), 0]], 'ans-r2': [[EASY_REAL.slice(2, 5), 1]] }];
    return sc.every((ed) => { const ctx = ctxFor(ed), d = V(ctx, rules); return ['r1', 'r2'].every((rep) => { const x = indep(ctx, rep), p = d.rows.P3app[rep], q = d.rows['P6-REAL'][rep]; return same([p.ALL.correct, p.ALL.weak, p.ALL.wrong, p['FOLLOW-UP'].correct, p['FOLLOW-UP'].weak, p['FOLLOW-UP'].wrong, q.ALL.correct, q.ALL.weak, q.ALL.wrong, q['FOLLOW-UP'].correct, q['FOLLOW-UP'].weak, q['FOLLOW-UP'].wrong], [x.p3.all.c, x.p3.all.w, x.p3.all.x, x.p3.fu.c, x.p3.fu.w, x.p3.fu.x, x.p6.all.c, x.p6.all.w, x.p6.all.x, x.p6.fu.c, x.p6.fu.w, x.p6.fu.x]); }); });
});
T('missing data refuses naming the item: a missing app grade, a missing REAL route, a half grade, a missing Live row', () => {
    const c1 = ctxFor(); delete c1.grades['ans-r2'].RH12; const m1 = throwsOk(() => V(c1, DEFAULT_RULES));
    const c2 = ctxFor(); delete c2.real.RE09; const m2 = throwsOk(() => V(c2, DEFAULT_RULES));
    const c3 = ctxFor(); c3.grades.A.RH04.g2 = undefined; const m3 = throwsOk(() => V(c3, DEFAULT_RULES));
    const c4 = ctxFor(); delete c4.live['ans-r1'].RE07; const m4 = throwsOk(() => latencyOf(c4.live['ans-r1'], c4.ids));
    const c5 = ctxFor(); delete c5.grades.Aprime.RH11; const m5 = throwsOk(() => V(c5, DEFAULT_RULES));
    return /RH12/.test(m1 ?? '') && /RE09/.test(m2 ?? '') && /RH04/.test(m3 ?? '') && /RE07/.test(m4 ?? '') && /RH11/.test(m5 ?? '');
});
// ---- the drift gate
const mkAnchors = (k) => {
    const mains = items.mains.map((m) => m.id), ap = FU_A, oldA = {}, oldAp = {}, newA = {}, newAp = {};
    for (const id of mains) { oldA[id] = mk(ACC(2)); newA[id] = mk(ACC(2)); }
    for (const id of ap) { oldAp[id] = mk(ACC(2)); newAp[id] = mk(ACC(2)); }
    const flip = [...mains.slice(0, Math.min(k, 3)).map((id) => ['A', id]), ...ap.slice(0, Math.max(0, k - 3)).map((id) => ['P', id])];
    for (const [w, id] of flip) (w === 'A' ? newA : newAp)[id] = mk(ACC(0));
    return { oldA6: oldA, oldAp6: oldAp, newA, newAp, mainIds: mains, apIds: ap };
};
T('drift gate over 45 anchors (31 A + 14 A\'): 0 and 4 joint-class changes = OK; 5 = INCONCLUSIVE in round 1 and STOP in round 2', (rules) => {
    const g = (k, round) => driftGate({ ...mkAnchors(k), round, rules });
    return g(0, 1).n === 45 && g(0, 1).status === 'OK' && g(4, 1).changes === 4 && g(4, 1).status === 'OK' && g(5, 1).status === 'INCONCLUSIVE' && g(5, 2).status === 'STOP' && g(4, 2).status === 'OK';
}, ['driftMax-1', 'driftMax+1']);
T('drift gate counts JOINT-CLASS changes only: a delivery-only change and a one-grader change that leaves the class unchanged are not counted; acceptable->weak and weak->wrong are', (rules) => {
    const a = mkAnchors(0); a.newA[a.mainIds[0]] = { g1: { correctness: 2, on_topic: 2, delivery: 0 }, g2: ACC(2) };                  // delivery only
    a.oldA6[a.mainIds[1]] = { g1: ACC(1), g2: ACC(0) }; a.newA[a.mainIds[1]] = { g1: ACC(0), g2: ACC(1) };                            // wrong -> wrong (either grader 0), class unchanged
    a.newA[a.mainIds[2]] = { g1: ACC(2), g2: ACC(1) };                                                                                // acceptable -> weak: counted
    a.oldAp6[a.apIds[0]] = mk(ACC(1)); a.newAp[a.apIds[0]] = mk(ACC(0));                                                              // weak -> wrong: counted
    return driftGate({ ...a, round: 1, rules }).changes === 2;
});
// ---- latency
const indepP = (rows, f) => ({ p50: pctRef(rows.map(f), 0.5), p90: pctRef(rows.map(f), 0.9) });
T('latency: p50/p90 over `answer` outcomes only (independent percentile); error / nonanswer / silent counted and listed by id, not in p50/p90; subsets REAL-invalid 13 / REAL-hard 16 / REAL-easy-answer 18', () => {
    const ctx = ctxFor();
    ctx.live['ans-r1'].RE01 = { ...ctx.live['ans-r1'].RE01, outcome: 'apology', rawOutcome: 'error', startMs: 1, endMs: 2 };
    ctx.live['ans-r1'].RH03 = { ...ctx.live['ans-r1'].RH03, outcome: 'nonanswer', rawOutcome: 'nonanswer', startMs: 5, endMs: 6 };
    ctx.live['ans-r1'].RE02 = { ...ctx.live['ans-r1'].RE02, outcome: 'nonanswer', rawOutcome: 'silent', startMs: null, endMs: null };
    const lat = latencyReport(ctx), x = lat['P3app r1'], ok = ctx.ids.filter((id) => !['RE01', 'RH03', 'RE02'].includes(id)).map((id) => ctx.live['ans-r1'][id]);
    const inv = ctx.ids.filter((id) => ctx.real[id].raw === 'invalid');
    const okInv = inv.filter((id) => !['RE01', 'RH03', 'RE02'].includes(id)).map((id) => ctx.live['ans-r1'][id]);
    return x.sets.all.n === 44 && x.sets.all.of === 47 && same(x.sets.all.start, [indepP(ok, (r) => r.startMs).p50, indepP(ok, (r) => r.startMs).p90]) && same(x.sets.all.end, [indepP(ok, (r) => r.endMs).p50, indepP(ok, (r) => r.endMs).p90])
        && x.sets['REAL-invalid'].ids === 13 && x.sets['REAL-hard'].ids === 16 && x.sets['REAL-easy-answer'].ids === 18 && same(x.sets['REAL-invalid'].start, [indepP(okInv, (r) => r.startMs).p50, indepP(okInv, (r) => r.startMs).p90])
        && same(x.failures, { error: ['RE01'], nonanswer: ['RH03'], silent: ['RE02'] }) && lat['P3 r1'].sets.all.n === 47 && same(failuresOf(ctx.live['ans-r2']), { error: [], nonanswer: [], silent: [] });
});
// ---- F5 / F6 text mapping
const PROMPT = 'Otherwise say the single word hard. Put offers after __MORE__ blocks. Say nothing if it is not a question.';
const MK = M.markerStrings(PROMPT);
T('marker strings: __X__ blocks from the prompt, the route vocabulary (easy-answer, hard, invalid) and any "single word X" of the prompt', () => same(MK.dunder, ['__MORE__']) && ['easy-answer', 'hard', 'invalid'].every((w) => MK.words.includes(w)) && M.markerStrings('say the single word skip.').words.includes('skip'));
T('markerKind: "Hard." and "hard hard" and "__MORE__" are marker-only; "It is hard to say" is not a marker; "Hard. A Docker image is ..." and "__MORE__ x" carry a marker', () => M.markerKind('Hard.', MK) === 'only' && M.markerKind('hard hard', MK) === 'only' && M.markerKind('__MORE__', MK) === 'only' && M.markerKind('It is hard to say, but a pod is the unit.', MK) === null
    && M.markerKind('Hard. A Docker image is a layered template.', MK) === 'present' && M.markerKind('A pod is the unit. __MORE__ more on pods', MK) === 'present' && M.markerKind('The hard-coded value is bad.', MK) === null && M.markerKind('', MK) === 'only');
T('gradedText: error / nonanswer / silent / marker-only -> "(no answer)" with the reason; a real answer is kept as written (with its marker flag)', () => {
    const row = (o) => ({ outcome: 'answered', rawOutcome: 'answered', text: 'A pod is the smallest unit in Kubernetes that you can deploy and manage.', ...o });
    const g = (o) => M.gradedText(row(o), MK);
    return same(g({ outcome: 'apology', rawOutcome: 'error', text: 'sorry error' }), { text: NO_ANSWER, why: 'error' }) && same(g({ outcome: 'nonanswer', rawOutcome: 'nonanswer', text: 'Hard.' }), { text: NO_ANSWER, why: 'nonanswer' })
        && same(g({ outcome: 'nonanswer', rawOutcome: 'silent', text: NO_ANSWER }), { text: NO_ANSWER, why: 'silent' }) && g({ text: 'Hard.' }).why === 'marker-only' && g({ text: 'Hard.' }).text === NO_ANSWER
        && g({}).text.startsWith('A pod') && g({}).why === null && g({ text: 'Hard. Because a pod is the unit and it is scheduled.' }).marker === 'present' && g({ text: 'Hard. Because a pod is the unit and it is scheduled.' }).text.startsWith('Hard.');
});
// ---- run-app.mjs = run.mjs + SYSTEM swap only
const runTxt = fs.readFileSync(M.RUN_HARNESS_FILE, 'utf8'), runAppTxt = fs.readFileSync(RUN_APP_FILE, 'utf8'), hdTxt = fs.existsSync(path.join(APP_DIR, 'harness-diff.txt')) ? fs.readFileSync(path.join(APP_DIR, 'harness-diff.txt'), 'utf8') : null;
T('harness diff rule: the real run-app.mjs differs from run.mjs only in the system-instruction block, and harness-diff.txt shows the same changed lines', () => { const r = M.harnessDiffProblem(runTxt, runAppTxt, hdTxt); return r.problem === null && r.d.removed.length >= 1 && r.d.added.length >= 1; });
T('harness diff rule refuses: identical files; a change outside the SYSTEM block (named by line); a harness-diff.txt that disagrees', () => {
    const lines = runTxt.split('\n'), i = lines.findIndex((l) => /const GAP_MS/.test(l)), changed = [...lines.slice(0, i), lines[i].replace('10000', '12000'), ...lines.slice(i + 1)].join('\n');
    const a = M.harnessDiffProblem(runTxt, runTxt), b = M.harnessDiffProblem(runTxt, changed), c = M.harnessDiffProblem(runTxt, runAppTxt, '68c68\n< const SYSTEM = x;\n---\n> const SYSTEM = y;\n');
    return /identical/.test(a.problem ?? '') && /outside the system-instruction block: .*run-app\.mjs:\d+/.test(b.problem ?? '') && /harness-diff\.txt does not show/.test(c.problem ?? '');
});
T('lineDiff finds an inserted line, a removed line and a replaced line at the right line numbers', () => { const d = M.lineDiff('a\nb\nc\nd', 'a\nB\nc\nd\ne'); return same(d.removed, [{ n: 2, line: 'b' }]) && same(d.added, [{ n: 2, line: 'B' }, { n: 5, line: 'e' }]); });
// ---- sessions
T('sessionsProblem: complete chains pass; an abnormal attempt 1 + a good attempt 2 passes (the one retry); abnormal final / no retry / 3 attempts / missing chain refuse; real bare-r1 passes, real bare-r2 (chain C17 never retried) is flagged', () => {
    const base = { chains: [{ chain: 'C1' }, { chain: 'C2' }], sessions: [{ chain: 'C1', attempt: 1, abnormal: false, complete: true }, { chain: 'C2', attempt: 1, abnormal: false, complete: true }] };
    const withS = (s) => ({ ...base, sessions: s });
    const ok = M.sessionsProblem(base) === null, retry = M.sessionsProblem(withS([{ chain: 'C1', attempt: 1, abnormal: true, complete: false }, { chain: 'C1', attempt: 2, abnormal: false, complete: true }, base.sessions[1]])) === null;
    const noRetry = /not taken/.test(M.sessionsProblem(withS([{ chain: 'C1', attempt: 1, abnormal: true, complete: false }, base.sessions[1]])) ?? '');
    const finalBad = /abnormal/.test(M.sessionsProblem(withS([{ chain: 'C1', attempt: 1, abnormal: true, complete: false }, { chain: 'C1', attempt: 2, abnormal: true, complete: false }, base.sessions[1]])) ?? '');
    const three = /one retry only/.test(M.sessionsProblem(withS([{ chain: 'C1', attempt: 1, abnormal: true }, { chain: 'C1', attempt: 2, abnormal: true }, { chain: 'C1', attempt: 3, abnormal: false, complete: true }, base.sessions[1]])) ?? '');
    const missing = /no session/.test(M.sessionsProblem(withS([base.sessions[0]])) ?? '');
    const r1 = M.sessionsProblem(JSON.parse(fs.readFileSync(`${ET}/runs/bare-r1.json`, 'utf8'))), r2 = M.sessionsProblem(JSON.parse(fs.readFileSync(`${ET}/runs/bare-r2.json`, 'utf8')));
    return ok && retry && noRetry && finalBad && three && missing && r1 === null && /C17/.test(r2 ?? '');
});
// ---- Live rows: the copy equals lib6p.liveRowsAll
T('liveRowsRm equals lib6p.liveRowsAll on bare-r1, bare-r2, low-r1, medium-r1, low-r2, medium-r2 (rows and meta identical); the `app` family reads a bare file under the app name; an unknown family / a missing app file is refused', () => {
    for (const n of ['bare-r1', 'bare-r2', 'low-r1', 'medium-r1', 'low-r2', 'medium-r2']) { const a = M.liveRowsAll(n, items, { skipFresh: true }), b = M.liveRowsRm(n, items, { skipFresh: true }); const { raw, ...bm } = b.meta; if (!same(a.rows, b.rows) || !same(a.meta, (({ file, t0Iso, ...r }) => r)(bm))) return false; }
    const s = M.liveRowsRm('ans-r1', items, { skipFresh: true, fileBase: 'bare-r1' });
    return same(s.rows, M.liveRowsAll('bare-r1', items, { skipFresh: true }).rows) && s.meta.run === 'ans-r1' && /unknown Live run/.test(throwsOk(() => M.liveRowsRm('high-r1', items, { skipFresh: true })) ?? '') && /not found/.test(throwsOk(() => M.liveRowsRm('ans-r1', items, { skipFresh: true, runsDir: 'C:/nonexistent-calrm' })) ?? '');
});

// ---------------------------------------------------------------- run: defaults first, then each mutant must break its guard
const MUT = { 'clauseA': { clauseA: false }, 'clauseB': { clauseB: false }, 'clauseC': { clauseC: false }, 'marginA-1': { marginA: 1 }, 'marginA+1': { marginA: 3 }, 'marginC-1': { marginC: 1 }, 'marginC+1': { marginC: 3 }, 'ties': { ties: 'fail' },
    'bothReps': { bothReps: false }, 'decideOnPooled': { decideOnPooled: true }, 'invalidToAA': { invalidToAA: false }, 'excludeNA': { excludeNA: false }, 'driftMax-1': { driftMax: 3 }, 'driftMax+1': { driftMax: 5 } };
console.log('== defaults (registration rev 3a) ==');
for (const t of tests) { let ok; try { ok = t.fn(DEFAULT_RULES) === true; } catch (e2) { console.log(`   threw: ${e2.message.slice(0, 140)}`); ok = false; } check(t.name, ok); }
console.log('\n== mutants: break one rule, the guarding test must FAIL ==');
for (const [mname, over] of Object.entries(MUT)) {
    const guards = tests.filter((t) => t.mut.includes(mname));
    check(`MUTANT ${mname} has at least one guarding test`, guards.length > 0);
    for (const t of guards) { let ok; try { ok = t.fn(R(over)) === true; } catch { ok = false; } check(`MUTANT ${mname} breaks: ${t.name.slice(0, 90)}`, ok === false); }
}

// ---------------------------------------------------------------- the app prompt: source, pins
console.log('\n== app prompt source and pins ==');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'calrm-'));
const node = process.execPath;
const OLD = new Date('2026-10-12T00:00:00Z');
const copyDir = (a, b) => { fs.mkdirSync(b, { recursive: true }); for (const f of fs.readdirSync(a)) fs.copyFileSync(path.join(a, f), path.join(b, f)); };
{
    const roster = Object.fromEntries(items.all.map((i) => [i.id, i.text]));
    const ps = M.promptSource({ questions: roster, ids: items.ids });
    check('promptSource (real answerprompt\\ vs the r2 flight prompts.json): sha.txt/chars/bytes match, equals prompts.json[RE01].system, ANSWER prompt source named with a MAIN commit; router instruction recorded and NOT equal', ps.kind.startsWith('ANSWER prompt') && ps.systemSha256 === M.ANS_SHA256 && ps.systemSha12 === '4d93c8d6bb96' && ps.systemChars === 17195 && ps.equalsRouterInstruction === false && /^[0-9a-f]{40}$/.test(ps.mainHead) && /^[0-9a-f]{40}$/.test(ps.answerPromptLastCommit) && ps.answerPromptSource.file === 'electron/llm/prompts.ts' && ps.hasKnowledgeBlock === true && Array.isArray(ps.wordNumbers));
    const V = ps.variants;
    check('G1 on the real captures: 43 captured, long 4d93c8d6bb96 x22 chosen, short d2afcc1f0512 x21 = long minus lines 145-155 (cue block), 21 short ids as registered, no capture = EF02 EF07 RH15 RH20', V.captured === 43 && V.longIds.length === 22 && V.shortIds.length === 21 && same(V.noCaptureIds.slice().sort(), ['EF02', 'EF07', 'RH15', 'RH20']) && same(V.shortIds, 'RH01 RE02 RE04 EF03 RE05 RE06 RE07 EF04 RE09 RE10 RE11 EF05 RH13 RE14 RH02 RE16 EF06 RH18 RE18 RE19 RE20'.split(' ')));
    check('G2 on the real data: (i) one sha across the 22 long ids = answer-system.txt; (ii) 0 of 47 roster questions in the prompt (full, 40-char prefix, raw and squashed); positive control hit', V.g2.ii.questions === 47 && V.g2.ii.hitsFull === 0 && V.g2.ii.hitsPrefix40 === 0 && V.g2.ii.hitsFullSquashed === 0 && V.g2.ii.hitsPrefix40Squashed === 0 && /22/.test(V.g2.i));
    const bad1 = path.join(TMP, 'ap1'); copyDir(APP_DIR, bad1); fs.writeFileSync(path.join(bad1, 'answer-system.txt'), fs.readFileSync(path.join(bad1, 'answer-system.txt'), 'utf8').replace('interview', 'intervieW'));
    const bad2 = path.join(TMP, 'ap2'); copyDir(APP_DIR, bad2); fs.writeFileSync(path.join(bad2, 'sha.txt'), 'garbage');
    const bad3 = path.join(TMP, 'ap3'); copyDir(APP_DIR, bad3); { const s = fs.readFileSync(path.join(bad3, 'answer-system.txt'), 'utf8') + ' x'; fs.writeFileSync(path.join(bad3, 'answer-system.txt'), s); fs.writeFileSync(path.join(bad3, 'sha.txt'), `answer-system.txt = tampered\nsha256 ${createHash('sha256').update(s).digest('hex')}\nchars ${s.length}\nbytes ${Buffer.byteLength(s)}\n`); }
    const bad4 = path.join(TMP, 'ap4'); copyDir(APP_DIR, bad4); { const s = fs.readFileSync(path.join(bad4, 'answer-system.txt'), 'utf8'); fs.writeFileSync(path.join(bad4, 'answer-system.txt'), s.replace('interview', 'intervieW')); fs.writeFileSync(path.join(bad4, 'sha.txt'), `x\nsha256 ${M.ANS_SHA256}\nchars ${s.length}\nbytes ${Buffer.byteLength(s)}\n`); }
    check('promptSource refuses: answer-system.txt edited (sha mismatch), sha.txt not in the rev 3 format, an edited prompt whose sha.txt was also "fixed" (not the registered sha), an edited prompt under the REGISTERED sha text (sha mismatch)', /does not match the sha/.test(throwsOk(() => M.promptSource({ appDir: bad1, questions: roster, ids: items.ids })) ?? '') && /not recognised/.test(throwsOk(() => M.promptSource({ appDir: bad2, questions: roster, ids: items.ids })) ?? '') && /is not the registered/.test(throwsOk(() => M.promptSource({ appDir: bad3, questions: roster, ids: items.ids })) ?? '') && /does not match the sha/.test(throwsOk(() => M.promptSource({ appDir: bad4, questions: roster, ids: items.ids })) ?? ''));
    // G1 / G2 on synthetic captures (built from the real two strings)
    const P0 = JSON.parse(fs.readFileSync(M.R2_PROMPTS_FILE, 'utf8')), longT = P0.RE01.system, shortT = P0[V.shortIds[0]].system, sysT = fs.readFileSync(path.join(APP_DIR, 'answer-system.txt'), 'utf8');
    const withP = (edit) => { const P = JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(P0).map(([k, v]) => [k, { system: v.system }])))); edit(P); return P; };
    const vp = (P, q = roster) => throwsOk(() => M.variantsProblem(P, items.ids, q, sysT));
    check('variantsProblem: the real captures pass (two variants allowed)', vp(withP(() => {})) === null);
    check('variantsProblem refuses a THIRD variant (one long id edited)', /3 system variants/.test(vp(withP((P) => { P[V.longIds[1]].system = longT + ' '; })) ?? ''));
    check('variantsProblem refuses when the long variant is not 22 ids (a long id replaced by the short string -> sizes 21/22)', /variant sizes/.test(vp(withP((P) => { P[V.longIds[1]].system = shortT; })) ?? ''));
    check('variantsProblem refuses a short variant that is not long minus lines 145-155', /not long minus|char counts|variants\' sha12/.test(vp(withP((P) => { for (const id of V.shortIds) P[id].system = shortT.replace('interview', 'intervieW'); })) ?? ''));
    check('variantsProblem refuses G2(ii): a roster question occurring in the prompt (a 60-char slice of the prompt as a "question") is named', /G2\(ii\).*full/.test(vp(withP(() => {}), { ...roster, RE01: sysT.slice(2000, 2060) }) ?? ''));
    check('variantsProblem refuses G2(i): the long string is not answer-system.txt (answer text differs)', /G2\(i\)/.test(throwsOk(() => M.variantsProblem(withP(() => {}), items.ids, roster, sysT + ' ')) ?? ''));
    check('questionHits calibration: a question appended to a copy of the prompt hits (full, prefix40, squashed); the plain prompt does not', (() => { const q = { X: roster.RE01 }; const h = M.questionHits(`${sysT}\n${roster.RE01}`, q), n = M.questionHits(sysT, q); return h.full.length === 1 && h.prefix.length === 1 && h.fullSquashed.length === 1 && h.prefixSquashed.length === 1 && n.full.length + n.prefix.length + n.fullSquashed.length + n.prefixSquashed.length === 0; })());
    check('app-r* and *ROUTERPROMPT* run files are refused (never read)', /VOID/.test(throwsOk(() => M.liveRowsRm('app-r1', items, { skipFresh: true })) ?? '') && /VOID/.test(throwsOk(() => M.liveRowsRm('ans-r1', items, { skipFresh: true, fileBase: 'app-r1.ROUTERPROMPT' })) ?? ''));
    // cue strip (rev 3a note): the port equals the app's extractCues (TS source evaluated), the source is pinned, gradedText strips
    const tsSrc = M.cueStripSourceText().replace(/: RegExpMatchArray\): string/, ')').replace(/\(text: string\): \{ cues: string\[\]; prose: string \}/, '(text)').replace(/const cues: string\[\] = \[\]/, 'const cues = []').replace(/^export /m, '').replace(/^const cuePhrase = \(m\)/m, 'const cuePhrase = (m)');
    const appExtract = new Function(`${tsSrc}\nreturn extractCues;`)();
    const real94 = ['ans-r1', 'ans-r2'].flatMap((n) => Object.values(JSON.parse(fs.readFileSync(`${ET}/runs/${n}.answers.json`, 'utf8')).answers).map((r) => String(r.text)));
    const synth = ['', '  \n', 'plain answer', '__CUES__\n1| a\n2| b\nspoken', '\n\n  __CUES__ 1| x\n2| "y"\nbody\nmore', '__CUES__\n1|\nspoken', '__CUES__\n1| a\n\n2| b\n\nspoken here', '__CUES__\nnot a cue\n1| a', 'text __CUES__\n1| a', '__CUES__\n1| a\n__MORE__\n1| offer\nspoken', '__CUES__\n1| only cues', '__CUES__'];
    check('cue strip: the port equals the app\'s extractCues (the TS source, evaluated) on all 94 real answers and 12 synthetic shapes', [...real94, ...synth].every((t) => same(M.extractCues(t), appExtract(t))) && real94.filter((t) => M.extractCues(t).prose !== t).length > 0);
    check('cue strip: source pinned (sha12 of the extracted TS text = the one ported) and recorded with file and commits', M.cueStripRecord().sourceSha12 === M.CUE_STRIP_SRC_SHA12 && /^[0-9a-f]{40}$/.test(M.cueStripRecord().lastCommit) && M.cueStripRecord().file === 'electron/llm/verbalStreamFilter.ts');
    { const t2 = path.join(TMP, 'mainmod'); fs.mkdirSync(path.join(t2, 'electron/llm'), { recursive: true }); fs.writeFileSync(path.join(t2, 'electron/llm/verbalStreamFilter.ts'), fs.readFileSync(path.join(M.MAIN, 'electron/llm/verbalStreamFilter.ts'), 'utf8').replace("const CUE_LINE = /^(\\d+)", "const CUE_LINE = /^(\\d*)")); check('cue strip: a changed extractCues/CUE_LINE source in MAIN changes the source sha12 (would be refused)', createHash('sha256').update(Buffer.from(M.cueStripSourceText(t2), 'utf8')).digest('hex').slice(0, 12) !== M.CUE_STRIP_SRC_SHA12); }
    const MK = M.markerStrings(sysT);
    const cuedRow = { outcome: 'answered', text: '__CUES__\n1| alpha\n2| beta\nThe spoken answer.' };
    const strips = (fn) => { const g = fn(cuedRow, MK); return g.text === 'The spoken answer.' && g.cued === true && g.why === null; };
    const naive = (row, Mk) => ({ text: row.text, why: null, cued: false });                    // MUTANT: no strip
    check('gradedText strips the cue block (spoken answer only, cued flagged); watched failing: without the strip the same predicate is false', strips(M.gradedText) === true && strips(naive) === false);
    check('gradedText: a cue-only answer = (no answer) marker-only; a "hard"-only turn = (no answer) with route true; an answer with __MORE__ after the spoken text is kept and flagged present; plain text unchanged', (() => { const a = M.gradedText({ outcome: 'answered', text: '__CUES__\n1| a\n' }, MK), b = M.gradedText({ outcome: 'answered', text: 'Hard.' }, MK), c = M.gradedText({ outcome: 'answered', text: 'Spoken.\n__MORE__\n1| offer' }, MK), d = M.gradedText({ outcome: 'answered', text: 'Just text.' }, MK); return a.text === M.NO_ANSWER && a.why === 'marker-only' && a.cued === true && b.text === M.NO_ANSWER && b.route === true && c.marker === 'present' && c.text.startsWith('Spoken.') && d.text === 'Just text.' && d.cued === false; })());
    // pins
    const pd = path.join(TMP, 'pins'); copyDir(APP_DIR, path.join(pd, 'ap')); fs.mkdirSync(path.join(pd, 'runs'), { recursive: true }); fs.copyFileSync(RUN_APP_FILE, path.join(pd, 'run-app.mjs')); fs.writeFileSync(path.join(pd, 'runs', 'ans-r1.json'), '{"a":1}'); fs.writeFileSync(path.join(pd, 'runs', 'ans-r1.answers.json'), '{"b":2}');
    const mkRec = () => ({ appPins: M.appPinsNow({ appDir: path.join(pd, 'ap'), runAppFile: path.join(pd, 'run-app.mjs'), runsDir: path.join(pd, 'runs'), runFileNames: ['ans-r1.json', 'ans-r1.answers.json'] }) });
    const rec = mkRec(), withFile = (f, fn, undo) => { fn(); const p = M.appPinsProblem(rec); undo(); return p; };
    const sysF = path.join(pd, 'ap', 'answer-system.txt'), sysBak = fs.readFileSync(sysF);
    check('app pins: unchanged = null; a changed answerprompt file, an added one, a removed one, a changed run-app.mjs, a changed app run file are each refused and named', M.appPinsProblem(rec) === null
        && /answerprompt\\answer-system\.txt/.test(withFile(sysF, () => fs.appendFileSync(sysF, 'x'), () => fs.writeFileSync(sysF, sysBak)) ?? '')
        && /answerprompt\\extra\.txt/.test(withFile(0, () => fs.writeFileSync(path.join(pd, 'ap', 'extra.txt'), 'x'), () => fs.unlinkSync(path.join(pd, 'ap', 'extra.txt'))) ?? '')
        && /answerprompt\\sha\.txt/.test((() => { const b = fs.readFileSync(path.join(pd, 'ap', 'sha.txt')); fs.unlinkSync(path.join(pd, 'ap', 'sha.txt')); const p = M.appPinsProblem(rec); fs.writeFileSync(path.join(pd, 'ap', 'sha.txt'), b); return p; })() ?? '')
        && /run-app\.mjs/.test(withFile(0, () => fs.appendFileSync(path.join(pd, 'run-app.mjs'), '\n// x'), () => fs.writeFileSync(path.join(pd, 'run-app.mjs'), fs.readFileSync(RUN_APP_FILE))) ?? '')
        && /runs\\ans-r1\.answers\.json/.test(withFile(0, () => fs.writeFileSync(path.join(pd, 'runs', 'ans-r1.answers.json'), '{"b":3}'), () => fs.writeFileSync(path.join(pd, 'runs', 'ans-r1.answers.json'), '{"b":2}')) ?? '') && M.appPinsProblem(rec) === null);
    check('app pins: a record without pins is refused', /no app pins/.test(M.appPinsProblem({}) ?? ''));
}
{   // REAL checks (F11): the raw counts and the shown=pipeline refusal
    check('REAL (F11): raw Router lines, q_at-in-window lines (48), last-line-per-turn (47), 13 invalid lines all shown=pipeline (reasons late 10 / no-router-turn 3); a non-pipeline invalid line is refused', realCounts.withQatInWindow === 48 && realCounts.turns === 47 && realCounts.invalidLines === 13 && realCounts.routerLinesInLog > 48 && realCounts.timestampInWindow >= 48 && (() => {
        const logText = fs.readFileSync(M.DIAG_LOG, 'utf8'), TLf = JSON.parse(fs.readFileSync(M.TIMELINE, 'utf8')), lines = M.parseRouteLines(logText);
        const inv = lines.find((l) => l.route === 'invalid' && l.qAt !== null && l.qAt >= TLf.startedMs && l.qAt <= TLf.endedMs);
        const dir = path.join(TMP, 'reallog'); fs.mkdirSync(dir, { recursive: true });
        const orig = logText.split('\n').find((l) => l.includes(`turn=${inv.turn} route=invalid`) && l.includes(`q_at=${inv.qAt}`));
        fs.writeFileSync(path.join(dir, 'v.log'), logText.replace(orig, orig.replace('shown=pipeline', 'shown=live')));
        return /not shown=pipeline/.test(throwsOk(() => M.realChecked(items.ids, { logFile: path.join(dir, 'v.log') })) ?? '');
    })());
}

// ---------------------------------------------------------------- build + compose + launcher end to end in a scratch dir (no model; the real grade-rm\blind and keyhold are never written)
console.log('\n== build / compose / launcher end to end (scratch) ==');
const run = (script, args) => { const r = spawnSync(node, [path.join(GRM, script), ...args], { encoding: 'utf8', maxBuffer: 1 << 26 }); return { code: r.status, out: `${r.stdout}${r.stderr}` }; };
const listing = (d) => (fs.existsSync(d) ? fs.readdirSync(d).sort().join(',') : '(absent)');
const realBefore = [listing(path.join(GRM, 'blind')), listing(path.join(GRM, 'keyhold')), listing(path.join(GRM, 'round2'))].join('|');
/** a scratch app world: answerprompt copy, run-app copy, ans-r1/ans-r2 runs = copies of bare-r1/bare-r2 patched (name, systemSha12, sessions) and aged, summary with their entries */
function mkApp(root, { ageSec = 600, patch = null, summary = true, bareStandIn = false } = {}) {
    const appDir = path.join(root, 'answerprompt'), runs = path.join(root, 'runs'), runApp = path.join(root, 'run-app.mjs');
    copyDir(APP_DIR, appDir); fs.mkdirSync(runs, { recursive: true }); fs.copyFileSync(RUN_APP_FILE, runApp);
    for (const f of fs.readdirSync(appDir)) fs.utimesSync(path.join(appDir, f), OLD, OLD); fs.utimesSync(runApp, OLD, OLD);
    const sys = M.sha12(fs.readFileSync(path.join(appDir, 'answer-system.txt')));
    const age = new Date(Date.now() - ageSec * 1000);
    for (const [n, b] of [['ans-r1', 'bare-r1'], ['ans-r2', 'bare-r2']]) {
        const j = JSON.parse(fs.readFileSync(`${ET}/runs/${b}.json`, 'utf8')); j.name = n; j.systemSha12 = sys; for (const s of j.sessions) { s.abnormal = false; s.complete = true; }
        if (patch) patch(n, j);
        fs.writeFileSync(path.join(runs, `${n}.json`), JSON.stringify(j)); fs.copyFileSync(`${ET}/runs/${b}.answers.json`, path.join(runs, `${n}.answers.json`));
        for (const x of [`${n}.json`, `${n}.answers.json`]) fs.utimesSync(path.join(runs, x), age, age);
        if (bareStandIn) for (const x of [`${b}.json`, `${b}.answers.json`]) { fs.copyFileSync(`${ET}/runs/${x}`, path.join(runs, x)); fs.utimesSync(path.join(runs, x), age, age); }
    }
    const sm = JSON.parse(fs.readFileSync(`${ET}/summary.json`, 'utf8')), out = {}; if (summary) { out['ans-r1'] = sm['bare-r1']; out['ans-r2'] = sm['bare-r1']; }
    fs.writeFileSync(path.join(runs, 'summary.json'), JSON.stringify(out));
    return { appDir, runs, runApp, summary: path.join(runs, 'summary.json') };
}
const bArgs = (root, a, extra = []) => ['--out-dir', path.join(root, 'blind'), '--key-dir', path.join(root, 'keyhold'), '--runs-dir', a.runs, '--summary-file', a.summary, '--app-dir', a.appDir, '--run-app-file', a.runApp, ...extra];
const noKey = (root) => !fs.existsSync(path.join(root, 'keyhold'));
{
    const W = path.join(TMP, 'w'); const a = mkApp(W);
    let r;
    // refusals (nothing written)
    const absent = mkApp(path.join(TMP, 'wAbs')); for (const f of fs.readdirSync(absent.runs).filter((x) => x.startsWith('ans-r2'))) fs.unlinkSync(path.join(absent.runs, f));
    r = run('build-blind-rm.mjs', bArgs(path.join(TMP, 'b0'), absent)); check('build refuses when ans-r2 is absent (REFUSED, names the file), nothing written', r.code === 2 && /ans-r2 is absent/.test(r.out) && noKey(path.join(TMP, 'b0')));
    const fresh = mkApp(path.join(TMP, 'wFresh'), { ageSec: 30 }); r = run('build-blind-rm.mjs', bArgs(path.join(TMP, 'b1'), fresh)); check('build refuses an app run written 30 s ago (in production), nothing written', r.code === 2 && /written \d+ s ago/.test(r.out) && noKey(path.join(TMP, 'b1')));
    const trunc = mkApp(path.join(TMP, 'wTr'), { patch: (n, j) => { if (n === 'ans-r2') j.events = j.events.filter((x) => x.item !== 'RH19' && x.item !== 'EF07'); } }); r = run('build-blind-rm.mjs', bArgs(path.join(TMP, 'b2'), trunc)); check('build refuses an app run that did not play all 47 items (names the count), nothing written', r.code === 2 && /did not play/.test(r.out) && noKey(path.join(TMP, 'b2')));
    const nosum = mkApp(path.join(TMP, 'wNs'), { summary: false }); r = run('build-blind-rm.mjs', bArgs(path.join(TMP, 'b3'), nosum)); check('build refuses app runs without a recorded analyze.mjs summary entry', r.code === 2 && /has no ans-r1 entry/.test(r.out) && noKey(path.join(TMP, 'b3')));
    const sysd = mkApp(path.join(TMP, 'wSys'), { patch: (n, j) => { if (n === 'ans-r2') j.systemSha12 = 'deadbeef0000'; } }); r = run('build-blind-rm.mjs', bArgs(path.join(TMP, 'b4'), sysd)); check('build refuses ans-r1 / ans-r2 with different systemSha12, nothing written', r.code === 2 && /system prompt differs/.test(r.out) && noKey(path.join(TMP, 'b4')));
    const sysw = mkApp(path.join(TMP, 'wSysW'), { patch: (n, j) => { j.systemSha12 = 'deadbeef0000'; } }); r = run('build-blind-rm.mjs', bArgs(path.join(TMP, 'b5'), sysw)); check('build refuses runs whose systemSha12 is not the sha12 of answerprompt\\answer-system.txt (both reps equal, so only this check fires)', r.code === 2 && /is not the sha12 of answerprompt/.test(r.out) && noKey(path.join(TMP, 'b5')));
    const nm = mkApp(path.join(TMP, 'wNm'), { patch: (n, j) => { if (n === 'ans-r1') j.name = 'bare-r1'; } }); r = run('build-blind-rm.mjs', bArgs(path.join(TMP, 'b6'), nm)); check('build refuses a run file whose own name is not ans-r1', r.code === 2 && /own name/.test(r.out) && noKey(path.join(TMP, 'b6')));
    const ab = mkApp(path.join(TMP, 'wAb'), { patch: (n, j) => { if (n === 'ans-r2') { const s = j.sessions.find((x) => x.chain === 'C03'); s.abnormal = true; s.complete = false; } } }); r = run('build-blind-rm.mjs', bArgs(path.join(TMP, 'b7'), ab)); check('build refuses an app chain whose final session is abnormal (the one retry not taken), nothing written', r.code === 2 && /C03/.test(r.out) && /abnormal/.test(r.out) && noKey(path.join(TMP, 'b7')));
    const hd = mkApp(path.join(TMP, 'wHd')); fs.writeFileSync(hd.runApp, fs.readFileSync(hd.runApp, 'utf8').replace('const GAP_MS = Number(arg(\'--gap-ms\') ?? 10000)', 'const GAP_MS = Number(arg(\'--gap-ms\') ?? 9000)')); r = run('build-blind-rm.mjs', bArgs(path.join(TMP, 'b8'), hd)); check('build refuses a run-app.mjs that differs from run.mjs outside the system block', r.code === 2 && /outside the system-instruction block/.test(r.out) && noKey(path.join(TMP, 'b8')));
    const hd2 = mkApp(path.join(TMP, 'wHd2')); fs.writeFileSync(path.join(hd2.appDir, 'harness-diff.txt'), '68c68\n< const SYSTEM = x;\n---\n> const SYSTEM = y;\n'); r = run('build-blind-rm.mjs', bArgs(path.join(TMP, 'b9'), hd2)); check('build refuses an answerprompt\\harness-diff.txt that does not show the real diff', r.code === 2 && /harness-diff\.txt does not show/.test(r.out) && noKey(path.join(TMP, 'b9')));
    const ed = mkApp(path.join(TMP, 'wEd')); fs.writeFileSync(path.join(ed.appDir, 'answer-system.txt'), fs.readFileSync(path.join(ed.appDir, 'answer-system.txt'), 'utf8').replace('interview', 'intervieW')); r = run('build-blind-rm.mjs', bArgs(path.join(TMP, 'b10'), ed)); check('build refuses an edited answerprompt\\answer-system.txt (sha.txt no longer matches), nothing written', r.code === 2 && /does not match the sha/.test(r.out) && noKey(path.join(TMP, 'b10')));
    const late = mkApp(path.join(TMP, 'wLate')); fs.utimesSync(path.join(late.appDir, 'answer-system.txt'), new Date(), new Date()); r = run('build-blind-rm.mjs', bArgs(path.join(TMP, 'b11'), late)); check('R1: build refuses a prompt file newer than the first app run (a prompt choice made after app output exists = VOID)', r.code === 2 && /newer than the first app run/.test(r.out) && noKey(path.join(TMP, 'b11')));
    r = run('build-blind-rm.mjs', ['--out-dir', path.join(TMP, 'b12', 'blind'), '--key-dir', path.join(TMP, 'b12', 'blind', 'k'), '--runs-dir', a.runs, '--summary-file', a.summary]); check('build refuses a key dir inside the packet dir', r.code === 2 && /key dir is inside/.test(r.out));
    r = run('build-blind-rm.mjs', ['--bogus']); check('build refuses an unknown option', r.code === 2 && /unknown option/.test(r.out));
    r = run('build-blind-rm.mjs', ['--out-dir', path.join(TMP, 'b13', 'blind'), '--allow-fresh', '--runs-dir', a.runs]); check('--allow-fresh without both --out-dir and --key-dir is refused', r.code === 2 && /calibration seam/.test(r.out));
    r = run('build-blind-rm.mjs', ['--out-dir', path.join(GRM, '_calfresh', 'blind'), '--key-dir', path.join(GRM, '_calfresh', 'keyhold'), '--allow-fresh', '--runs-dir', a.runs]); check('--allow-fresh with dirs inside grade-rm is refused, nothing written', r.code === 2 && /calibration seam/.test(r.out) && !fs.existsSync(path.join(GRM, '_calfresh')));
    r = run('build-blind-rm.mjs', ['--round', '2', '--out-dir', path.join(TMP, 'b14', 'blind'), '--key-dir', path.join(TMP, 'b14', 'keyhold'), '--runs-dir', a.runs, '--summary-file', a.summary, '--app-dir', a.appDir, '--run-app-file', a.runApp, '--round1-dir', path.join(TMP, 'noround1')]); check('round 2 refuses without round 1\'s compose result and build record', r.code === 2 && /round 2 needs round 1/.test(r.out) && noKey(path.join(TMP, 'b14')));

    // the full real-mode build (scratch app world)
    const FULL = path.join(TMP, 'full'); r = run('build-blind-rm.mjs', bArgs(FULL, a));
    check('REAL-mode build (scratch app runs aged 600 s, scratch answerprompt copy): exit 0, 5 pairs files (28+28+28+28+27 = 139 answers), round 1, seed blind:rematch:et-relcheck:v1', r.code === 0 && /built 5 pairs files \(28\+28\+28\+28\+27 = 139 answers\); round 1; seed "blind:rematch:et-relcheck:v1"/.test(r.out) && !/DRY/.test(r.out));
    check('build prints: the ANSWER prompt source with MAIN commit, G1 (variants, no-capture ids) and G2 (0 hits, positive control), the cue-strip source and per-run cue-block counts, harness diff lines, F11 raw Router counts, the (no answer) / marker lists, the excluded ids', /answer prompt: interview60\.prompts\.json/.test(r.out) && /G1: 43 captured, long 4d93c8d6bb96 x22 \(chosen\), short d2afcc1f0512 x21/.test(r.out) && /no capture \[EF02,RH15,EF07,RH20\]/.test(r.out) && /G2: \(i\) byte-identical across 22[^;]*; \(ii\) 47 roster questions: hits full 0, prefix40 0, squashed full 0, squashed prefix40 0; positive control/.test(r.out) && /cue strip: electron\/llm\/verbalStreamFilter\.ts extractCues/.test(r.out) && /ans-r1: \d+ of 47 answers carry a cue block/.test(r.out) && /1 line\(s\) removed/.test(r.out) && /Router lines in the log \d+; with q_at in the flight window \(raw\) 48/.test(r.out) && /last-line-per-turn \(superseded dropped\) = 47 turns/.test(r.out) && /graded as "\(no answer\)"/.test(r.out) && /excluded from BOTH sides: \[EF02,EF07\]/.test(r.out));
    check('batch per source: ans-r1 47, ans-r2 47, Aprime 14, Aanchor 31', /batch per source: ans-r1 47, ans-r2 47, Aprime 14, Aanchor 31/.test(r.out));
    const key = JSON.parse(fs.readFileSync(path.join(FULL, 'keyhold', 'key-rm.json'), 'utf8')).map, rec = JSON.parse(fs.readFileSync(path.join(FULL, 'keyhold', 'build-record-rm.json'), 'utf8'));
    const pk = fs.readdirSync(path.join(FULL, 'blind')).filter((f) => /^pairs\.rm-\d+\.json$/.test(f)).map((f) => ({ f, j: JSON.parse(fs.readFileSync(path.join(FULL, 'blind', f), 'utf8')), t: fs.readFileSync(path.join(FULL, 'blind', f), 'utf8') }));
    check('packets: 5 files, each <= 28 items, the shape key,id,kind,level,topic,question,heard,source,answer with source "answers-pass", id = key; no source/id/route field; no source label in any packet text; the key lives outside the packet dir', pk.length === 5 && pk.every((p) => p.j.items.length <= 28 && p.j.items.every((i) => Object.keys(i).sort().join(',') === 'answer,heard,id,key,kind,level,question,source,topic' && i.id === i.key && i.source === 'answers-pass')) && pk.every((p) => !/Aprime|Aanchor|app-r\d|bare-r\d/.test(p.t)) && !fs.existsSync(path.join(FULL, 'blind', 'key-rm.json')));
    const oldKeys = new Set([...Object.keys(JSON.parse(fs.readFileSync(`${G4DIR}/keyhold/key-4s.json`, 'utf8')).map), ...Object.keys(JSON.parse(fs.readFileSync(`${G6}/keyhold/key-6p.json`, 'utf8')).map)]);
    check('keys: 139 unique random keys (k + 6 hex), none reused from the grade4s or grade6p keys', Object.keys(key).length === 139 && Object.keys(key).every((k) => /^k[0-9a-f]{6}$/.test(k)) && !Object.keys(key).some((k) => oldKeys.has(k)));
    const bySrc = {}; for (const k of Object.values(key)) (bySrc[k.source] ??= []).push(k.id);
    check('composition: ans-r1 and ans-r2 hold all 47 ids; Aprime the 14 (no EF02/EF07); Aanchor the 31 mains', ['ans-r1', 'ans-r2'].every((s) => same(bySrc[s].slice().sort(), items.ids.slice().sort())) && same(bySrc.Aprime.slice().sort(), FU_A.slice().sort()) && same(bySrc.Aanchor.slice().sort(), items.mains.map((m) => m.id).sort()));
    const fuQ = pk.flatMap((p) => p.j.items).filter((i) => /\[Follow-up question\]/.test(i.question));
    check('follow-up packets carry the parent\'s text then the follow-up\'s, labelled: 46 items (16 + 16 + 14), the same text in question and heard; mains carry neither label', fuQ.length === 46 && fuQ.every((i) => /^\[Earlier question\] [\s\S]+\n\[Follow-up question\] [\s\S]+$/.test(i.question) && i.question === i.heard) && pk.flatMap((p) => p.j.items).filter((i) => !/\[Follow-up question\]/.test(i.question)).every((i) => !/\[Earlier question\]/.test(i.question)));
    check('build record: key sha matches the key file, packet shas match, seed + round recorded, app pins recorded (every answerprompt file, run-app.mjs, 4 app run files), prompt kind + MAIN commit, marker strings, no-answer lists, REAL map sha + diag-log sha, controller-must-state field, no prompt text', rec.keySha256 === createHash('sha256').update(fs.readFileSync(path.join(FULL, 'keyhold', 'key-rm.json'))).digest('hex') && pk.every((p) => rec.packets[p.f.replace(/^pairs\.|\.json$/g, '')].sha256 === createHash('sha256').update(fs.readFileSync(path.join(FULL, 'blind', p.f))).digest('hex'))
        && rec.seed === 'blind:rematch:et-relcheck:v1' && rec.round === 1 && rec.dry === false && Object.keys(rec.appPins.answerprompt).length === fs.readdirSync(a.appDir).length && /^[0-9a-f]{64}$/.test(rec.appPins.runApp) && Object.keys(rec.appPins.runFiles).length === 4 && rec.appSource.kind.startsWith('ANSWER prompt') && rec.appSource.variants.noCaptureIds.length === 4 && rec.appSource.variants.g2.ii.hitsFull === 0 && rec.cueStrip.sourceSha12 === M.CUE_STRIP_SRC_SHA12 && Array.isArray(rec.cuePresent['ans-r1']) && /^[0-9a-f]{40}$/.test(rec.appSource.mainHead) && rec.markers.words.includes('hard')
        && Array.isArray(rec.noAnswer['ans-r1'].error) && /^[0-9a-f]{64}$/.test(rec.realMapSha256) && /^[0-9a-f]{64}$/.test(rec.diagLogSha256) && /NOT DERIVABLE/.test(rec.appSource.contextToggleState) && !('text' in rec.appSource) && rec.excludedFromCommonSet.join() === 'EF02,EF07');
    r = run('build-blind-rm.mjs', bArgs(FULL, a)); check('a second build into the same dirs refuses (no overwrite)', r.code === 2 && /already exists/.test(r.out));
    const FULL2 = path.join(TMP, 'full2'); r = run('build-blind-rm.mjs', bArgs(FULL2, a)); const rec2 = JSON.parse(fs.readFileSync(path.join(FULL2, 'keyhold', 'build-record-rm.json'), 'utf8'));
    check('deterministic: a rebuild gives the same key sha and packet shas', rec2.keySha256 === rec.keySha256 && same(rec2.packets, rec.packets));
    // dry (stand-ins) in its own scratch world
    const WD = path.join(TMP, 'wd'); const ad = mkApp(WD, { bareStandIn: true });
    const DRYD = path.join(TMP, 'dry'); r = run('build-blind-rm.mjs', bArgs(DRYD, ad, ['--dry-without-app']));
    const recD = fs.existsSync(path.join(DRYD, 'keyhold', 'build-record-rm.json')) ? JSON.parse(fs.readFileSync(path.join(DRYD, 'keyhold', 'build-record-rm.json'), 'utf8')) : {};
    check('--dry-without-app: bare-r1 / bare-r2 stand in; exit 0, 139 answers in 5 files, record marked dry with the stand-in map and the would-refuse list', r.code === 0 && /STAND-IN bare-r1/.test(r.out) && /built 5 pairs files \(28\+28\+28\+28\+27 = 139 answers\)/.test(r.out) && recD.dry === true && recD.standIn?.['ans-r1'] === 'bare-r1' && Array.isArray(recD.dryWouldRefuse));
    const dry2 = mkApp(path.join(TMP, 'wd2'), { summary: false, bareStandIn: true }); r = run('build-blind-rm.mjs', bArgs(path.join(TMP, 'dryNoSum'), dry2, ['--dry-without-app']));
    check('--dry-without-app REPORTS (does not enforce) what a real build would refuse (no summary entries) and still builds', r.code === 0 && /a REAL build would REFUSE/.test(r.out) && /has no ans-r1 entry/.test(r.out));
    check('the real grade-rm\\blind, keyhold and round2 are untouched by every seam build above', [listing(path.join(GRM, 'blind')), listing(path.join(GRM, 'keyhold')), listing(path.join(GRM, 'round2'))].join('|') === realBefore);

    // ---- round 2 (the one re-grade): only after a round-1 compose result says INCONCLUSIVE, on the same artefacts, a new seed, no key reuse
    const R2 = path.join(TMP, 'r2');
    const wr = (status) => fs.writeFileSync(path.join(FULL, 'compose-rm.result.json'), JSON.stringify({ gate: { status, changes: 6, n: 45 } }));
    wr('OK'); r = run('build-blind-rm.mjs', bArgs(R2, a, ['--round', '2', '--round1-dir', FULL])); check('round 2 refuses when round 1\'s gate was OK (the re-grade is not allowed)', r.code === 2 && /allowed only after round 1 came out INCONCLUSIVE/.test(r.out) && noKey(R2));
    wr('INCONCLUSIVE'); r = run('build-blind-rm.mjs', bArgs(R2, a, ['--round', '2', '--round1-dir', FULL]));
    const recR2 = fs.existsSync(path.join(R2, 'keyhold', 'build-record-rm.json')) ? JSON.parse(fs.readFileSync(path.join(R2, 'keyhold', 'build-record-rm.json'), 'utf8')) : {}, keyR2 = fs.existsSync(path.join(R2, 'keyhold', 'key-rm.json')) ? JSON.parse(fs.readFileSync(path.join(R2, 'keyhold', 'key-rm.json'), 'utf8')).map : {};
    check('round 2 after an INCONCLUSIVE round 1: exit 0, seed ...:v2, round 2, same 139 answers, a different key sha, no key shared with round 1', r.code === 0 && recR2.seed === 'blind:rematch:et-relcheck:v2' && recR2.round === 2 && recR2.items === 139 && recR2.keySha256 !== rec.keySha256 && !Object.keys(keyR2).some((k) => key[k]) && recR2.round1KeySha256 === rec.keySha256);
    const a2 = mkApp(path.join(TMP, 'wR2b')); wr('INCONCLUSIVE'); r = run('build-blind-rm.mjs', bArgs(path.join(TMP, 'r2b'), a2, ['--round', '2', '--round1-dir', FULL]));
    check('round 2 refuses when the app artefacts differ from round 1\'s pins (the re-grade grades the same answers)', r.code === 2 && /differ from round 1/.test(r.out));

    // ---- compose end to end: synthetic verdicts, the key is un-mapped back to sources
    const oldSet = M.loadGradeSet({ dir: G6, kind: '6p' });
    const writeVerdicts = (root, scoreOf) => {
        const k = JSON.parse(fs.readFileSync(path.join(root, 'keyhold', 'key-rm.json'), 'utf8')).map, recR = JSON.parse(fs.readFileSync(path.join(root, 'keyhold', 'build-record-rm.json'), 'utf8'));
        fs.mkdirSync(path.join(root, 'verdicts'), { recursive: true });
        for (const f of Object.keys(recR.packets)) { const pj = JSON.parse(fs.readFileSync(path.join(root, 'blind', `pairs.${f}.json`), 'utf8')); for (const g of ['g1', 'g2']) { const v = {}; for (const it of pj.items) v[it.key] = scoreOf(k[it.key], g); fs.writeFileSync(path.join(root, 'verdicts', `verdicts.${f}.${g}.json`), JSON.stringify(v)); } }
    };
    const oldV = (m, g) => oldSet.grades[m.source][m.id][g];
    const rmv = (m, g, dmg = {}) => { if (m.source === 'Aanchor' || m.source === 'Aprime') return dmg[`${m.source}:${m.id}`] ?? oldV(m, g); return dmg[`${m.source}:${m.id}`] ?? ACC(2); };
    const dmgWeak = Object.fromEntries(plain.slice(0, 5).map((id) => [`ans-r1:${id}`, ACC(1)]));
    const compose = (root, extra = []) => run('compose-rm.mjs', ['--dir', root, '--skip-launch-audit', ...extra]);
    writeVerdicts(FULL, (m, g) => rmv(m, g));
    r = compose(FULL); const J = fs.existsSync(path.join(FULL, 'compose-rm.result.json')) ? JSON.parse(fs.readFileSync(path.join(FULL, 'compose-rm.result.json'), 'utf8')) : {};
    check('compose end to end (scratch, all app answers acceptable, anchors = the old verdicts): exit 0, CANDIDATE on both reps, gate OK 0 of 45, P3app 45/0/0 and P6-REAL beside, tables for the six rows x r1/r2/pooled', r.code === 0 && /VERDICT: CANDIDATE PRIMARY on BOTH reps \(the next step is an in-app flight, not a switch\)/.test(r.out) && /DRIFT GATE .*0 joint-class change\(s\).*OK/.test(r.out) && J.verdict === 'CANDIDATE' && J.rows.P3app.r1.ALL.correct === 45 && J.rows.P3app.pooled.ALL.n === 90 && J.gate.status === 'OK' && J.gate.n === 45 && ['P3app', 'P6-REAL', 'P6-ORACLE', 'P6-REAL-cont', 'P6-ORACLE-cont', 'P3'].every((x) => new RegExp(`-- ${x}:`).test(r.out)));
    check('compose prints: latency (P3app per rep on all / REAL-invalid 13 / REAL-hard 16, P3 beside), A/A\' ttft flagged NOT comparable, the 13 REAL-invalid ids, REAL vs ORACLE ids, the (no answer) / marker lists, all three anchor blocks with per-item per-grader rows, the registered limits', /LATENCY \(Report 2\)/.test(r.out) && /-- P3app r1 \(ans-r1\)/.test(r.out) && /REAL-invalid +\(13 ids\)/.test(r.out) && /REAL-hard +\(16 ids\)/.test(r.out) && /-- P3 r2 \(bare-r2\)/.test(r.out) && /NOT comparable/.test(r.out) && /REAL-invalid 13:/.test(r.out) && /REAL vs ORACLE differences/.test(r.out) && /ans-r1 graded as "\(no answer\)"/.test(r.out)
        && /A mains: new vs grade4s: n 31/.test(r.out) && /A mains: new vs grade6p: n 31/.test(r.out) && /A' follow-ups: new vs grade6p: n 14/.test(r.out) && (r.out.match(/^ {3}\S+ {2}g1 /gm) ?? []).length === 76 && /Limits \(registration\)/.test(r.out));
    // damage on ans-r1 lands on ans-r1 only (key un-mapping) and flips the verdict through clause (a)
    const E2 = path.join(TMP, 'e2'); copyDir(path.join(FULL, 'blind'), path.join(E2, 'blind')); copyDir(path.join(FULL, 'keyhold'), path.join(E2, 'keyhold')); writeVerdicts(E2, (m, g) => rmv(m, g, dmgWeak));
    r = compose(E2); const J2 = JSON.parse(fs.readFileSync(path.join(E2, 'compose-rm.result.json'), 'utf8'));
    check('compose: 5 routed items weak in ans-r1 only -> P3app r1 40 correct (r2 45), P6-REAL r1 unaffected by ans-r1 on routed items, clause (a) fails on r1, VERDICT NOT (today\'s path stays)', r.code === 0 && J2.rows.P3app.r1.ALL.correct === 40 && J2.rows.P3app.r2.ALL.correct === 45 && J2.reps.r1.a === false && J2.reps.r2.ok === true && J2.verdict === 'NOT' && /VERDICT: NOT a candidate \(today's path stays\): r1 fails/.test(r.out));
    // drift: 5 anchors flipped -> INCONCLUSIVE, rule not evaluated
    const E3 = path.join(TMP, 'e3'); copyDir(path.join(FULL, 'blind'), path.join(E3, 'blind')); copyDir(path.join(FULL, 'keyhold'), path.join(E3, 'keyhold'));
    const dmgDrift = Object.fromEntries(items.mains.slice(0, 5).map((m) => [`Aanchor:${m.id}`, ACC(0)])); writeVerdicts(E3, (m, g) => rmv(m, g, Object.fromEntries(Object.entries(dmgDrift).map(([k2]) => [k2, ACC(0)]))));
    r = compose(E3); const J3 = JSON.parse(fs.readFileSync(path.join(E3, 'compose-rm.result.json'), 'utf8'));
    check('compose: 5 anchor verdicts changed (A acceptable -> wrong; the old A mains that were weak may count 0-2 more) -> drift gate INCONCLUSIVE (> 4 of 45), the rule NOT EVALUATED, verdict null in the json, the re-grade command named', r.code === 0 && J3.gate.status === 'INCONCLUSIVE' && J3.gate.changes > 4 && J3.verdict === null && /VERDICT: NOT EVALUATED: anchor drift/.test(r.out) && /build-blind-rm\.mjs --round 2/.test(r.out));
    // refusals
    const mv = path.join(FULL, 'verdicts', 'verdicts.rm-3.g2.json'), mvBak = fs.readFileSync(mv, 'utf8');
    fs.unlinkSync(mv); r = compose(FULL); check('compose refuses a missing verdict file (names the tag; the key is not opened)', r.code === 2 && /rm-3\.g2/.test(r.out) && /key is not opened/.test(r.out));
    const bad = JSON.parse(mvBak); bad[Object.keys(bad)[0]].correctness = 3; fs.writeFileSync(mv, JSON.stringify(bad)); r = compose(FULL); check('compose refuses an out-of-range score', r.code === 2 && /no valid verdict/.test(r.out));
    const ex = JSON.parse(mvBak); ex.kdeadbe = { correctness: 2, on_topic: 2, delivery: 2 }; fs.writeFileSync(mv, JSON.stringify(ex)); r = compose(FULL); check('compose refuses an extra key', r.code === 2 && /not in its pairs file/.test(r.out));
    fs.writeFileSync(mv, '{ not json'); r = compose(FULL); check('compose refuses malformed JSON', r.code === 2 && /not valid JSON/.test(r.out));
    const m1 = JSON.parse(mvBak); delete m1[Object.keys(m1)[0]]; fs.writeFileSync(mv, JSON.stringify(m1)); r = compose(FULL); check('compose refuses a missing key (item without a verdict)', r.code === 2 && /no valid verdict/.test(r.out));
    fs.writeFileSync(mv, mvBak);
    r = run('compose-rm.mjs', ['--dir', FULL]); check('compose refuses without launches.jsonl (graders not run through the launcher) on a non-skipped audit', r.code === 2 && /launches\.jsonl/.test(r.out));
    r = run('compose-rm.mjs', ['--dir', GRM, '--skip-launch-audit']); check('--skip-launch-audit is refused inside grade-rm', r.code === 2 && /calibration seam/.test(r.out));
    { const sysF = path.join(a.appDir, 'answer-system.txt'), bak = fs.readFileSync(sysF); fs.appendFileSync(sysF, ' '); r = compose(FULL); fs.writeFileSync(sysF, bak); fs.utimesSync(sysF, OLD, OLD);
      check('compose refuses when an answerprompt\\ file changed since the build (app artefacts changed since the build)', r.code === 2 && /app artefacts changed since the build: answerprompt\\answer-system\.txt/.test(r.out)); }
    { const f = path.join(a.runs, 'ans-r2.answers.json'), bak = fs.readFileSync(f); fs.appendFileSync(f, ' '); r = compose(FULL); fs.writeFileSync(f, bak); const t = new Date(Date.now() - 600000); fs.utimesSync(f, t, t);
      check('compose refuses when an app run file changed since the build', r.code === 2 && /app artefacts changed since the build: runs\\ans-r2\.answers\.json/.test(r.out)); }
    { const f = a.runApp, bak = fs.readFileSync(f); fs.appendFileSync(f, '\n// x'); r = compose(FULL); fs.writeFileSync(f, bak); fs.utimesSync(f, OLD, OLD);
      check('compose refuses when run-app.mjs changed since the build', r.code === 2 && /app artefacts changed since the build: run-app\.mjs/.test(r.out)); }
    r = compose(FULL); check('...and the same dir composes again once the files are restored (the refusals above did not alter anything)', r.code === 0 && /VERDICT: CANDIDATE/.test(r.out));
    { const SW = path.join(TMP, 'sw'); copyDir(path.join(FULL, 'blind'), path.join(SW, 'blind')); copyDir(path.join(FULL, 'keyhold'), path.join(SW, 'keyhold')); copyDir(path.join(FULL, 'verdicts'), path.join(SW, 'verdicts'));
      const kf = path.join(SW, 'keyhold', 'key-rm.json'), kj = JSON.parse(fs.readFileSync(kf, 'utf8')), ks = Object.keys(kj.map); const x1 = ks.find((x) => kj.map[x].source === 'ans-r1'), x2 = ks.find((x) => kj.map[x].source === 'Aanchor' && kj.map[x].file === kj.map[x1].file);
      if (x2) { const t = kj.map[x1].source; kj.map[x1].source = kj.map[x2].source; kj.map[x1].id = kj.map[x2].id; kj.map[x2].source = t; fs.writeFileSync(kf, JSON.stringify(kj)); }
      const rf = path.join(SW, 'keyhold', 'build-record-rm.json'), rj = JSON.parse(fs.readFileSync(rf, 'utf8')); rj.keySha256 = createHash('sha256').update(fs.readFileSync(kf)).digest('hex'); fs.writeFileSync(rf, JSON.stringify(rj));
      r = compose(SW); check('compose refuses a key map whose sources do not form the registered batch (a duplicate / missing (source,id))', r.code === 2 && /graded twice|differs from the registered batch/.test(r.out)); }
    // dry compose
    writeVerdicts(DRYD, (m, g) => rmv(m, g));
    r = run('compose-rm.mjs', ['--dir', DRYD]); check('dry compose: exit 0, marked NOT A RESULT, written as compose-rm.dry.result.json (stand-ins; the app-pin check not enforced)', r.code === 0 && /NOT A RESULT/.test(r.out) && fs.existsSync(path.join(DRYD, 'compose-rm.dry.result.json')));

    // ---- launch audit with a clean synthetic launches.jsonl; edited verdicts / memory LOADED refused
    { const AUD = path.join(TMP, 'aud'); copyDir(path.join(FULL, 'blind'), path.join(AUD, 'blind')); copyDir(path.join(FULL, 'keyhold'), path.join(AUD, 'keyhold')); copyDir(path.join(FULL, 'verdicts'), path.join(AUD, 'verdicts'));
      const sha12 = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 12), lsha = sha12(path.join(GRM, 'launch-grader-rm.mjs'));
      const recs = Object.keys(rec.packets).flatMap((f) => ['g1', 'g2'].map((g) => JSON.stringify({ slot: `${f}.${g}`, exit: 0, memory: 'ABSENT', slugJsonl: 1, memoryDir: 'empty', pinned: true, tools: { Read: 2, Write: 1 }, launcher: lsha, pairsSha12: sha12(path.join(AUD, 'blind', `pairs.${f}.json`)), verdictsSha12: sha12(path.join(AUD, 'verdicts', `verdicts.${f}.${g}.json`)) })));
      fs.writeFileSync(path.join(AUD, 'launches.jsonl'), recs.join('\n') + '\n');
      check('launch audit: a clean synthetic launch log over all 10 graders passes (bound to grade-rm\\launch-grader-rm.mjs)', throwsOk(() => M.loadGradeSetRm({ dir: AUD })) === null);
      const v1 = path.join(AUD, 'verdicts', 'verdicts.rm-1.g1.json'), bak = fs.readFileSync(v1, 'utf8'), vj = JSON.parse(bak); vj[Object.keys(vj)[0]].correctness = 1; fs.writeFileSync(v1, JSON.stringify(vj));
      check('launch audit: a verdicts file edited after its launch is refused', /verdicts file changed since the launch/.test(throwsOk(() => M.loadGradeSetRm({ dir: AUD })) ?? '')); fs.writeFileSync(v1, bak);
      const lines = fs.readFileSync(path.join(AUD, 'launches.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); lines[0].memory = 'LOADED'; fs.writeFileSync(path.join(AUD, 'launches.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
      check('launch audit: memory LOADED refused', /memory LOADED/.test(throwsOk(() => M.loadGradeSetRm({ dir: AUD })) ?? '')); }

    // ---- the launcher (derived): plan / dry-run on a scratch sibling of grade-rm; nothing is launched
    { const SC = path.join(ET, '_scratchrm-cal'); fs.rmSync(SC, { recursive: true, force: true }); fs.mkdirSync(SC, { recursive: true });
      for (const f of ['librm.mjs', 'launch-grader-rm.mjs']) fs.copyFileSync(path.join(GRM, f), path.join(SC, f));
      const lr = (args) => { const x = spawnSync(node, [path.join(SC, 'launch-grader-rm.mjs'), ...args], { encoding: 'utf8' }); return { code: x.status, out: `${x.stdout}${x.stderr}` }; };
      copyDir(path.join(DRYD, 'blind'), path.join(SC, 'blind')); copyDir(path.join(DRYD, 'keyhold'), path.join(SC, 'keyhold'));
      r = lr(['--plan']); check('launcher --plan on a dry export: lists 10 grader launches over 5 files, probe gate BLOCKED, plan BLOCKED (dry build record), exit 3, nothing written', r.code === 3 && /PLAN 10 grader launches over 5 pairs files/.test(r.out) && /BLOCKED \(cwdprobe-1/.test(r.out) && /dry export/.test(r.out) && !fs.existsSync(path.join(SC, 'grading')) && !fs.existsSync(path.join(SC, 'launches.jsonl')));
      r = lr(['rm-1.g1', '--model-id', 'claude-opus-5-5', '--dry-run']); check('launcher --dry-run: model claude-opus-5-5, --setting-sources project,local, tools Read,Write,Edit, dontAsk, strict MCP, permission rules Read pairs + rubric, Edit verdicts only', r.code === 0 && /DRY RUN rm-1\.g1 attempt 1/.test(r.out) && /--model claude-opus-5-5/.test(r.out) && /--setting-sources project,local/.test(r.out) && /--tools Read,Write,Edit/.test(r.out) && /--permission-mode dontAsk/.test(r.out) && /--strict-mcp-config/.test(r.out) && (r.out.match(/Read\(/g) ?? []).length >= 2 && (r.out.match(/Edit\(/g) ?? []).length >= 1 && !/Write\(/.test(r.out) && /dispatch file sha12/.test(r.out));
      r = lr(['cwdprobe-1', '--probe', '--model-id', 'claude-opus-5-5', '--dry-run']); check('launcher probe dry-run: pinned model, no write', r.code === 0 && /DRY RUN cwdprobe-1: model claude-opus-5-5/.test(r.out) && !fs.existsSync(path.join(SC, 'grading')));
      check('launcher refuses a tag outside rm-1..5, an unpinned --model-id, a third attempt, --round 3, a real launch on a dry export / without the probe gate', (() => { const x = lr(['rm-6.g1', '--model-id', 'claude-opus-5-5', '--dry-run']), y = lr(['rm-1.g1', '--model-id', 'opus', '--dry-run']), z = lr(['rm-1.g1', '--model-id', 'claude-opus-5-5', '--attempt', '3', '--dry-run']), w = lr(['rm-1.g1', '--model-id', 'claude-opus-5-5', '--round', '3', '--dry-run']), v = lr(['rm-1.g1', '--model-id', 'claude-opus-5-5']); return x.code === 2 && /not a tag/.test(x.out) && y.code === 2 && /not the pin/.test(y.out) && z.code === 2 && /at most 2 attempts/.test(z.out) && w.code === 2 && /--round is 1 or 2/.test(w.out) && v.code === 2 && /(dry export|probe gate)/.test(v.out) && !fs.existsSync(path.join(SC, 'launches.jsonl')); })());
      // a REAL-mode export: the build record is OK for the launcher, then one app artefact changes -> BLOCKS
      fs.rmSync(path.join(SC, 'blind'), { recursive: true, force: true }); fs.rmSync(path.join(SC, 'keyhold'), { recursive: true, force: true }); copyDir(path.join(FULL, 'blind'), path.join(SC, 'blind')); copyDir(path.join(FULL, 'keyhold'), path.join(SC, 'keyhold'));
      r = lr(['rm-1.g2', '--model-id', 'claude-opus-5-5', '--dry-run']); const okRec = /build record: OK/.test(r.out);
      const f = path.join(a.appDir, 'batch.sh'), bak = fs.readFileSync(f); fs.appendFileSync(f, '\n// x'); r = lr(['rm-1.g2', '--model-id', 'claude-opus-5-5', '--dry-run']); fs.writeFileSync(f, bak); fs.utimesSync(f, OLD, OLD);
      check('launcher pins the app artefacts: on a real-mode export the build record is OK; after an answerprompt\\ file changes it BLOCKS a real launch naming the file', okRec && /BLOCKS a real launch \(app artefacts changed since the build: answerprompt\\batch\.sh\)/.test(r.out));
      const src = fs.readFileSync(path.join(GRM, 'launch-grader-rm.mjs'), 'utf8');
      check('launcher pins: model claude-opus-5-5, --setting-sources project,local, dispatch rd-grader-dispatch.txt, tags rm-N.g1|g2 with N_FILES 5, probe gate, appPinsProblem in buildRecordProblem; no "6p-" or "4s-" tag left in code', /PIN = 'claude-opus-5-5'/.test(src) && /'--setting-sources', 'project,local'/.test(src) && /rd-grader-dispatch\.txt/.test(src) && /N_FILES = 5/.test(src) && /\^rm-\(\\d\+\)\\\.g\(\[12\]\)/.test(src) && /appPinsProblem\(r\)/.test(src) && /probeGate/.test(src) && !/['"`]6p-|['"`]4s-|\b6p-N|lib6p/.test(src.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n')));
      fs.rmSync(SC, { recursive: true, force: true }); }
}
// the grade4s / grade6p files are untouched (older than the first grade-rm file)
{
    const first = Math.min(...fs.readdirSync(GRM).filter((f) => /\.mjs$/.test(f)).map((f) => fs.statSync(path.join(GRM, f)).birthtimeMs));
    const files = [...fs.readdirSync(G4DIR).filter((f) => /\.mjs$/.test(f)).map((f) => path.join(G4DIR, f)), ...fs.readdirSync(G6).filter((f) => /\.mjs$/.test(f)).map((f) => path.join(G6, f)), `${ET}/run.mjs`, `${ET}/analyze.mjs`];
    check('grade4s\\*.mjs, grade6p\\*.mjs, run.mjs and analyze.mjs are untouched (all older than the first grade-rm file)', files.every((f) => fs.statSync(f).mtimeMs < first));
}
if (process.env.CALRM_KEEP) console.log('scratch kept at ' + TMP); else fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${fail === 0 ? 'CAL PASS' : 'CAL FAIL'} ${pass}/${pass + fail}${fail ? ` -- failed: ${fails.join(' | ')}` : ''}`);
process.exit(fail ? 1 : 0);
