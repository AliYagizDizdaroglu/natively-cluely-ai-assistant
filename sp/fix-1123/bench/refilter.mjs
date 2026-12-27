// The text the listener hears (REGISTRATION section 2, refilter): each stored RAW answer through the app's built chain from MAIN's dist, fed char by char:
//   cutAtWordBudget(stripUnknownMarkers(stripSpokenNotation(stripSuggestionBlock(filterVerbalLines(filterCodeFences(stripCueBlock(raw)))))), SPOKEN_WORD_GUARD)
// NO network, NO model.   node refilter.mjs   (writes refiltered/<tag>.json for every run file of the design)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { D, MODELS, MKS, ARMS, readDesign, readJson, runsFor, isHole, dist, distShas, words, expectedIds, loadLive40 } from './common.mjs';

let F = null;
const chainParts = () => {
    if (!F) { F = { ...dist('verbalStreamFilter.js'), ...dist('unknownMarkerFilter.js') }; for (const n of ['filterVerbalLines', 'stripSuggestionBlock', 'stripSpokenNotation', 'filterCodeFences', 'stripCueBlock', 'cutAtWordBudget', 'SPOKEN_WORD_GUARD', 'stripUnknownMarkers']) if (!F[n]) throw new Error(`dist lacks ${n}`); }
    return F;
};
async function* gen(raw) { for (const ch of raw) yield ch; }
const noop = () => {};
/** The runner's own chain up to stripSpokenNotation (no stripUnknownMarkers, no cut). */
const runnerChain = (f, raw) => f.stripSpokenNotation(f.stripSuggestionBlock(f.filterVerbalLines(f.filterCodeFences(f.stripCueBlock(gen(raw), noop))), noop));
const drain = async (it) => { let s = ''; for await (const p of it) s += p; return s.trim(); };
/** The app's chain without the word-budget cut (stripUnknownMarkers outermost). */
export const refilterUncut = (raw) => { const f = chainParts(); return drain(f.stripUnknownMarkers(runnerChain(f, raw))); };
/** The full heard text: { text, preText, cut }. */
export async function refilterRaw(raw) {
    const f = chainParts();
    let done = null;
    const text = await drain(f.cutAtWordBudget(f.stripUnknownMarkers(runnerChain(f, raw)), { ...f.SPOKEN_WORD_GUARD, onDone: (x) => { done = x; } }));
    return { text, preText: await refilterUncut(raw), cut: !!(done && done.cut) };
}
/** The runner's own chain (no stripUnknownMarkers, no cut): what calibration compares against. */
export const runnerSpoken = (raw) => { const f = chainParts(); return drain(runnerChain(f, raw)); };
/** expectedModel = ${model id}_ (M5): a stored entry from another run file/arm is refused. An EMPTY heard text is kept as an answer (hole:false) and goes to the graders (I4). */
/** M5: every stored entry of a run file must name this run's model_tag. Returns the problems. */
export const runModelProblems = (store, expectedModel) => Object.entries(store ?? {}).filter(([, e]) => e && e.model !== expectedModel).map(([id, e]) => `${id}: model ${e.model}`);
export async function refilterStore(store, ids, expectedModel = null) {
    const out = {};
    for (const id of ids) {
        const e = store?.[id];
        if (expectedModel && e && e.model !== expectedModel) throw new Error(`stored entry ${id} says model ${e.model}, this run file is ${expectedModel}`);
        if (isHole(e)) { out[id] = { hole: true, reason: !e ? 'missing' : e.transientError ? 'transient' : `finish ${e.finish}` }; continue; }
        const r = await refilterRaw(e.raw);
        out[id] = { hole: false, text: r.text, words: words(r.text), preWords: words(r.preText), cut: r.cut, ttft: e.ttft ?? null, finish: e.finish, runnerWords: e.words };
    }
    return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const refuse = (m) => { console.log(`REFUSED: ${m}`); process.exit(2); };
    const design = readDesign(), manifest = readJson(path.join(D.arms, 'manifest.json'));
    if (JSON.stringify(distShas()) !== JSON.stringify(manifest.distSha16)) refuse('the dist filters differ from the ones recorded at build-arms');
    const ids = expectedIds(await loadLive40(), readJson(path.join(D.arms, 'captured.C.json')));
    fs.mkdirSync(D.refiltered, { recursive: true });
    let n = 0, holes = 0, cuts = 0; const empty = { C: 0, T: 0 };
    for (const mk of MKS) for (const r of runsFor(design, mk)) {
        const f = path.join(D.runs, `${r.tag}.json`);
        if (!fs.existsSync(f)) refuse(`${f} missing: run run-bench.mjs`);
        const want = r.only === 'ALL' ? ids : [r.only];
        const out = await refilterStore(readJson(f), want, `${MODELS[mk].id}_${r.tag}`);
        fs.writeFileSync(path.join(D.refiltered, `${r.tag}.json`), JSON.stringify(out, null, 1));
        for (const v of Object.values(out)) { n++; if (v.hole) holes++; if (v.cut) cuts++; if (!v.hole && !v.text) empty[r.arm]++; }
    }
    console.log(`empty heard answers (graded, not holes): C ${empty.C} T ${empty.T}`);
    console.log(`refiltered ${n} answers (${holes} holes, ${cuts} shortened by the word-budget cut) from ${MKS.length * runsFor(design, MKS[0]).length} run files -> refiltered/`);
}
