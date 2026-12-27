// af (plan rev 2a section 3): the pre-registered PIPELINE bars and guards of S5 as PURE functions (no files, no network). The scorer feeds real data; cal-af.mjs feeds a synthetic pass case and breaks it bar by bar.
// Internal arm label T = P1. Data model as bars.mjs: runs[arm][rep][id] = {spoken, ttft, thoughts, cues, raw}; grades[arm][rep][id] = [g1, g2].
//  BARS (all must hold):  B1 0 new wrong AND total wrong P1 <= C;  B2 mean acceptable P1 >= mean C - 2 (of 42);  B3 pooled spoken-words p50 P1 <= 0.85 x C;  B4 pooled TTFT p50 P1 <= C + 300 ms.
//  GUARDS (each one FAILs): G-L1b MP ids pooled >= 0.9 x C and each >= 0.75 x C (median words);  G-Q3 <= 1 id acceptable 3/3 in C and 0/3 in P1;
//        G-C2 0 cue blocks on the 22 no-cue ids (any P1 rep);  G-ORD every P1 answer has a non-empty spoken text, a cue block (when present) comes FIRST in the raw text, and no offers block (__MORE__) opens it.
//  VERDICT (plan section 5, first match wins): FAIL = B1, B2 or B4 or any guard misses; INCONCLUSIVE = only B3 misses; PASS = all hold. (VOID is the scorer's integrity refusal, not computed here.)
import { NOCUE_IDS, MP, SH, median, pctile, mean, wordCount } from './common.mjs';
import { classify, REPS } from './bars.mjs';

export const AF = { B2_SLACK: 2, B3_RATIO: 0.85, B4_MS: 300, L1B_POOLED: 0.9, L1B_PER_ID: 0.75, Q3_MAX: 1 };
const ARMS = ['C', 'T'];
const result = (id, kind, pass, detail) => ({ id, kind, pass, detail });
const wordsOf = (e) => wordCount(e.spoken);
const allOf = (runs, arm, ids, f) => REPS.flatMap((r) => ids.map((id) => f(runs[arm][r][id])));
const medOfId = (runs, arm, id) => median(REPS.map((r) => wordsOf(runs[arm][r][id])));

