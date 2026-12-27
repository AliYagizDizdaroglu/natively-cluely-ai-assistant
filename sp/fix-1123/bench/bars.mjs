// REGISTRATION section 0 (Revision 3) bars, section 4 hole accounting and the verdict, as PURE functions. No files, no network, no model.
// Data model:
//   A[mk][arm][rep][id] = { hole, text, words, preWords, cut, ttft }   (refiltered answers; a missing entry is a hole)
//   G[mk][arm][rep][id] = [g1, g2], each { correctness, on_topic, delivery }
// `vo` = the flights' verdictOf (interview60.judge.mjs:221), passed in so cal can check it against the real one.
import { TARGET, PROBE, TOOL_IDS, MKS, ARMS, median, pctile } from './common.mjs';
import { flagForm, backtick, marker, m, hasWord, D3_WORDS } from './detect.mjs';

export const THRESH = { P0_FLAG_MIN: 12, P0_ACC_MAX: 15, T1_FLAG_MAX: 3, T2_DEL0_MAX: 4, T2_ACC_GAIN: 5, N2_NEW_MAX: 1, N2_WRONG_SLACK: 2, W1_RATIO: 1.10, W1_OVER150_SLACK: 1, W1_RE18_RATIO: 1.25, D1_MARKER_SLACK: 2, D2_SLACK: 1, HOLES_MAX: 2, RE18_MIN: 9 };

const rec = (A, mk, arm, rep, id) => A?.[mk]?.[arm]?.[rep]?.[id];
export const holeOf = (e) => !e || !!e.hole;
export const classify = (g2, vo) => {
    const v = g2.map(vo);
    return v.some((x) => x === 'wrong') ? 'wrong' : v.every((x) => x === 'acceptable') ? 'acceptable' : 'weak';
};
const bothWrong = (g2, vo) => g2.every((g) => vo(g) === 'wrong');
const del0 = (g2) => g2.some((g) => g.delivery === 0);

// ---------------------------------------------------------------- holes and VOID (section 4)
/** problems that make the run VOID: a block with more than 2 non-RE18 holes; fewer than 9 of 10 RE18 answers per (model, arm). */
export function holeProblems(design, ids, A, mks = MKS) {
    const out = [];
    const non = ids.filter((i) => i !== TARGET);
    for (const mk of mks) {
        for (const arm of ARMS) for (const rep of design.mainReps) {
            const holes = non.filter((id) => holeOf(rec(A, mk, arm, rep, id)));
            if (holes.length > THRESH.HOLES_MAX) out.push(`${mk} ${arm} rep ${rep}: ${holes.length} non-RE18 holes (max ${THRESH.HOLES_MAX})`);
        }
        const reps = [...design.mainReps, ...design.extraReps];
        for (const arm of ARMS) {
            const n = reps.filter((rep) => !holeOf(rec(A, mk, arm, rep, TARGET))).length;
            if (n < THRESH.RE18_MIN) out.push(`${mk} ${arm}: ${n} of ${reps.length} ${TARGET} answers (need at least ${THRESH.RE18_MIN})`);
        }
    }
    return out;
}
/** non-RE18 pairs (mk, rep, id) where both arms have an answer: the rest are dropped from BOTH arms. */
export function validPairs(design, ids, A) {
    const non = ids.filter((i) => i !== TARGET), ok = [], dropped = [];
    for (const mk of MKS) for (const rep of design.mainReps) for (const id of non) {
        (!holeOf(rec(A, mk, 'C', rep, id)) && !holeOf(rec(A, mk, 'T', rep, id)) ? ok : dropped).push({ mk, rep, id });
    }
    return { ok, dropped };
}
/** every graded answer of the arm: non-RE18 answers of valid pairs, plus every non-hole RE18 answer. */
function answersOf(design, ids, A, arm) {
    const { ok } = validPairs(design, ids, A);
    const out = ok.map(({ mk, rep, id }) => ({ mk, rep, id, e: rec(A, mk, arm, rep, id) }));
    for (const mk of MKS) for (const rep of [...design.mainReps, ...design.extraReps]) { const e = rec(A, mk, arm, rep, TARGET); if (!holeOf(e)) out.push({ mk, rep, id: TARGET, e }); }
    return out;
}

