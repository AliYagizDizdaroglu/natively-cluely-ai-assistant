// af (S5 plan rev 2a, section 3 and the GATE): build the two captured-prompt files of the pipeline A/B. NO network, NO model. Prints counts and shas only, never prompt text.
//   C  = the 42 captures of b1-final-r2, byte for byte (the same inputs both arms get).
//   T  = P1 = C with ONE deletion per capture: "3-5 spoken sentences. Cover the what, how, and why. " (phrase plus its one trailing space) on the `- Explanation/Technical:` line.
// (The internal arm label stays T, as in the bundle-1 copy this derives from; the reports call it P1. N4 of the review is satisfied: export-blind and the scorer use C and T consistently.)
// REFUSES unless: the phrase occurs exactly once per capture; the P1 text equals the C text with exactly that one deletion; exactly ONE line differs and the line count is equal; the user turn
// and every other field are unchanged; the phrase is absent from every P1 system.
//   node build-arms.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BENCH, GOLDEN_MAIN, MAIN, sha12, sha256, writeJsonNew, loadLive40, expectedIds } from './common.mjs';

export const SRC = `${GOLDEN_MAIN}/interview60.runs/2026-10-13T03-23-31-b1-final-r2/interview60.prompts.json`;
export const PHRASE = '3-5 spoken sentences. Cover the what, how, and why. ';
export const LEAD = '- Explanation/Technical: ';
const count = (s, sub) => s.split(sub).length - 1;

/** The P1 system text of one capture. Pure; throws, naming what was violated, unless the deletion is exactly the one registered change. */
export function transformSystem(id, system) {
    if (count(system, PHRASE) !== 1) throw new Error(`${id}: the registered phrase occurs ${count(system, PHRASE)} times, need exactly 1`);
    if (count(system, LEAD + PHRASE) !== 1) throw new Error(`${id}: the phrase is not directly after the Explanation/Technical lead exactly once`);
    const out = system.split(PHRASE).join('');
    if (count(out, PHRASE) !== 0) throw new Error(`${id}: the phrase survives the deletion`);
    return out;
}
/** Gate: how P1 differs from C for one capture, as numbers. Throws unless exactly one line differs and it is the deletion. */
export function diffGate(id, c, p) {
    const cl = c.system.split('\n'), pl = p.system.split('\n');
    if (cl.length !== pl.length) throw new Error(`${id}: line count ${cl.length} vs ${pl.length}`);
    const changed = cl.map((l, i) => (l === pl[i] ? -1 : i)).filter((i) => i >= 0);
    if (changed.length !== 1) throw new Error(`${id}: ${changed.length} lines differ, need exactly 1`);
    if (cl[changed[0]].split(PHRASE).join('') !== pl[changed[0]]) throw new Error(`${id}: the one changed line is not the registered deletion`);
    if (c.system.length - p.system.length !== PHRASE.length) throw new Error(`${id}: ${c.system.length - p.system.length} chars removed, need ${PHRASE.length}`);
    for (const k of Object.keys(c)) if (k !== 'system' && JSON.stringify(c[k]) !== JSON.stringify(p[k])) throw new Error(`${id}: field ${k} changed`);
    if (Object.keys(c).length !== Object.keys(p).length) throw new Error(`${id}: field set changed`);
    return { lines: cl.length, changedLine: changed[0] + 1, removed: PHRASE.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const refuse = (m) => { console.log(`REFUSED: ${m}`); process.exit(2); };
    const ids = expectedIds(await loadLive40());
    const raw = fs.readFileSync(SRC);
    const all = JSON.parse(raw.toString('utf8'));
    if (!ids.every((i) => all[i]?.system && all[i]?.user)) refuse('the source prompts.json lacks a capture for one of the 42 ids');
    const C = {}, T = {}, gate = {};
    try {
        for (const id of ids) { C[id] = all[id]; T[id] = { ...all[id], system: transformSystem(id, all[id].system) }; gate[id] = diffGate(id, C[id], T[id]); }
    } catch (e) { refuse(e.message); }
    // the source it was captured from still carries the phrase once, on the registered line (hashes/counts only)
    const ts = fs.readFileSync(`${MAIN}/electron/llm/prompts.ts`, 'utf8').split('\n');
    const srcHits = ts.map((l, i) => (l.includes(PHRASE) ? i + 1 : -1)).filter((i) => i > 0);
    const dist = fs.readFileSync(`${MAIN}/dist-electron/electron/llm/prompts.js`, 'utf8');
    const fC = path.join(BENCH, 'arms', 'captured.C.json'), fT = path.join(BENCH, 'arms', 'captured.T.json');
    writeJsonNew(fC, C); writeJsonNew(fT, T);
    const lineSet = new Set(Object.values(gate).map((g) => `${g.lines}/${g.changedLine}/${g.removed}`));
    const manifest = { builtAt: new Date().toISOString(), ids: ids.length, srcPromptsSha256: sha256(raw), srcPromptsCaptures: Object.keys(all).length, capturedSha12: sha12(fs.readFileSync(fC)), transformedSha12: sha12(fs.readFileSync(fT)),
        phraseChars: PHRASE.length, sourceTsPhraseLines: srcHits, distPromptsPhraseCount: count(dist, PHRASE.trim()), perIdLinesChangedLineRemoved: [...lineSet], gate };
    fs.writeFileSync(path.join(BENCH, 'arms', 'manifest.json'), JSON.stringify(manifest, null, 1));
    console.log(`arms: C ${ids.length} captures (file sha12 ${manifest.capturedSha12}); T=P1 ${ids.length} (sha12 ${manifest.transformedSha12}); source prompts.json sha256 ${manifest.srcPromptsSha256}`);
    console.log(`gate: every capture: exactly 1 line differs, equal line count, ${PHRASE.length} chars removed, user turn and other fields identical; (lines/changedLine/removed) variants: ${[...lineSet].join(' ')}`);
    console.log(`source: prompts.ts holds the phrase on line(s) [${srcHits}]; MAIN dist prompts.js holds it ${manifest.distPromptsPhraseCount} time(s)`);
}