export function afBars(runs, grades, ids, sentinels = { cues: '__CUES__', offers: '__MORE__' }) {
    const V = Object.fromEntries(ARMS.map((a) => [a, Object.fromEntries(REPS.map((r) => [r, Object.fromEntries(ids.map((id) => [id, classify(grades[a][r][id])]))]))]));
    const acc = (a, r) => ids.filter((id) => V[a][r][id] === 'acceptable').length;
    const accC = REPS.map((r) => acc('C', r)), accT = REPS.map((r) => acc('T', r));
    const wrongIn = (a, id) => REPS.some((r) => V[a][r][id] === 'wrong');
    const newWrong = ids.filter((id) => wrongIn('T', id) && !wrongIn('C', id));
    const totWrong = (a) => REPS.reduce((n, r) => n + ids.filter((id) => V[a][r][id] === 'wrong').length, 0);
    const wC = median(allOf(runs, 'C', ids, wordsOf)), wT = median(allOf(runs, 'T', ids, wordsOf));
    const tfBad = ARMS.flatMap((a) => REPS.flatMap((r) => ids.filter((id) => typeof runs[a][r][id].ttft !== 'number')));
    const tC = median(allOf(runs, 'C', ids, (e) => e.ttft)), tT = median(allOf(runs, 'T', ids, (e) => e.ttft));
    const mpC = median(REPS.flatMap((r) => MP.map((id) => wordsOf(runs.C[r][id])))), mpT = median(REPS.flatMap((r) => MP.map((id) => wordsOf(runs.T[r][id]))));
    const short = MP.filter((id) => medOfId(runs, 'T', id) < AF.L1B_PER_ID * medOfId(runs, 'C', id));
    const drops = ids.filter((id) => REPS.every((r) => V.C[r][id] === 'acceptable') && REPS.every((r) => V.T[r][id] !== 'acceptable'));
    const nc = ids.filter((id) => NOCUE_IDS.includes(id));
    const hasBlock = (e) => (e.cues ?? []).length > 0 || String(e.raw ?? '').includes(sentinels.cues);
    const leaks = REPS.map((r) => nc.filter((id) => hasBlock(runs.T[r][id])));
    const ordBad = REPS.flatMap((r) => ids.filter((id) => {
        const e = runs.T[r][id], raw = String(e.raw ?? '').trimStart();
        if (!e.spoken || !String(e.spoken).trim()) return true;
        if (raw.startsWith(sentinels.offers)) return true;
        if ((e.cues ?? []).length > 0 && !raw.startsWith(sentinels.cues)) return true;
        return false;
    }).map((id) => `${id}r${r}`));
    return [
        result('B1', 'bar', newWrong.length === 0 && totWrong('T') <= totWrong('C'), `new wrong ids [${newWrong}]; total wrong C ${totWrong('C')} P1 ${totWrong('T')}`),
        result('B2', 'bar', mean(accT) >= mean(accC) - AF.B2_SLACK, `acceptable C [${accC}] P1 [${accT}] (of ${ids.length}); mean C ${mean(accC).toFixed(2)} P1 ${mean(accT).toFixed(2)}; need P1 >= C - ${AF.B2_SLACK}`),
        result('B3', 'bar', wT <= AF.B3_RATIO * wC, `pooled spoken-words p50 C ${wC} P1 ${wT} (need P1 <= ${AF.B3_RATIO} x C = ${(AF.B3_RATIO * wC).toFixed(2)})`),
        result('B4', 'bar', tfBad.length === 0 && tT <= tC + AF.B4_MS, tfBad.length ? `ttft missing on ${tfBad.length} answers` : `pooled TTFT p50 C ${tC} P1 ${tT} ms (need P1 <= C + ${AF.B4_MS}); p90 C ${pctile(allOf(runs, 'C', ids, (e) => e.ttft), 0.9)} P1 ${pctile(allOf(runs, 'T', ids, (e) => e.ttft), 0.9)} (reported)`),
        result('G-L1b', 'guard', mpT >= AF.L1B_POOLED * mpC && short.length === 0, `pooled MP median words C ${mpC} P1 ${mpT} (need >= ${AF.L1B_POOLED} x C = ${(AF.L1B_POOLED * mpC).toFixed(2)}); MP ids with P1 median < ${AF.L1B_PER_ID} x C [${short}]`),
        result('G-Q3', 'guard', drops.length <= AF.Q3_MAX, `ids acceptable 3/3 in C and 0/3 in P1 [${drops}] (max ${AF.Q3_MAX})`),
        result('G-C2', 'guard', leaks.every((l) => l.length === 0), `no-cue ids (${nc.length}) with a cue block in P1, per rep [${leaks.map((l) => l.length)}] (need 0)`),
        result('G-ORD', 'guard', ordBad.length === 0, `P1 answers with an empty spoken text, a cue block not first, or an offers block first: [${ordBad}] (need none)`),
    ];
}
/** plan section 5: FAIL on B1, B2, B4 or any guard; INCONCLUSIVE when only B3 misses; else PASS */
export function verdictOf(bars) {
    const miss = bars.filter((b) => !b.pass).map((b) => b.id);
    if (miss.some((id) => id !== 'B3')) return { verdict: 'FAIL', miss };
    return { verdict: miss.length ? 'INCONCLUSIVE' : 'PASS', miss };
}
/** info that is not a bar: pooled/split words, TTFT, thoughts, cue counts */
export function report(runs, ids) {
    const NS = ids.filter((id) => !NOCUE_IDS.includes(id));
    const sets = { all: ids, NS, MP, SH };
    const out = {};
    for (const a of ARMS) {
        out[a] = {};
        for (const [n, s] of Object.entries(sets)) { const w = allOf(runs, a, s, wordsOf); out[a][n] = { p50: median(w), p90: pctile(w, 0.9), n: w.length }; }
        const tf = allOf(runs, a, ids, (e) => e.ttft), th = allOf(runs, a, ids, (e) => e.thoughts).filter((x) => typeof x === 'number');
        out[a].ttft = { p50: median(tf), p90: pctile(tf, 0.9) }; out[a].thoughts = { p50: median(th) };
        out[a].cueBlocks = REPS.map((r) => ids.filter((id) => (runs[a][r][id].cues ?? []).length > 0).length);
        out[a].cueLines = REPS.map((r) => ids.reduce((n, id) => n + (runs[a][r][id].cues ?? []).length, 0));
    }
    return out;
}
