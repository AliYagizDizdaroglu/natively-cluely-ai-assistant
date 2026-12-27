// af (plan rev 2a section 4): the pre-registered LIVE bars and guards of S5 as PURE functions (no files, no network).
// rows[arm][id] = { cls: EASY|HARD|LATE|NONE, garbled, words, startMs, endMs, route: roster key EASY|HARD, text? };  grades[arm][id] = [g1, g2] for every EASY-routed answer that was graded.
//  Scored set S = roster-EASY items routed EASY in BOTH arms (<= 20).
//  BARS: LB1 0 new wrong (an L1 EASY-routed answer graded wrong that is not wrong in B0 - L1-only EASY items included);  LB2 acceptable L1 >= B0 - 2 over S;  LB3 words p50 L1 <= 0.85 x B0 over S;
//        LB4 start p50 (first output text from clipEnd) L1 <= B0 + 300 ms over S.
//  GUARDS: LG5 0 garbled tokens in L1 (all 47 turns);  LG6 L1 HARD routed EASY <= 6 of 27 (the worst B0 drift seen).
//  VERDICT (plan section 5): FAIL = LB1, LB2, LB4 or a guard misses; INCONCLUSIVE = only LB3 misses; PASS = all hold. VOID (integrity) is the scorer's.
import { median, pctile } from '../bench/common.mjs';
import { classify } from '../bench/bars.mjs';

export const LV = { LB2_SLACK: 2, LB3_RATIO: 0.85, LB4_MS: 300, LG6_MAX: 6 };
const result = (id, kind, pass, detail) => ({ id, kind, pass, detail });
export const scoredSet = (rows) => Object.keys(rows.B0).filter((id) => rows.B0[id].route === 'EASY' && rows.B0[id].cls === 'EASY' && rows.L1[id]?.cls === 'EASY');
export const easyRouted = (rows, arm) => Object.keys(rows[arm]).filter((id) => rows[arm][id].cls === 'EASY');

export function liveBars(rows, grades) {
    const S = scoredSet(rows);
    const verdict = (arm, id) => (grades[arm]?.[id] ? classify(grades[arm][id]) : null);
    const missing = [...new Set(['B0', 'L1'].flatMap((a) => easyRouted(rows, a).filter((id) => !grades[a]?.[id]).map((id) => `${a}:${id}`)))];
    const newWrong = easyRouted(rows, 'L1').filter((id) => verdict('L1', id) === 'wrong' && verdict('B0', id) !== 'wrong');
    const wrongC = easyRouted(rows, 'B0').filter((id) => verdict('B0', id) === 'wrong');
    const wrongL = easyRouted(rows, 'L1').filter((id) => verdict('L1', id) === 'wrong');
    const accN = (arm) => S.filter((id) => verdict(arm, id) === 'acceptable').length;
    const wB = median(S.map((id) => rows.B0[id].words)), wL = median(S.map((id) => rows.L1[id].words));
    const sB = median(S.map((id) => rows.B0[id].startMs)), sL = median(S.map((id) => rows.L1[id].startMs));
    const garbledL = Object.keys(rows.L1).filter((id) => rows.L1[id].garbled);
    const hardEasyL = Object.keys(rows.L1).filter((id) => rows.L1[id].route === 'HARD' && rows.L1[id].cls === 'EASY');
    const nHard = Object.keys(rows.L1).filter((id) => rows.L1[id].route === 'HARD').length;
    return {
        S, missing,
        bars: [
            result('LB1', 'bar', missing.length === 0 && newWrong.length === 0, `new wrong ids [${newWrong}] (wrong B0 [${wrongC}] L1 [${wrongL}]); ungraded EASY-routed answers [${missing}]`),
            result('LB2', 'bar', S.length > 0 && accN('L1') >= accN('B0') - LV.LB2_SLACK, `acceptable over S (n ${S.length}): B0 ${accN('B0')} L1 ${accN('L1')} (need L1 >= B0 - ${LV.LB2_SLACK})`),
            result('LB3', 'bar', S.length > 0 && wL <= LV.LB3_RATIO * wB, `words p50 over S: B0 ${wB} L1 ${wL} (need L1 <= ${LV.LB3_RATIO} x B0 = ${(LV.LB3_RATIO * wB).toFixed(2)}); p90 B0 ${pctile(S.map((id) => rows.B0[id].words), 0.9)} L1 ${pctile(S.map((id) => rows.L1[id].words), 0.9)} (reported)`),
            result('LB4', 'bar', S.length > 0 && sL <= sB + LV.LB4_MS, `start p50 over S (ms from clipEnd): B0 ${sB} L1 ${sL} (need L1 <= B0 + ${LV.LB4_MS}); p90 B0 ${pctile(S.map((id) => rows.B0[id].startMs), 0.9)} L1 ${pctile(S.map((id) => rows.L1[id].startMs), 0.9)} (reported)`),
            result('LG5', 'guard', garbledL.length === 0, `garbled tokens in L1 [${garbledL}] (need none)`),
            result('LG6', 'guard', hardEasyL.length <= LV.LG6_MAX, `L1 HARD routed EASY ${hardEasyL.length} of ${nHard} (max ${LV.LG6_MAX}) [${hardEasyL}]`),
        ],
    };
}
export function verdictOf(bars) {
    const miss = bars.filter((b) => !b.pass).map((b) => b.id);
    if (miss.some((id) => id !== 'LB3')) return { verdict: 'FAIL', miss };
    return { verdict: miss.length ? 'INCONCLUSIVE' : 'PASS', miss };
}
