// Joins the grader verdict files to the answers through the key. Pure. Any problem here is an integrity refusal = VOID.
import { TARGET, MKS, ARMS } from './common.mjs';
import { holeOf, validPairs } from './bars.mjs';
import { verdictFileProblem } from './grade-lib.mjs';

/** pairsByTag[tag] = items; keyByTag[tag] = {qNNN: {arm,id,rep,mk}}; verdicts[`${tag}.g1|g2`] = verdict file object. Returns { G, problems }. */
export function joinGrades(design, ids, A, pairsByTag, keyByTag, verdicts, tags) {
    const problems = [], G = {};
    const seen = new Set();
    for (const tag of tags) {
        const items = pairsByTag[tag], key = keyByTag[tag];
        if (!items || !key) { problems.push(`${tag}: pairs or key missing`); continue; }
        const keys = items.map((i) => i.key);
        if (keys.length !== Object.keys(key).length || keys.some((k) => !key[k])) problems.push(`${tag}: pairs keys differ from the key file`);
        const vs = [1, 2].map((n) => verdicts[`${tag}.g${n}`]);
        vs.forEach((v, n) => { const p = verdictFileProblem(v, keys); if (p) problems.push(`${tag}.g${n + 1}: ${p}`); });
        if (problems.length) continue;
        for (const it of items) {
            const { arm, id, rep, mk } = key[it.key], cell = `${mk}|${arm}|${rep}|${id}`;
            if (seen.has(cell)) { problems.push(`${cell} graded twice`); continue; }
            seen.add(cell);
            const e = A?.[mk]?.[arm]?.[rep]?.[id];
            if (holeOf(e)) { problems.push(`${cell} is a hole but was graded`); continue; }
            if (e.text !== it.answer) problems.push(`${cell}: pairs answer differs from the refiltered text`);
            ((((G[mk] ??= {})[arm] ??= {})[rep] ??= {})[id]) = vs.map((v) => v[it.key]);
        }
    }
    // every answer that should have been graded was
    const { ok } = validPairs(design, ids, A);
    const need = [];
    for (const { mk, rep, id } of ok) for (const arm of ARMS) need.push({ mk, arm, rep, id });
    for (const mk of MKS) for (const arm of ARMS) for (const rep of [...design.mainReps, ...design.extraReps]) if (!holeOf(A?.[mk]?.[arm]?.[rep]?.[TARGET])) need.push({ mk, arm, rep, id: TARGET });
    const miss = need.filter((c) => !seen.has(`${c.mk}|${c.arm}|${c.rep}|${c.id}`));
    if (miss.length) problems.push(`${miss.length} answers were never graded (first: ${miss.slice(0, 3).map((c) => `${c.mk}|${c.arm}|${c.rep}|${c.id}`).join(', ')})`);
    return { G, problems };
}
