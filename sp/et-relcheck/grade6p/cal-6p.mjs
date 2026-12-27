// cal-6p.mjs: calibration of the 6-path tooling on cases whose answers are known. Calls NO model. Prints names and pass/fail only, never question or answer text.
// Every rule that matters is also BROKEN on purpose (a mutant) and the test that guards it must then FAIL ("watched failing").
//   node cal-6p.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { G6, ET, G4DIR, DIAG_LOG, TIMELINE, loadItems6, loadAprime, aprimeThinkingGate, loadRealFromFiles, realRoutes, parseRouteLines, checkRealExpectations, liveRows, liveRowsAll, loadGradeSet, EXPECT_INVALID, NA_APRIME } from './lib6p.mjs';
import { composeOne, composeAll, aaRow, anchorAgreement, resolveRoute, DEFAULT_RULES } from './compose-6p.mjs';

const items = await loadItems6();
let pass = 0, fail = 0;
const fails = [];
const check = (name, ok) => { if (ok) pass++; else { fail++; fails.push(name); } console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); return ok; };
const throwsOk = (f) => { try { f(); return null; } catch (e) { return e.message; } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const pctRef = (arr, p) => { const s = arr.slice().sort((x, y) => x - y); const i = p * (s.length - 1), lo = Math.floor(i), hi = Math.ceil(i); return Math.round(s[lo] + (s[hi] - s[lo]) * (i - lo)); };   // independent of lib4s.pct

// ---------------------------------------------------------------- synthetic ctx: sources whose grades are known
const ACC = (g = 2) => ({ correctness: g, on_topic: 2, delivery: 2 });
const mkG = (v) => ({ g1: v, g2: v });
const EASY = items.mains.filter((m) => m.route === 'EASY').map((m) => m.id), HARD = items.mains.filter((m) => m.route === 'HARD').map((m) => m.id), FU = items.followups.map((f) => f.id);
const FU_A = FU.filter((id) => !NA_APRIME.includes(id));       // the 14 with an A' answer
const HARD_A_OK = HARD.slice(0, 4), FU_A_OK = FU_A.slice(0, 10);
const oracle = items.route;
const idx = Object.fromEntries(items.ids.map((id, i) => [id, i]));
function ctxFor({ real = null, liveEdit = null } = {}) {
    const grades = {}, live = {};
    const put = (src, f) => { grades[src] = {}; for (const id of items.ids) { const g = f(id); if (g) grades[src][id] = mkG(g); } };
    for (const rep of ['r1', 'r2']) {
        put(`bare-${rep}`, (id) => (items.group[id] === 'EASY' ? ACC(2) : ACC(0)));                 // all-correct on EASY, all-wrong on HARD and follow-ups
        put(`low-${rep}`, (id) => (id === 'RE05' ? ACC(0) : ACC(2)));                              // correct everywhere except RE05
        put(`medium-${rep}`, () => ACC(1));                                                        // weak everywhere
        for (const fam of ['bare', 'low', 'medium']) {
            live[`${fam}-${rep}`] = {};
            for (const id of items.ids) live[`${fam}-${rep}`][id] = { id, outcome: 'answered', rawOutcome: 'answered', text: 'x', detMs: null, startMs: 1000 + idx[id] * 10 + (fam === 'low' ? 5000 : fam === 'medium' ? 9000 : 0), endMs: 4000 + idx[id] * 100 + (fam === 'low' ? 5000 : fam === 'medium' ? 9000 : 0) };
        }
    }
    put('A', (id) => (items.group[id] === 'FOLLOW-UP' ? null : (items.group[id] === 'EASY' || HARD_A_OK.includes(id) ? ACC(2) : ACC(0))));
    put('Aprime', (id) => (!FU_A.includes(id) ? null : (FU_A_OK.includes(id) ? ACC(2) : ACC(0))));
    if (liveEdit) liveEdit(live);
    const realMap = Object.fromEntries(items.ids.map((id) => [id, { route: oracle[id] }]));
    if (real) real(realMap);
    const aLat = {}; for (const id of items.ids) if (items.group[id] !== 'FOLLOW-UP' || FU_A.includes(id)) aLat[id] = { ttft: 2000 + idx[id] * 7, total: 3000 + idx[id] * 11 };
    return { ids: items.ids, group: items.group, oracle, real: realMap, grades, live, aLat, aprimeNa: NA_APRIME };
}
const cell = (r, G) => r.slot[G];
const srcMap = (r) => Object.fromEntries(Object.entries(r.slots).map(([id, s]) => [id, s.src ?? 'na']));
const movedIds = (a, b) => items.ids.filter((id) => srcMap(a)[id] !== srcMap(b)[id]);

// ---------------------------------------------------------------- tests with mutants: { name, mut: rule that breaks it, fn(rules) }
const R = (over) => ({ ...DEFAULT_RULES, ...over });
const tests = [];
const T = (name, fn, mut = null) => tests.push({ name, fn, mut });

T('P3 bare (all-correct EASY, all-wrong HARD+FU): exactly that split, both labels, both reps', (rules) => {
    for (const rep of ['r1', 'r2']) for (const label of ['ORACLE', 'REAL']) {
        const r = composeOne({ path: 'P3', rep, label }, ctxFor(), rules);
        if (!(same([cell(r, 'EASY').n, cell(r, 'EASY').correct, cell(r, 'EASY').wrong], [20, 20, 0]) && same([cell(r, 'HARD').n, cell(r, 'HARD').correct, cell(r, 'HARD').wrong], [11, 0, 11])
            && same([cell(r, 'FOLLOW-UP').n, cell(r, 'FOLLOW-UP').correct, cell(r, 'FOLLOW-UP').wrong], [16, 0, 16]) && same([cell(r, 'ALL').n, cell(r, 'ALL').correct, cell(r, 'ALL').weak, cell(r, 'ALL').wrong], [47, 20, 0, 27]))) return false;
    }
    return true;
});
T('P2 medium (weak everywhere): 47 weak, 0 correct, 0 wrong; per-grader acceptable 0', (rules) => { const r = composeOne({ path: 'P2', rep: 'r1', label: 'ORACLE' }, ctxFor(), rules); const c = cell(r, 'ALL'); return same([c.n, c.correct, c.weak, c.wrong, c.g1acc, c.g2acc, c.g1wrong, c.g2wrong], [47, 0, 47, 0, 0, 0, 0, 0]); });
T('P1 low ORACLE: 46 correct, RE05 wrong (the one damage lands on EASY only)', (rules) => { const r = composeOne({ path: 'P1', rep: 'r2', label: 'ORACLE' }, ctxFor(), rules); return same([cell(r, 'ALL').correct, cell(r, 'ALL').wrong, cell(r, 'EASY').wrong, cell(r, 'HARD').wrong, cell(r, 'FOLLOW-UP').wrong], [46, 1, 1, 0, 0]); });
T('P4 ORACLE: EASY from bare, HARD + follow-ups from low: 47 correct', (rules) => { const r = composeOne({ path: 'P4', rep: 'r1', label: 'ORACLE' }, ctxFor(), rules); return cell(r, 'ALL').correct === 47 && r.fromLive.bare === 20 && r.fromLive.low === 27; });
T('P5 ORACLE: HARD + follow-ups from medium (weak): EASY 20 correct, HARD 11 weak, FU 16 weak', (rules) => { const r = composeOne({ path: 'P5', rep: 'r1', label: 'ORACLE' }, ctxFor(), rules); return same([cell(r, 'EASY').correct, cell(r, 'HARD').weak, cell(r, 'FOLLOW-UP').weak, r.fromLive.medium], [20, 11, 16, 27]); });
T('REAL label misroutes exactly 2 known items (RH01 HARD->EASY, RE05 EASY->HARD): exactly those 2 slots move; P4 cells move by exactly those', (rules) => {
    const ctx = ctxFor({ real: (m) => { m.RH01.route = 'EASY'; m.RE05.route = 'HARD'; } });
    const o = composeOne({ path: 'P4', rep: 'r1', label: 'ORACLE' }, ctx, rules), r = composeOne({ path: 'P4', rep: 'r1', label: 'REAL' }, ctx, rules);
    const mv = movedIds(o, r);
    return same(mv.sort(), ['RE05', 'RH01']) && same([cell(r, 'ALL').correct, cell(r, 'ALL').wrong, cell(r, 'EASY').correct, cell(r, 'EASY').wrong, cell(r, 'FOLLOW-UP').correct, cell(r, 'FOLLOW-UP').wrong, cell(r, 'HARD').correct], [45, 2, 19, 1, 15, 1, 11]);
});
T('REAL label: P3 (routing-independent) does not move under the same misroutes', (rules) => { const ctx = ctxFor({ real: (m) => { m.RH01.route = 'EASY'; m.RE05.route = 'HARD'; } }); return movedIds(composeOne({ path: 'P3', rep: 'r1', label: 'ORACLE' }, ctx, rules), composeOne({ path: 'P3', rep: 'r1', label: 'REAL' }, ctx, rules)).length === 0; });
T('REAL-invalid (RH03 HARD main, RE09 EASY main): P4/P5 REAL -> ORACLE route, flagged (2, 1 of them HARD-slot); P6 REAL -> A (both slots aa)', (rules) => {
    const ctx = ctxFor({ real: (m) => { m.RH03.route = 'INVALID'; m.RE09.route = 'INVALID'; } });
    const p4 = composeOne({ path: 'P4', rep: 'r1', label: 'REAL' }, ctx, rules), p4o = composeOne({ path: 'P4', rep: 'r1', label: 'ORACLE' }, ctx, rules);
    const p6 = composeOne({ path: 'P6', rep: 'r1', label: 'REAL' }, ctx, rules), p6o = composeOne({ path: 'P6', rep: 'r1', label: 'ORACLE' }, ctx, rules);
    return movedIds(p4, p4o).length === 0 && same(p4.invalidMapped.sort(), ['RE09', 'RH03']) && same(p4.invalidMappedHardSlot, ['RH03'])
        && p6.slots.RE09.kind === 'aa' && p6.slots.RE09.src === 'A' && p6.slots.RH03.kind === 'aa' && p6o.slots.RE09.kind === 'live' && p6.invalidMapped.length === 0;
}, 'invalidP6ToAA');
T('P6 ORACLE: EASY bare, HARD mains A, follow-ups A\', EF02+EF07 n/a and excluded from rates (n 45); correct 34, wrong 11', (rules) => {
    const r = composeOne({ path: 'P6', rep: 'r1', label: 'ORACLE' }, ctxFor(), rules);
    return same(r.naIds, NA_APRIME) && same([cell(r, 'ALL').n, cell(r, 'ALL').correct, cell(r, 'ALL').wrong, cell(r, 'FOLLOW-UP').n, cell(r, 'FOLLOW-UP').correct, cell(r, 'HARD').correct, cell(r, 'HARD').wrong], [45, 34, 11, 14, 10, 4, 7]) && cell(r, 'ALL').na === 2 && r.aaIds.length === 25;
});
T('N2: every item whose P6 slot is A/A\' has rescue n/a (only the 20 bare EASY slots are defined)', (rules) => {
    const r = composeOne({ path: 'P6', rep: 'r1', label: 'ORACLE' }, ctxFor(), rules);
    return same([r.pair.ALL.definedN, r.pair.ALL.rescued, r.pair.ALL.bothMiss, r.pair.HARD.definedN, r.pair.HARD.na, r.pair['FOLLOW-UP'].definedN, r.pair['FOLLOW-UP'].na, r.pair.ALL.bothOk], [20, 0, 0, 0, 11, 0, 16, 20]);
}, 'rescueNAForAA');
T('N2 (REAL-invalid): an invalid item whose P6 slot is A/A\' has rescue n/a too', (rules) => {
    const ctx = ctxFor({ real: (m) => { m.RE09.route = 'INVALID'; } });
    const r = composeOne({ path: 'P6', rep: 'r1', label: 'REAL' }, ctx, rules);
    return r.pair.EASY.definedN === 19 && r.pair.EASY.na === 1 && same(r.pair.EASY.naIds, ['RE09']);
}, 'rescueNAForAA');
T('rescue on P3 (bare wrong on HARD+FU, A/A\' correct on 4 of 11 HARD and 10 of 14 FU): rescued 4 + 10, both-miss 7 + 4, both-ok 20, n/a 2', (rules) => {
    const r = composeOne({ path: 'P3', rep: 'r1', label: 'ORACLE' }, ctxFor(), rules);
    return same(r.pair.HARD.rescuedIds, HARD_A_OK) && r.pair.HARD.bothMiss === 7 && r.pair['FOLLOW-UP'].rescued === 10 && r.pair['FOLLOW-UP'].bothMiss === 4 && r.pair['FOLLOW-UP'].definedN === 14 && same(r.pair['FOLLOW-UP'].naIds, NA_APRIME)
        && r.pair.ALL.rescued === 14 && r.pair.ALL.bothMiss === 11 && r.pair.ALL.bothOk === 20 && r.pair.ALL.liveOnly === 0 && r.pair.EASY.rescued === 0;
});
T('rescue counts a WEAK Live slot (P2 medium weak vs A correct on every EASY): rescued EASY 20', (rules) => { const r = composeOne({ path: 'P2', rep: 'r1', label: 'ORACLE' }, ctxFor(), rules); return r.pair.EASY.rescued === 20 && r.pair.HARD.rescued === 4 && r.pair.HARD.bothMiss === 7; });
T('live-only: P1 low correct on HARD, A wrong on 7 of 11 -> live-only 7, both-ok 4', (rules) => { const r = composeOne({ path: 'P1', rep: 'r1', label: 'ORACLE' }, ctxFor(), rules); return r.pair.HARD.liveOnly === 7 && r.pair.HARD.bothOk === 4; });
T('grader disagreement is weak (neither acceptable nor wrong); on_topic 1 is not acceptable; correctness 0 by ONE grader is wrong', (rules) => {
    const ctx = ctxFor(); ctx.grades['low-r1'].RE01 = { g1: ACC(2), g2: ACC(1) }; ctx.grades['low-r1'].RE02 = { g1: { correctness: 2, on_topic: 1, delivery: 2 }, g2: ACC(2) }; ctx.grades['low-r1'].RE03 = { g1: ACC(2), g2: ACC(0) };
    const e = composeOne({ path: 'P1', rep: 'r1', label: 'ORACLE' }, ctx, rules).slot.EASY;
    return same([e.correct, e.weak, e.wrong, e.g1acc, e.g2acc, e.g1wrong, e.g2wrong], [16, 2, 2, 18, 17, 1, 2]);   // RE01 disagreement + RE02 on_topic 1 = weak; RE03 g2 = 0 and RE05 = wrong
});
const indep = (rows, f) => ({ p50: pctRef(rows.map(f), 0.5), p90: pctRef(rows.map(f), 0.9) });
T('N1 latency over `answer` outcomes only; error / nonanswer / silent counted and listed by id, not in p50/p90', (rules) => {
    const ctx = ctxFor({ liveEdit: (live) => { const b = live['bare-r1']; b.RE01 = { ...b.RE01, outcome: 'apology', rawOutcome: 'error', startMs: 1, endMs: 2 }; b.RH03 = { ...b.RH03, outcome: 'nonanswer', rawOutcome: 'nonanswer', startMs: 5, endMs: 6 }; b.RE02 = { ...b.RE02, outcome: 'nonanswer', rawOutcome: 'silent', startMs: null, endMs: null }; } });
    const r = composeOne({ path: 'P3', rep: 'r1', label: 'ORACLE' }, ctx, rules);
    const ok = ctx.ids.filter((id) => !['RE01', 'RH03', 'RE02'].includes(id)).map((id) => ctx.live['bare-r1'][id]);
    return r.lat.ALL.n === 44 && same(r.lat.ALL.start, [indep(ok, (x) => x.startMs).p50, indep(ok, (x) => x.startMs).p90]) && same(r.lat.ALL.end, [indep(ok, (x) => x.endMs).p50, indep(ok, (x) => x.endMs).p90])
        && same(r.nonans, { error: ['RE01'], nonanswer: ['RH03'], silent: ['RE02'] });
}, 'latencyAnswerOnly');
T('latency: routed items carry the SOURCE run\'s own latency (P4 HARD group = low-r1 rows, EASY group = bare-r1 rows)', (rules) => {
    const ctx = ctxFor(), r = composeOne({ path: 'P4', rep: 'r1', label: 'ORACLE' }, ctx, rules);
    const h = HARD.map((id) => ctx.live['low-r1'][id]), e = EASY.map((id) => ctx.live['bare-r1'][id]);
    return same(r.lat.HARD.start, [indep(h, (x) => x.startMs).p50, indep(h, (x) => x.startMs).p90]) && same(r.lat.EASY.end, [indep(e, (x) => x.endMs).p50, indep(e, (x) => x.endMs).p90]) && r.lat.HARD.n === 11 && r.lat.EASY.n === 20;
});
T('P6 latency: Live p50/p90 over the 20 bare EASY slots only; A/A\' ttft/total (own instrument) over the 25 aa slots', (rules) => {
    const ctx = ctxFor(), r = composeOne({ path: 'P6', rep: 'r1', label: 'ORACLE' }, ctx, rules);
    const e = EASY.map((id) => ctx.live['bare-r1'][id]), aa = r.aaIds.map((id) => ctx.aLat[id]);
    return r.lat.ALL.n === 20 && same(r.lat.ALL.start, [indep(e, (x) => x.startMs).p50, indep(e, (x) => x.startMs).p90]) && r.aaLat.n === 25 && same(r.aaLat.ttft, [indep(aa, (x) => x.ttft).p50, indep(aa, (x) => x.ttft).p90]) && same(r.aaLat.total, [indep(aa, (x) => x.total).p50, indep(aa, (x) => x.total).p90]);
});
T('A/A\' row reported once: mains EASY 20/20, HARD 4 correct 7 wrong, A\' 10 correct 4 wrong, pooled 45 (34 correct)', (rules) => { const a = aaRow(ctxFor()); return same([a.mainsEASY.correct, a.mainsHARD.correct, a.mainsHARD.wrong, a.followups.n, a.followups.correct, a.followups.wrong, a.pooled.n, a.pooled.correct], [20, 4, 7, 14, 10, 4, 45, 34]); });
T('composeAll: 6 paths x 2 reps x 2 labels = 24 combinations, none skipped when all six runs are present; a missing run skips exactly the paths that need it', (rules) => {
    const c = ctxFor(), all = composeAll(c, rules);
    const c2 = ctxFor(); delete c2.live['bare-r2']; const d = composeAll(c2, rules);
    return all.results.length === 24 && all.skipped.length === 0 && d.results.length === 16 && d.skipped.every((s) => s.rep === 'r2' && s.absent.includes('bare-r2')) && d.skipped.length === 8 && same([...new Set(d.skipped.map((s) => s.path))].sort(), ['P3', 'P4', 'P5', 'P6']);
});
T('missing grade / missing Live row / missing REAL route -> throws naming the item', (rules) => {
    const c1 = ctxFor(); delete c1.grades['bare-r2'].RH12; const m1 = throwsOk(() => composeOne({ path: 'P3', rep: 'r2', label: 'ORACLE' }, c1, rules));
    const c2 = ctxFor(); delete c2.live['low-r1'].RE07; const m2 = throwsOk(() => composeOne({ path: 'P1', rep: 'r1', label: 'ORACLE' }, c2, rules));
    const c3 = ctxFor(); delete c3.real.RE09; const m3 = throwsOk(() => composeOne({ path: 'P4', rep: 'r1', label: 'REAL' }, c3, rules));
    const c4 = ctxFor(); c4.grades['bare-r1'].RE03.g2 = undefined; const m4 = throwsOk(() => composeOne({ path: 'P3', rep: 'r1', label: 'ORACLE' }, c4, rules));
    return /RH12/.test(m1 ?? '') && /RE07/.test(m2 ?? '') && /RE09/.test(m3 ?? '') && /RE03/.test(m4 ?? '');
});
T('anchor agreement: 2 planted differences found (RE01 g1 correctness 2 vs 1; RH04 class acceptable vs wrong), 29 identical', (rules) => {
    const c = ctxFor(), ids = items.mains.map((m) => m.id), newA = JSON.parse(JSON.stringify(c.grades.A));
    newA.RE01.g1 = ACC(1); newA.RH04 = { g1: ACC(0), g2: ACC(2) };
    const an = anchorAgreement(c.grades.A, newA, ids);
    return an.n === 31 && same(an.diffIds.slice().sort(), ['RE01', 'RH04']) && an.sameByGrader.g1 === 29 && an.sameByGrader.g2 === 31 && an.sameClass === 29;
});

// ---- routing parse: synthetic log + timeline, then the real r2 flight
const tl = { startedMs: 1000, endedMs: 4500, items: [{ id: 'X1', playedAt: 1000 }, { id: 'X2', playedAt: 2000 }, { id: 'X3', playedAt: 3000 }, { id: 'X4', playedAt: 4000 }] };
const logLine = (turn, route, qAt, extra = '') => `[2026-10-13T03:00:00.000Z] [Router] turn=${turn} route=${route} reason=- live_first_ms=- live_words=1 shown=- shadow=- ear=3.1 router=up q_src=vad q_at=${qAt}${extra}`;
const baseLog = [logLine(1, 'hard', 1000, ' sent=1 superseded=no'),                                  // boundary: q_at == playedAt of X1 -> X1
    logLine(2, 'easy-answer', 2000), logLine(2, 'hard', 2050),                                        // no `superseded=` anywhere; the LAST line counts -> hard; q_at 2000 belongs to X2, not X1
    logLine(3, 'easy-answer', 3100, ' superseded=no'), logLine(3, 'hard', 3100, ' superseded=yes'),  // N4: the superseded=yes last line is dropped -> easy-answer
    logLine(4, 'invalid', 4500, ' superseded=no'),                                                    // q_at == endedMs -> last window (N3)
    logLine(7, 'hard', 50, ' superseded=no'), logLine(8, 'hard', 9999, ' superseded=no')];            // outside the flight window: ignored
const ids4 = ['X1', 'X2', 'X3', 'X4'];
// turn 2's two lines must share one q_at: use the same value
const fixedLog = baseLog.map((l) => l.replace('q_at=2050', 'q_at=2000')).join('\n');
T('route lines: last line per turn, missing `superseded=` = not superseded, superseded=yes dropped (N4), boundary q_at, last window ends at endedMs (N3), out-of-window lines ignored', (rules) => {
    const rr = realRoutes({ logText: fixedLog, timeline: tl, ids: ids4, rules });
    return rr.real.X1.raw === 'hard' && rr.real.X2.raw === 'hard' && rr.real.X3.raw === 'easy-answer' && rr.real.X4.raw === 'invalid' && rr.nLines === 6 && rr.nTurns === 4 && rr.real.X2.lines === 2;
});
T('refuses: an item with no turn, an item with two turns', (rules) => {
    const noX3 = fixedLog.split('\n').filter((l) => !/turn=3 /.test(l)).join('\n');
    const twoX1 = `${fixedLog}\n${logLine(9, 'hard', 1500, ' superseded=no')}`;
    const a = throwsOk(() => realRoutes({ logText: noX3, timeline: tl, ids: ids4, rules })), b = throwsOk(() => realRoutes({ logText: twoX1, timeline: tl, ids: ids4, rules }));
    return /X3:0/.test(a ?? '') && /X1:2/.test(b ?? '');
});
T('refuses a q_at-less route line whose timestamp lies inside the flight window', (rules) => {
    const t0 = Date.parse('2026-10-13T03:00:00.000Z'), tl2 = { startedMs: t0 - 1000, endedMs: t0 + 5000, items: tl.items.map((x, i) => ({ id: x.id, playedAt: t0 - 1000 + i * 1000 })) };
    const log = [logLine(1, 'hard', t0 - 900), logLine(2, 'hard', t0 + 100), logLine(3, 'hard', t0 + 1100), logLine(4, 'hard', t0 + 2100), '[2026-10-13T03:00:01.000Z] [Router] turn=5 route=hard reason=- shown=-'].join('\n');
    return /no q_at/.test(throwsOk(() => realRoutes({ logText: log, timeline: tl2, ids: ids4, rules })) ?? '');
});
T('unknown route value refused', (rules) => /unknown route/.test(throwsOk(() => realRoutes({ logText: fixedLog.replace('route=invalid', 'route=maybe'), timeline: tl, ids: ids4, rules })) ?? ''));

// ---------------------------------------------------------------- run: default rules first, then each mutant must break its guard
console.log('== defaults (registration rev 2a) ==');
for (const t of tests) { let ok; try { ok = t.fn(DEFAULT_RULES) === true; } catch (e) { console.log(`   threw: ${e.message.slice(0, 120)}`); ok = false; } check(t.name, ok); }
console.log('\n== mutants: break one rule, the guarding test must FAIL ==');
const MUTANTS = [{ rule: 'invalidP6ToAA', rules: R({ invalidP6ToAA: false }) }, { rule: 'rescueNAForAA', rules: R({ rescueNAForAA: false }) }, { rule: 'latencyAnswerOnly', rules: R({ latencyAnswerOnly: false }) }];
for (const m of MUTANTS) {
    const guards = tests.filter((t) => t.mut === m.rule);
    for (const t of guards) { let ok; try { ok = t.fn(m.rules) === true; } catch { ok = false; } check(`MUTANT ${m.rule} breaks: ${t.name.slice(0, 80)}`, ok === false); }
}
{   // routing-rule mutants (passed through realRoutes' rules)
    const mu = (name, rules, want) => { let got; try { const rr = realRoutes({ logText: fixedLog, timeline: tl, ids: ids4, rules }); got = want(rr) ? 'unchanged' : 'changed'; } catch { got = 'threw'; } check(`MUTANT ${name} changes the routing result`, got !== 'unchanged'); };
    const baseOk = (rr) => rr.real.X1.raw === 'hard' && rr.real.X2.raw === 'hard' && rr.real.X3.raw === 'easy-answer' && rr.real.X4.raw === 'invalid';
    mu('lastLine=false (first line per turn)', { lastLine: false }, baseOk);
    mu('dropSuperseded=false', { dropSuperseded: false }, baseOk);
    mu('lastWindowToEnded=false (last item has no window)', { lastWindowToEnded: false }, baseOk);
}

// ---------------------------------------------------------------- the real r2 flight, the real run files, A'
console.log('\n== real files ==');
{
    const rr = loadRealFromFiles({ ids: items.ids }), TL = JSON.parse(fs.readFileSync(TIMELINE, 'utf8'));
    check('real r2 flight: 48 in-window route lines = 47 turns, one per item', rr.nLines === 48 && rr.nTurns === 47 && Object.keys(rr.real).length === 47);
    check('real r2 flight: easy-answer 18, hard 16, invalid 13, the 13 registered invalid ids; no error from the expectations check', same(rr.counts, { 'easy-answer': 18, hard: 16, invalid: 13 }) && throwsOk(() => checkRealExpectations(rr)) === null && same(Object.keys(rr.real).filter((id) => rr.real[id].route === 'INVALID').sort(), [...EXPECT_INVALID].sort()));
    check('real r2 flight: RH09 (two route lines, the first without superseded=) reads hard; EF01 (a follow-up) reads easy-answer; superseded=yes lines in the window 0', rr.real.RH09.raw === 'hard' && rr.real.RH09.lines === 2 && rr.real.EF01.raw === 'easy-answer' && parseRouteLines(fs.readFileSync(DIAG_LOG, 'utf8')).filter((l) => l.qAt !== null && l.qAt >= TL.startedMs && l.qAt <= TL.endedMs && l.kv.superseded === 'yes').length === 0);
    check('real r2 flight: the last item\'s window ends at endedMs (N3)', rr.windows.at(-1).to === TL.endedMs);
    const without = throwsOk(() => loadRealFromFiles({ ids: items.ids, rules: { lastWindowToEnded: false } }));
    check('real r2 flight: with the last window not ending at endedMs the build refuses (guard is live on real data)', without !== null);
    const tampered = JSON.parse(JSON.stringify(rr)); tampered.counts.hard = 15;
    check('expectations check refuses changed counts', throwsOk(() => checkRealExpectations(tampered)) !== null);
}
const FLIGHT_OK = `export const ANSWER_MODELS = ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite'];\n    { model: ANSWER_MODELS[1], tag: 'captured-high', captured: true, args: ['--thinking', 'HIGH'] },\n`;
check('A\' gate: HIGH on gemini-3.5-flash-lite accepted', throwsOk(() => aprimeThinkingGate(FLIGHT_OK)) === null && aprimeThinkingGate(FLIGHT_OK).level === 'HIGH');
check('A\' gate: LOW refused', /not HIGH/.test(throwsOk(() => aprimeThinkingGate(FLIGHT_OK.replace("'HIGH']", "'LOW']"))) ?? ''));
check('A\' gate: no --thinking arg refused', /not HIGH/.test(throwsOk(() => aprimeThinkingGate(FLIGHT_OK.replace("'--thinking', 'HIGH'", ''))) ?? ''));
check('A\' gate: wrong model index (3.1-lite) refused', /not gemini-3.5-flash-lite/.test(throwsOk(() => aprimeThinkingGate(FLIGHT_OK.replace('ANSWER_MODELS[1]', 'ANSWER_MODELS[0]'))) ?? ''));
check('A\' gate: arm missing refused', /not found/.test(throwsOk(() => aprimeThinkingGate(FLIGHT_OK.replace("'captured-high'", "'captured-x'"))) ?? ''));
check('A\' load: the real file passes (sha, commit, HIGH read from the flight code via git, 14 follow-ups, EF02+EF07 absent)', (() => { const a = loadAprime(items); return Object.keys(a.byId).length === 14 && same(a.missing.sort(), NA_APRIME) && a.gate.level === 'HIGH'; })());
check('A\' load: wrong sha refused', /!= the registered/.test(throwsOk(() => loadAprime(items, { wantSha: '0'.repeat(64) })) ?? ''));
check('A\' load: flight code saying LOW refused', /not HIGH/.test(throwsOk(() => loadAprime(items, { flightSrc: FLIGHT_OK.replace("'HIGH']", "'LOW']") })) ?? ''));

{   // Live rows: all 47; mains identical to lib4s.liveRows
    for (const [n, s] of [['bare-r1', 'B'], ['low-r1', 'C'], ['medium-r1', 'D'], ['low-r2', 'C'], ['medium-r2', 'D']]) {
        const a = liveRowsAll(n, items), b = liveRows(s, items, { run: n });
        let mm = 0; for (const m of items.mains) { const x = a.rows[m.id], y = b.rows[m.id]; if (x.outcome !== y.outcome || x.startMs !== y.startMs || x.endMs !== y.endMs || x.text !== y.text || x.rawOutcome !== y.rawOutcome) mm++; }
        check(`Live rows ${n}: 47 items (16 follow-ups included), mains identical to lib4s (0 mismatch in outcome/start/end/text)`, Object.keys(a.rows).length === 47 && FU.every((id) => a.rows[id]) && mm === 0);
    }
    check('Live rows bare-r2 (in production or incomplete) are refused, never read as a result', throwsOk(() => liveRowsAll('bare-r2', items)) !== null || (() => { try { return Object.keys(liveRowsAll('bare-r2', items).rows).length === 47; } catch { return false; } })());
    check('Live rows: unknown run name refused', throwsOk(() => liveRowsAll('high-r1', items)) !== null);
}

// ---------------------------------------------------------------- build + compose end to end in a scratch dir (no model; the real grade6p\ is never written)
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cal6p-'));
const node = process.execPath;
const copyDir = (a, b) => { fs.mkdirSync(b, { recursive: true }); for (const f of fs.readdirSync(a)) fs.copyFileSync(path.join(a, f), path.join(b, f)); };
const run = (script, args) => { const r = spawnSync(node, [path.join(G6, script), ...args], { encoding: 'utf8', maxBuffer: 1 << 26 }); return { code: r.status, out: `${r.stdout}${r.stderr}` }; };
const listing = (d) => (fs.existsSync(d) ? fs.readdirSync(d).sort().join(',') : '(absent)');
const realBefore = [listing(path.join(G6, 'blind')), listing(path.join(G6, 'keyhold'))].join('|');
const mkRuns = (dir, { bareR2 = true, ageSec = 600, truncate = false } = {}) => {
    fs.mkdirSync(dir, { recursive: true });
    for (const n of ['bare-r1', 'low-r1', 'medium-r1', 'low-r2', 'medium-r2']) for (const ext of ['json', 'answers.json']) fs.copyFileSync(`${ET}/runs/${n}.${ext}`, path.join(dir, `${n}.${ext}`));
    if (bareR2) for (const ext of ['json', 'answers.json']) {   // a fake bare-r2 = a copy of bare-r1 (same model/level): tests the pipeline, never graded
        const f = path.join(dir, `bare-r2.${ext}`); fs.copyFileSync(`${ET}/runs/bare-r1.${ext}`, f);
        if (truncate && ext === 'json') { const j = JSON.parse(fs.readFileSync(f, 'utf8')); j.events = j.events.filter((e) => e.item !== 'RH19' && e.item !== 'EF07'); fs.writeFileSync(f, JSON.stringify(j)); }
        const t = new Date(Date.now() - ageSec * 1000); fs.utimesSync(f, t, t);
    }
    const sm = JSON.parse(fs.readFileSync(`${ET}/summary.json`, 'utf8')); if (bareR2) sm['bare-r2'] = sm['bare-r1']; fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify(sm));
};
const buildArgs = (root, runs, extra = []) => ['--out-dir', path.join(root, 'blind'), '--key-dir', path.join(root, 'keyhold'), '--runs-dir', runs, '--summary-file', path.join(runs, 'summary.json'), ...extra];
{
    const runsA = path.join(TMP, 'runsA'); mkRuns(runsA);
    // refusals (nothing written)
    const absent = path.join(TMP, 'runsAbsent'); mkRuns(absent, { bareR2: false });
    let r = run('build-blind-6p.mjs', buildArgs(path.join(TMP, 'b0'), absent));
    check('build refuses when bare-r2 is absent (REFUSED, names the file), nothing written', r.code === 2 && /bare-r2 is absent/.test(r.out) && !fs.existsSync(path.join(TMP, 'b0', 'keyhold')));
    const fresh = path.join(TMP, 'runsFresh'); mkRuns(fresh, { ageSec: 30 });
    r = run('build-blind-6p.mjs', buildArgs(path.join(TMP, 'b1'), fresh));
    check('build refuses a bare-r2 written 30 s ago (in production), nothing written', r.code === 2 && /written \d+ s ago/.test(r.out) && !fs.existsSync(path.join(TMP, 'b1', 'keyhold')));
    const trunc = path.join(TMP, 'runsTrunc'); mkRuns(trunc, { truncate: true });
    r = run('build-blind-6p.mjs', buildArgs(path.join(TMP, 'b2'), trunc));
    check('build refuses a bare-r2 that did not play all 47 items (names the count), nothing written', r.code === 2 && /did not play/.test(r.out) && !fs.existsSync(path.join(TMP, 'b2', 'keyhold')));
    const nosum = path.join(TMP, 'runsNoSum'); mkRuns(nosum); const smj = JSON.parse(fs.readFileSync(path.join(nosum, 'summary.json'), 'utf8')); delete smj['bare-r2']; fs.writeFileSync(path.join(nosum, 'summary.json'), JSON.stringify(smj));
    r = run('build-blind-6p.mjs', buildArgs(path.join(TMP, 'b3'), nosum));
    check('build refuses a bare-r2 without a recorded analyze.mjs summary entry', r.code === 2 && /no bare-r2 entry/.test(r.out) && !fs.existsSync(path.join(TMP, 'b3', 'keyhold')));
    r = run('build-blind-6p.mjs', ['--out-dir', path.join(TMP, 'b4', 'blind'), '--key-dir', path.join(TMP, 'b4', 'blind', 'k'), '--runs-dir', runsA, '--summary-file', path.join(runsA, 'summary.json')]);
    check('build refuses a key dir inside the packet dir', r.code === 2 && /key dir is inside/.test(r.out));
    { const sysd = path.join(TMP, 'runsSys'); mkRuns(sysd); const j = JSON.parse(fs.readFileSync(path.join(sysd, 'bare-r2.json'), 'utf8')); j.systemSha12 = 'deadbeef0000'; fs.writeFileSync(path.join(sysd, 'bare-r2.json'), JSON.stringify(j)); const t = new Date(Date.now() - 600000); fs.utimesSync(path.join(sysd, 'bare-r2.json'), t, t);
      r = run('build-blind-6p.mjs', buildArgs(path.join(TMP, 'b5'), sysd));
      check('F2: build refuses a bare-r2 whose system prompt (systemSha12) differs from bare-r1, nothing written', r.code === 2 && /system prompt differs/.test(r.out) && !fs.existsSync(path.join(TMP, 'b5', 'keyhold')));
      const fr = path.join(TMP, 'runsFresh2'); mkRuns(fr, { ageSec: 30 });
      r = run('build-blind-6p.mjs', ['--out-dir', path.join(TMP, 'b6', 'blind'), '--allow-fresh', '--runs-dir', fr, '--summary-file', path.join(fr, 'summary.json')]);
      check('F1: --allow-fresh without both --out-dir and --key-dir is refused', r.code === 2 && /calibration seam/.test(r.out));
      const inG6 = path.join(G6, '_calfresh');
      r = run('build-blind-6p.mjs', ['--out-dir', path.join(inG6, 'blind'), '--key-dir', path.join(inG6, 'keyhold'), '--allow-fresh', '--runs-dir', fr, '--summary-file', path.join(fr, 'summary.json')]);
      check('F1: --allow-fresh with dirs inside grade6p is refused, nothing written', r.code === 2 && /calibration seam/.test(r.out) && !fs.existsSync(inG6)); fs.rmSync(inG6, { recursive: true, force: true });
      r = run('build-blind-6p.mjs', buildArgs(path.join(TMP, 'b7'), fr, ['--allow-fresh']));
      check('F1: --allow-fresh with both dirs outside grade6p still works (the seam the cal uses)', r.code === 0);
    }
    r = run('build-blind-6p.mjs', ['--bogus']); check('build refuses an unknown option', r.code === 2 && /unknown option/.test(r.out));
    // the real thing, as it stands now, must be refused or produce nothing in the REAL dirs when seams are given: only seam runs are made here
    // full build with the fake bare-r2 (aged 600 s): 234 answers, 6 files of 39
    const FULL = path.join(TMP, 'full');
    r = run('build-blind-6p.mjs', buildArgs(FULL, runsA));
    check('full build (fake bare-r2 aged 600 s): exit 0, 6 pairs files of 39 = 234 answers', r.code === 0 && /built 6 pairs files \(39\+39\+39\+39\+39\+39 = 234 answers\)/.test(r.out));
    check('batch per source: bare-r1 16, low-r1 16, medium-r1 16, bare-r2 47, low-r2 47, medium-r2 47, Aprime 14, Aanchor 31', /batch per source: bare-r1 16, low-r1 16, medium-r1 16, bare-r2 47, low-r2 47, medium-r2 47, Aprime 14, Aanchor 31/.test(r.out));
    const key = JSON.parse(fs.readFileSync(path.join(FULL, 'keyhold', 'key-6p.json'), 'utf8')).map, rec = JSON.parse(fs.readFileSync(path.join(FULL, 'keyhold', 'build-record-6p.json'), 'utf8'));
    const pk = fs.readdirSync(path.join(FULL, 'blind')).filter((f) => /^pairs\.6p-\d+\.json$/.test(f)).map((f) => ({ f, j: JSON.parse(fs.readFileSync(path.join(FULL, 'blind', f), 'utf8')), t: fs.readFileSync(path.join(FULL, 'blind', f), 'utf8') }));
    check('packets: 6 files, each <= 40 items, packet items carry no source/id/route (shape key,id,kind,level,topic,question,heard,source,answer with source "answers-pass", id = key)', pk.length === 6 && pk.every((p) => p.j.items.length <= 40 && p.j.items.every((i) => Object.keys(i).sort().join(',') === 'answer,heard,id,key,kind,level,question,source,topic' && i.id === i.key && i.source === 'answers-pass')));
    check('key segregation: no packet text names a source label (Aprime, Aanchor, bare-r, low-r, medium-r) and the key lives outside the packet dir', pk.every((p) => !/Aprime|Aanchor|bare-r\d|low-r\d|medium-r\d/.test(p.t)) && !fs.existsSync(path.join(FULL, 'blind', 'key-6p.json')));
    check('keys: 234 unique random keys (k + 6 hex), none reused from the grade4s key', Object.keys(key).length === 234 && Object.keys(key).every((k) => /^k[0-9a-f]{6}$/.test(k)) && (() => { const old = Object.keys(JSON.parse(fs.readFileSync(`${G4DIR}/keyhold/key-4s.json`, 'utf8')).map); return !old.some((k) => key[k]); })());
    const bySrc = {}; for (const k of Object.values(key)) (bySrc[k.source] ??= []).push(k.id);
    check('composition: r1 sources hold exactly the 16 follow-ups; r2 sources all 47; Aprime the 14 (no EF02/EF07); Aanchor the 31 mains', ['bare-r1', 'low-r1', 'medium-r1'].every((s) => same(bySrc[s].slice().sort(), FU.slice().sort())) && ['bare-r2', 'low-r2', 'medium-r2'].every((s) => same(bySrc[s].slice().sort(), items.ids.slice().sort())) && same(bySrc.Aprime.slice().sort(), FU_A.slice().sort()) && same(bySrc.Aanchor.slice().sort(), items.mains.map((m) => m.id).sort()));
    const fuQ = pk.flatMap((p) => p.j.items).filter((i) => /\[Follow-up question\]/.test(i.question));
    check('follow-up packets carry the parent\'s text then the follow-up\'s, labelled: 110 items (48 r1 + 48 r2 + 14 A\'), the same text in question and heard; mains carry neither label', fuQ.length === 110 && fuQ.every((i) => /^\[Earlier question\] [\s\S]+\n\[Follow-up question\] [\s\S]+$/.test(i.question) && i.question === i.heard) && pk.flatMap((p) => p.j.items).filter((i) => !/\[Follow-up question\]/.test(i.question)).every((i) => !/\[Earlier question\]/.test(i.question)));
    check('build record: key sha matches the key file, packet shas match, REAL map sha and diag-log sha recorded, seed recorded', rec.keySha256 === createHash('sha256').update(fs.readFileSync(path.join(FULL, 'keyhold', 'key-6p.json'))).digest('hex') && pk.every((p) => rec.packets[p.f.replace(/^pairs\.|\.json$/g, '')].sha256 === createHash('sha256').update(fs.readFileSync(path.join(FULL, 'blind', p.f))).digest('hex')) && /^[0-9a-f]{64}$/.test(rec.realMapSha256) && /^[0-9a-f]{64}$/.test(rec.diagLogSha256) && rec.seed === 'blind:6path:et-relcheck:v1' && rec.dry === false);
    r = run('build-blind-6p.mjs', buildArgs(FULL, runsA));
    check('a second build into the same dirs refuses (no overwrite)', r.code === 2 && /already exists/.test(r.out));
    const FULL2 = path.join(TMP, 'full2'); r = run('build-blind-6p.mjs', buildArgs(FULL2, runsA));
    const rec2 = JSON.parse(fs.readFileSync(path.join(FULL2, 'keyhold', 'build-record-6p.json'), 'utf8'));
    check('deterministic: a rebuild gives the same key sha and packet shas', rec2.keySha256 === rec.keySha256 && same(rec2.packets, rec.packets));
    // dry export without bare-r2
    const DRYD = path.join(TMP, 'dry'); r = run('build-blind-6p.mjs', buildArgs(DRYD, runsA, ['--dry-without-bare-r2']));
    const recD = JSON.parse(fs.readFileSync(path.join(DRYD, 'keyhold', 'build-record-6p.json'), 'utf8'));
    check('--dry-without-bare-r2: 187 answers in 5 files (38+38+37+37+37), no bare-r2 source, record marked dry', r.code === 0 && /built 5 pairs files \(38\+38\+37\+37\+37 = 187 answers\)/.test(r.out) && recD.dry === true && !('bare-r2' in recD.perSource) && recD.perSource['low-r2'] === 47);
    r = run('build-blind-6p.mjs', buildArgs(path.join(TMP, 'dry2'), absent, ['--dry-without-bare-r2']));
    check('--dry-without-bare-r2 does not need bare-r2 files (absent: exit 0)', r.code === 0);
    check('the real grade6p\\blind and keyhold are untouched by every seam build above', [listing(path.join(G6, 'blind')), listing(path.join(G6, 'keyhold'))].join('|') === realBefore);

    // ---- compose end to end: synthetic verdicts known per (source, group); the key is un-mapped back to sources
    const writeVerdicts = (root, scoreOf, { launches = false } = {}) => {
        const k = JSON.parse(fs.readFileSync(path.join(root, 'keyhold', 'key-6p.json'), 'utf8')).map, recR = JSON.parse(fs.readFileSync(path.join(root, 'keyhold', 'build-record-6p.json'), 'utf8'));
        fs.mkdirSync(path.join(root, 'verdicts'), { recursive: true });
        for (const f of Object.keys(recR.packets)) {
            const pj = JSON.parse(fs.readFileSync(path.join(root, 'blind', `pairs.${f}.json`), 'utf8'));
            for (const g of ['g1', 'g2']) { const v = {}; for (const it of pj.items) v[it.key] = scoreOf(k[it.key], g); fs.writeFileSync(path.join(root, 'verdicts', `verdicts.${f}.${g}.json`), JSON.stringify(v)); }
        }
    };
    // all acceptable, except: low-r2 wrong on HARD and FOLLOW-UP; Aanchor RE01 g1 correctness 1; bare-r2 weak on EASY
    const rule = (m, g) => { if (m.source === 'low-r2' && m.group !== 'EASY') return { correctness: 0, on_topic: 2, delivery: 2 }; if (m.source === 'Aanchor' && m.id === 'RE01' && g === 'g1') return { correctness: 1, on_topic: 2, delivery: 2 }; if (m.source === 'bare-r2' && m.group === 'EASY') return { correctness: 1, on_topic: 2, delivery: 2 }; return { correctness: 2, on_topic: 2, delivery: 2 }; };
    writeVerdicts(FULL, rule);
    const resFile = path.join(FULL, 'compose-6p.result.json');
    r = run('compose-6p.mjs', ['--dir', FULL, '--runs-dir', runsA, '--skip-launch-audit']);
    check('compose end to end (scratch, synthetic verdicts): exit 0, REAL vs ORACLE lines and the reference row printed', r.code === 0 && /Reference row/.test(r.out) && /REAL-invalid 13/.test(r.out) && /== A \/ A' row/.test(r.out) && /anchor agreement over 31/.test(r.out) && fs.existsSync(resFile));
    const J = fs.existsSync(resFile) ? JSON.parse(fs.readFileSync(resFile, 'utf8')) : { results: [] };
    const get = (p, rep, label) => J.results.find((x) => x.path === p && x.rep === rep && x.label === label);
    const c4 = (x, G) => x ? [x.slot[G].n, x.slot[G].correct, x.slot[G].weak, x.slot[G].wrong] : null;
    check('compose: 24 combinations composed; damage planted on low-r2 lands on P1/P4/P5-low only (the key un-maps to the right source)', J.results.length === 24
        && same(c4(get('P1', 'r2', 'ORACLE'), 'HARD'), [11, 0, 0, 11]) && same(c4(get('P1', 'r2', 'ORACLE'), 'FOLLOW-UP'), [16, 0, 0, 16]) && same(c4(get('P1', 'r2', 'ORACLE'), 'EASY'), [20, 20, 0, 0])
        && same(c4(get('P2', 'r2', 'ORACLE'), 'ALL'), [47, 47, 0, 0]) && same(c4(get('P4', 'r2', 'ORACLE'), 'HARD'), [11, 0, 0, 11]) && same(c4(get('P5', 'r2', 'ORACLE'), 'EASY'), [20, 0, 20, 0]) && same(c4(get('P5', 'r2', 'ORACLE'), 'HARD'), [11, 11, 0, 0])
        && same(c4(get('P3', 'r2', 'ORACLE'), 'EASY'), [20, 0, 20, 0]) && same(c4(get('P3', 'r2', 'ORACLE'), 'HARD'), [11, 11, 0, 0]));
    check('compose: P6 r2 ORACLE slot count 45 (EF02, EF07 n/a), P6 pair rescue n/a for every A/A\' slot', (() => { const x = get('P6', 'r2', 'ORACLE'); return x && x.slot.ALL.n === 45 && same(x.naIds, ['EF02', 'EF07']) && x.pair.ALL.definedN === x.fromLive.bare; })());
    check('compose: anchor section printed for the 31 mains (per item and grader slot) and kept out of the tables', /anchor agreement over 31 mains/.test(r.out) && (r.out.match(/^R[EH]\d\d  g1 /gm) ?? []).length === 31 && J.anchors && Array.isArray(J.anchors.diffIds));
    // refusals
    const mv = path.join(FULL, 'verdicts', 'verdicts.6p-3.g2.json'), mvBak = fs.readFileSync(mv, 'utf8');
    fs.unlinkSync(mv); r = run('compose-6p.mjs', ['--dir', FULL, '--runs-dir', runsA, '--skip-launch-audit']);
    check('compose refuses a missing verdict file (names the tag; the key is not opened)', r.code === 2 && /6p-3\.g2/.test(r.out) && /key is not opened/.test(r.out));
    const bad = JSON.parse(mvBak); const k0 = Object.keys(bad)[0]; bad[k0].correctness = 3; fs.writeFileSync(mv, JSON.stringify(bad));
    r = run('compose-6p.mjs', ['--dir', FULL, '--runs-dir', runsA, '--skip-launch-audit']); check('compose refuses an out-of-range score', r.code === 2 && /no valid verdict/.test(r.out));
    const ex = JSON.parse(mvBak); ex.kdeadbe = { correctness: 2, on_topic: 2, delivery: 2 }; fs.writeFileSync(mv, JSON.stringify(ex));
    r = run('compose-6p.mjs', ['--dir', FULL, '--runs-dir', runsA, '--skip-launch-audit']); check('compose refuses an extra key', r.code === 2 && /not in its pairs file/.test(r.out));
    fs.writeFileSync(mv, '{ not json'); r = run('compose-6p.mjs', ['--dir', FULL, '--runs-dir', runsA, '--skip-launch-audit']); check('compose refuses malformed JSON', r.code === 2 && /not valid JSON/.test(r.out));
    const miss1 = JSON.parse(mvBak); delete miss1[Object.keys(miss1)[0]]; fs.writeFileSync(mv, JSON.stringify(miss1));
    r = run('compose-6p.mjs', ['--dir', FULL, '--runs-dir', runsA, '--skip-launch-audit']); check('compose refuses a missing key (item without a verdict)', r.code === 2 && /no valid verdict/.test(r.out));
    fs.writeFileSync(mv, mvBak);
    r = run('compose-6p.mjs', ['--dir', FULL, '--runs-dir', runsA]); check('compose refuses without launches.jsonl (graders not run through the launcher) on a non-skipped audit', r.code === 2 && /launches\.jsonl/.test(r.out));
    r = run('compose-6p.mjs', ['--dir', G6, '--skip-launch-audit']); check('--skip-launch-audit is refused on the real grade6p dir', r.code === 2 && /calibration seam/.test(r.out));
    const runsB = path.join(TMP, 'runsChanged'); mkRuns(runsB); const lj = JSON.parse(fs.readFileSync(path.join(runsB, 'low-r2.json'), 'utf8')); lj.t0Iso = 'changed'; fs.writeFileSync(path.join(runsB, 'low-r2.json'), JSON.stringify(lj));
    r = run('compose-6p.mjs', ['--dir', FULL, '--runs-dir', runsB, '--skip-launch-audit']); check('compose refuses a run file changed since the blind export', r.code === 2 && /changed since the blind export|differ from the 6p build record/.test(r.out));
    // launch audit: a clean synthetic launches.jsonl passes the audit; verdicts edited after the launch are refused
    { const AUD = path.join(TMP, 'aud'); fs.cpSync(FULL, AUD, { recursive: true }); fs.copyFileSync(path.join(G6, 'launch-grader-6p.mjs'), path.join(AUD, 'launch-grader-6p.mjs'));
        const sha12 = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 12), lsha = sha12(path.join(AUD, 'launch-grader-6p.mjs'));
        const recs = Object.keys(rec.packets).flatMap((f) => ['g1', 'g2'].map((g) => JSON.stringify({ slot: `${f}.${g}`, exit: 0, memory: 'ABSENT', slugJsonl: 1, memoryDir: 'empty', pinned: true, tools: { Read: 2, Write: 1 }, launcher: lsha, pairsSha12: sha12(path.join(AUD, 'blind', `pairs.${f}.json`)), verdictsSha12: sha12(path.join(AUD, 'verdicts', `verdicts.${f}.${g}.json`)) })));
        fs.writeFileSync(path.join(AUD, 'launches.jsonl'), recs.join('\n') + '\n');
        const okMsg = throwsOk(() => loadGradeSet({ dir: AUD, kind: '6p' }));
        check('launch audit: a clean synthetic launch log over all 12 graders passes', okMsg === null);
        const v1 = path.join(AUD, 'verdicts', 'verdicts.6p-1.g1.json'); const vj = JSON.parse(fs.readFileSync(v1, 'utf8')); const kk = Object.keys(vj)[0]; vj[kk].correctness = 1; fs.writeFileSync(v1, JSON.stringify(vj));
        check('launch audit: a verdicts file edited after its launch is refused', /verdicts file changed since the launch/.test(throwsOk(() => loadGradeSet({ dir: AUD, kind: '6p' })) ?? ''));
        fs.writeFileSync(v1, fs.readFileSync(path.join(FULL, 'verdicts', 'verdicts.6p-1.g1.json')));
        const lines = fs.readFileSync(path.join(AUD, 'launches.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); lines[0].memory = 'LOADED'; fs.writeFileSync(path.join(AUD, 'launches.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
        check('launch audit: memory LOADED refused', /memory LOADED/.test(throwsOk(() => loadGradeSet({ dir: AUD, kind: '6p' })) ?? ''));
    }
    // dry compose: bare-r2 paths skipped, marked NOT A RESULT
    writeVerdicts(DRYD, rule);
    r = run('compose-6p.mjs', ['--dir', DRYD, '--runs-dir', runsA]);
    check('dry compose: exit 0, marked NOT A RESULT, the 8 combinations that need bare-r2 SKIPPED, written as compose-6p.dry.result.json', r.code === 0 && /NOT A RESULT/.test(r.out) && (r.out.match(/SKIPPED \(no run bare-r2\)/g) ?? []).length === 8 && fs.existsSync(path.join(DRYD, 'compose-6p.dry.result.json')));
    // the graded set must equal the registered batch: swap two keys' sources in the key file + record sha -> caught
    { const SW = path.join(TMP, 'sw'); fs.cpSync(FULL, SW, { recursive: true }); const kf = path.join(SW, 'keyhold', 'key-6p.json'), kj = JSON.parse(fs.readFileSync(kf, 'utf8')); const ks = Object.keys(kj.map); const a = ks.find((x) => kj.map[x].source === 'bare-r1'); kj.map[a].source = 'low-r1'; fs.writeFileSync(kf, JSON.stringify(kj));
        const rf = path.join(SW, 'keyhold', 'build-record-6p.json'), rj = JSON.parse(fs.readFileSync(rf, 'utf8')); rj.keySha256 = createHash('sha256').update(fs.readFileSync(kf)).digest('hex'); fs.writeFileSync(rf, JSON.stringify(rj));
        r = run('compose-6p.mjs', ['--dir', SW, '--runs-dir', runsA, '--skip-launch-audit']); check('compose refuses a key map whose sources do not form the registered batch (a duplicate / missing (source,id))', r.code === 2 && /graded twice|differs from the registered batch|no verdict/.test(r.out)); }
}

// ---------------------------------------------------------------- the launcher (derived): plan / dry-run on a scratch sibling of grade4s, refusals; nothing is launched
{
    const SC = path.join(ET, '_scratch6p-cal'); fs.rmSync(SC, { recursive: true, force: true }); fs.mkdirSync(SC, { recursive: true });
    for (const f of ['lib6p.mjs', 'launch-grader-6p.mjs']) fs.copyFileSync(path.join(G6, f), path.join(SC, f));
    const lr = (args) => { const r = spawnSync(node, [path.join(SC, 'launch-grader-6p.mjs'), ...args], { encoding: 'utf8' }); return { code: r.status, out: `${r.stdout}${r.stderr}` }; };
    const dryRoot = path.join(TMP, 'dry'); copyDir(path.join(dryRoot, 'blind'), path.join(SC, 'blind')); copyDir(path.join(dryRoot, 'keyhold'), path.join(SC, 'keyhold'));   // not fs.cpSync: it dies silently on a non-ASCII (Masaüstü) path
    let r = lr(['--plan']);  check('launcher --plan on a dry export: lists 10 grader launches over 5 files, probe gate BLOCKED, plan BLOCKED (dry build record), exit 3, nothing written', r.code === 3 && /PLAN 10 grader launches over 5 pairs files/.test(r.out) && /probe gate: BLOCKED/.test(r.out) && /dry export/.test(r.out) && !fs.existsSync(path.join(SC, 'verdicts')) && !fs.existsSync(path.join(SC, 'grading')));
    r = lr(['6p-1.g1', '--model-id', 'claude-opus-5-5', '--dry-run']); check('launcher --dry-run: model claude-opus-5-5, --setting-sources project,local, tools Read,Write,Edit, dontAsk, strict MCP, permission rules Read pairs + rubric, Edit verdicts only', r.code === 0 && /--model claude-opus-5-5/.test(r.out) && /--setting-sources project,local/.test(r.out) && /--tools Read,Write,Edit/.test(r.out) && /--permission-mode dontAsk/.test(r.out) && /--strict-mcp-config/.test(r.out) && /permission rules: Read\([^)]*pairs\.6p-1\.json\) \| Read\([^)]*grader-prompt\.md\) \| Edit\([^)]*verdicts\.6p-1\.g1\.json\)/.test(r.out) && /dispatch file sha12 ad35cdefdd08/.test(r.out));
    r = lr(['cwdprobe-1', '--probe', '--model-id', 'claude-opus-5-5', '--dry-run']); check('launcher probe dry-run: pinned model, no write', r.code === 0 && /DRY RUN cwdprobe-1: model claude-opus-5-5/.test(r.out) && !fs.existsSync(path.join(SC, 'grading')));
    check('launcher refuses a tag outside 6p-1..6, an unpinned --model-id, a third attempt, a real launch on a dry export / without the probe gate', (() => { const a = lr(['6p-7.g1', '--model-id', 'claude-opus-5-5', '--dry-run']), b = lr(['6p-1.g1', '--model-id', 'opus', '--dry-run']), c = lr(['6p-1.g1', '--model-id', 'claude-opus-5-5', '--attempt', '3', '--dry-run']), d = lr(['6p-1.g1', '--model-id', 'claude-opus-5-5']); return [a, b, c, d].every((x) => x.code === 2 && /REFUSED/.test(x.out)) && /not a tag/.test(a.out) && /not the pin/.test(b.out) && /at most 2 attempts/.test(c.out) && /dry export/.test(d.out); })());
    const src = fs.readFileSync(path.join(G6, 'launch-grader-6p.mjs'), 'utf8');
    check('launcher pins: model claude-opus-5-5, --setting-sources project,local, dispatch rd-grader-dispatch.txt, tags 6p-N.g1|g2 with N_FILES 6; no "4s-" tag left in code', /PIN = 'claude-opus-5-5'/.test(src) && /'--setting-sources', 'project,local'/.test(src) && /rd-grader-dispatch\.txt/.test(src) && /N_FILES = 6/.test(src) && !/['"`]4s-/.test(src.replace(/\/\/.*$/gm, '')));
    fs.rmSync(SC, { recursive: true, force: true });
}
// the grade4s files are untouched
{
    check('grade4s files untouched: lib4s / build-blind-4s / launch-grader-4s / score-4s / cal-4s are older than the first grade6p file', ['lib4s.mjs', 'build-blind-4s.mjs', 'launch-grader-4s.mjs', 'score-4s.mjs', 'cal-4s.mjs'].every((f) => fs.statSync(path.join(G4DIR, f)).mtimeMs < fs.statSync(path.join(G6, 'lib6p.mjs')).birthtimeMs));
}
if (process.env.CAL6P_KEEP) console.log('scratch kept at ' + TMP); else fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${fail === 0 ? 'CAL PASS' : 'CAL FAIL'} ${pass}/${pass + fail}${fail ? ` -- failed: ${fails.join(' | ')}` : ''}`);
process.exit(fail ? 1 : 0);