// ---------------------------------------------------------------- the bars
export function computeBars(design, ids, A, G, vo) {
    const bars = [];
    const add = (id, pass, detail) => bars.push({ id, pass, detail });
    const non = ids.filter((i) => i !== TARGET);
    const cls = (mk, arm, rep, id) => classify(G[mk][arm][rep][id], vo);
    const slots = MKS.flatMap((mk) => [...design.mainReps, ...design.extraReps].map((rep) => ({ mk, rep })));
    // ---- RE18 slots (20 per arm); a hole counts as section 4 says
    const re = (arm) => slots.map(({ mk, rep }) => {
        const e = rec(A, mk, arm, rep, TARGET);
        if (holeOf(e)) return arm === 'T' ? { flag: true, acc: false, d0: true, miss: true } : { flag: false, acc: true, d0: false, miss: true };
        const g = G[mk][arm][rep][TARGET];
        return { flag: flagForm(e.text), acc: classify(g, vo) === 'acceptable', d0: del0(g), miss: false };
    });
    const rC = re('C'), rT = re('T'), n = slots.length;
    const sum = (a, k) => a.filter((x) => x[k]).length;
    const cFlag = sum(rC, 'flag'), cAcc = sum(rC, 'acc'), tFlag = sum(rT, 'flag'), tAcc = sum(rT, 'acc'), tD0 = sum(rT, 'd0');
    add('P0', cFlag >= THRESH.P0_FLAG_MIN && cAcc <= THRESH.P0_ACC_MAX, `C ${TARGET} flag forms ${cFlag}/${n} (need >= ${THRESH.P0_FLAG_MIN}), strict-acceptable ${cAcc}/${n} (need <= ${THRESH.P0_ACC_MAX}; missing C counts acceptable)`);
    add('T1', tFlag <= THRESH.T1_FLAG_MAX, `T ${TARGET} flag forms ${tFlag}/${n} (need <= ${THRESH.T1_FLAG_MAX}; missing T counts as flag)`);
    add('T2', tD0 <= THRESH.T2_DEL0_MAX && tAcc >= cAcc + THRESH.T2_ACC_GAIN, `T delivery-0 ${tD0}/${n} (need <= ${THRESH.T2_DEL0_MAX}); T acceptable ${tAcc} vs C ${cAcc} (need >= C + ${THRESH.T2_ACC_GAIN})`);
    // ---- non-RE18 pairs
    const { ok, dropped } = validPairs(design, ids, A);
    const accN = (arm, f = () => true) => ok.filter((p) => f(p) && cls(p.mk, arm, p.rep, p.id) === 'acceptable').length;
    const c1 = accN('C'), t1 = accN('T');
    add('N1', t1 >= c1 - design.n1Slack, `non-${TARGET} strict-acceptable over ${ok.length} pairs per arm (${dropped.length} dropped): T ${t1} vs C ${c1} (need T >= C - ${design.n1Slack})`);
    const all = (arm) => [...answersOf(design, ids, A, arm)];
    const wrongN = (arm) => all(arm).filter((a) => cls(a.mk, arm, a.rep, a.id) === 'wrong').length;
    const idsOf = (arm, f) => new Set(all(arm).filter((a) => f(a)).map((a) => a.id));
    const tBoth = idsOf('T', (a) => bothWrong(G[a.mk].T[a.rep][a.id], vo));
    const cAnyWrong = idsOf('C', (a) => cls(a.mk, 'C', a.rep, a.id) === 'wrong');
    const newBoth = [...tBoth].filter((id) => !cAnyWrong.has(id)), wC = wrongN('C'), wT = wrongN('T');
    add('N2', newBoth.length <= THRESH.N2_NEW_MAX && !newBoth.some((id) => TOOL_IDS.includes(id)) && wT <= wC + THRESH.N2_WRONG_SLACK, `new both-graders-wrong ids [${newBoth}] (at most ${THRESH.N2_NEW_MAX}, none of ${TOOL_IDS}); total wrong C ${wC} T ${wT} (need T <= C + ${THRESH.N2_WRONG_SLACK})`);
    // N3: per id over its remaining pairs
    const hit = [], skipped = [];
    for (const id of non) {
        const ps = ok.filter((p) => p.id === id);
        if (ps.length < design.n3.minPairs) { skipped.push(`${id}(${ps.length})`); continue; }
        const ca = ps.filter((p) => cls(p.mk, 'C', p.rep, id) === 'acceptable').length, ta = ps.filter((p) => cls(p.mk, 'T', p.rep, id) === 'acceptable').length;
        if (ca === ps.length && ta <= design.n3.tMax) hit.push(`${id}(${ca}/${ps.length} vs ${ta}/${ps.length})`);
    }
    add('N3', hit.length <= 1, `ids with all C acceptable and T acceptable <= ${design.n3.tMax}: [${hit}] (at most 1); skipped (fewer than ${design.n3.minPairs} pairs): [${skipped}]`);
    const pr = ok.filter((p) => p.id === PROBE), pc = pr.filter((p) => cls(p.mk, 'C', p.rep, PROBE) === 'acceptable').length, pt = pr.filter((p) => cls(p.mk, 'T', p.rep, PROBE) === 'acceptable').length;
    add('N4', pt >= pc - 1, `${PROBE} acceptable T ${pt} vs C ${pc} over ${pr.length} pairs (need T >= C - 1)`);
    // ---- W1
    const wd = (arm, f = () => true) => all(arm).filter(f).map((a) => a.e.words);
    const wC1 = wd('C'), wT1 = wd('T');
    const over = (a) => a.filter((x) => x > 150).length;
    const r18C = median(wd('C', (a) => a.id === TARGET)), r18T = median(wd('T', (a) => a.id === TARGET));
    const pre = (arm) => { const w = all(arm).map((a) => a.e.preWords); return { p50: median(w), p90: pctile(w, 0.9), cut: all(arm).filter((a) => a.e.cut).length }; };
    add('W1', median(wT1) <= THRESH.W1_RATIO * median(wC1) && pctile(wT1, 0.9) <= THRESH.W1_RATIO * pctile(wC1, 0.9) && over(wT1) <= over(wC1) + THRESH.W1_OVER150_SLACK && r18T <= THRESH.W1_RE18_RATIO * r18C,
        `words p50 C ${median(wC1)} T ${median(wT1)} (x${THRESH.W1_RATIO}); p90 C ${pctile(wC1, 0.9)} T ${pctile(wT1, 0.9)} (x${THRESH.W1_RATIO}); over 150 C ${over(wC1)} T ${over(wT1)} (+${THRESH.W1_OVER150_SLACK}); ${TARGET} median C ${r18C} T ${r18T} (x${THRESH.W1_RE18_RATIO}); pre-cut (no bar) C ${JSON.stringify(pre('C'))} T ${JSON.stringify(pre('T'))}`);
    // ---- D1
    const nb = (arm, f = () => true) => all(arm).filter((a) => f(a) && backtick(a.e.text)).length;
    const nm = (arm, fn) => all(arm).filter((a) => fn(a.e.text)).length;
    const cM = nm('C', m), tM = nm('T', m);
    const cMids = new Set(all('C').filter((a) => m(a.e.text)).map((a) => a.id)), newM = [...new Set(all('T').filter((a) => m(a.e.text)).map((a) => a.id))].filter((id) => !cMids.has(id));
    add('D1', nb('T', (a) => a.id === TARGET) === 0 && nb('T') <= nb('C') && tM <= cM + THRESH.D1_MARKER_SLACK,
        `backtick answers C ${nb('C')} T ${nb('T')} (T ${TARGET} ${nb('T', (a) => a.id === TARGET)}, need 0 and T <= C); marker answers C ${cM} T ${tM} (need T <= C + ${THRESH.D1_MARKER_SLACK}); new marker ids [${newM}] (no bar); without dunder deletion C ${nm('C', marker)} T ${nm('T', marker)}`);
    // ---- D2
    const f2 = (arm) => all(arm).filter((a) => a.id !== TARGET && flagForm(a.e.text)).length;
    add('D2', f2('T') <= f2('C') + THRESH.D2_SLACK, `flag forms on non-${TARGET} answers C ${f2('C')} T ${f2('T')} (need T <= C + ${THRESH.D2_SLACK})`);
    // ---- D3
    const leaks = [];
    for (const w of D3_WORDS) for (const id of ids) {
        const t = all('T').some((a) => a.id === id && hasWord(a.e.text, w)), c = all('C').some((a) => a.id === id && hasWord(a.e.text, w));
        if (t && !c) leaks.push(`${w}@${id}`);
    }
    add('D3', leaks.length === 0, `example words (${D3_WORDS}) in a T answer on an id where no C answer has the same word: [${leaks}] (need none)`);
    return bars;
}

/** verdict, first match wins (section 0). voids = list of VOID reasons (holes, markers, integrity). */
export function verdictOf(bars, voids = []) {
    if (voids.length) return { verdict: 'VOID', why: voids.join(' | ') };
    const p0 = bars.find((b) => b.id === 'P0');
    if (!p0.pass) return { verdict: 'INCONCLUSIVE', why: 'P0 missed: the control does not reproduce the defect' };
    const miss = bars.filter((b) => !b.pass).map((b) => b.id);
    return miss.length ? { verdict: 'FAIL', why: `missed: ${miss.join(',')}` } : { verdict: 'PASS', why: '' };
}

/** reports that carry no bar: TTFT per arm/model, the C rep 1 vs rep 2 noise readout (full design only). */
export function reports(design, ids, A, G, vo) {
    const non = ids.filter((i) => i !== TARGET), out = { ttft: {}, noise: null, emptyAnswers: {} };
    for (const arm of ARMS) out.emptyAnswers[arm] = answersOf(design, ids, A, arm).filter((a) => !a.e.text).length;
    for (const mk of MKS) for (const arm of ARMS) {
        const cells = [...design.mainReps.flatMap((rep) => ids.map((id) => [rep, id])), ...design.extraReps.map((rep) => [rep, TARGET])];
        const t = cells.map(([rep, id]) => rec(A, mk, arm, rep, id)).filter((e) => !holeOf(e) && typeof e.ttft === 'number').map((e) => e.ttft);
        out.ttft[`${mk}.${arm}`] = { n: t.length, p50: median(t), p90: pctile(t, 0.9) };
    }
    if (design.noise) {
        out.noise = {};
        for (const mk of MKS) out.noise[mk] = design.mainReps.map((rep) => non.filter((id) => !holeOf(rec(A, mk, 'C', rep, id)) && G[mk].C[rep][id] && classify(G[mk].C[rep][id], vo) === 'acceptable').length);
    } else out.noise = 'not available (cut 1 has no rep 2)';
    return out;
}
