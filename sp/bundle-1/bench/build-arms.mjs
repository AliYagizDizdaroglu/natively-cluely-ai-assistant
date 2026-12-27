// bench step 3 (SPEC 8 "Arms"): the two captured-prompt files the runner replays. NO network, NO model. Prints ids/counts/shas only.
//   C = the repaired r1 captures, byte for byte (written out so the runner reads ONE file per arm, and so its sha is on record).
//   T = per capture (REDUCED BUNDLE, AMENDMENT-A1): the SAME bytes with CUE_RULE stripped on the 22 frozen no-cue ids; SPOKEN_LENGTH_AND_DEPTH must be identical in C and T.
//       The transform REFUSES unless the length rule occurs exactly once directly before the cue rule (and the cue rule exactly once).
// The new dist's gate (cueRuleApplies on the capture's own last [INTERVIEWER] line) must agree with the frozen 22 for all 42, or the bench stops.
//   node build-arms.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPAIRED, BENCH, NOCUE_IDS, sha12, sha256, writeJsonNew, loadLive40, expectedIds, cueIds, mainPrompts, bundlePrompts, bundleCapture } from './common.mjs';

const count = (s, sub) => (sub ? s.split(sub).length - 1 : 0);

/** Reduced bundle (AMENDMENT-A1): the length rule is UNCHANGED between C and T. Throws unless the two constants are byte-identical. */
export function assertSameLengthRule(oldS, newS) {
    if (!oldS || !newS) throw new Error('SPOKEN_LENGTH_AND_DEPTH missing in the r1-era or the bundle dist');
    if (oldS !== newS) throw new Error('SPOKEN_LENGTH_AND_DEPTH differs between C and T: the reduced bundle must leave the length rule identical');
}

/** The T bytes of one capture: the same bytes with the cue rule stripped on a no-cue id. Pure; throws (loudly, naming what was violated) on any assumption that does not hold. */
export function transformSystem(id, system, { spoken, cueRule, stripCue }) {
    const n = count(system, spoken);
    if (n !== 1) throw new Error(`${id}: SPOKEN_LENGTH_AND_DEPTH occurs ${n} times in the captured system, need exactly 1`);
    if (count(system, spoken + cueRule) !== 1) throw new Error(`${id}: the cue rule does not sit directly after SPOKEN_LENGTH_AND_DEPTH exactly once`);
    if (!stripCue) return system;
    if (count(system, cueRule) !== 1) throw new Error(`${id}: the cue rule occurs ${count(system, cueRule)} times, need exactly 1 to strip`);
    return system.split(cueRule).join('');
}

/** Post-condition on T: the length rule once, identical to C's; the cue rule absent on exactly the no-cue ids and present once on the others. Returns problems ([] = fine). Pure. */
export function checkCueSplit(T, ids, cueSet, spoken, cueRule) {
    const problems = [];
    for (const id of ids) {
        const s = T[id].system;
        if (count(s, spoken) !== 1) problems.push(`${id}: T does not carry the length rule exactly once`);
        const k = count(s, cueRule);
        if (k !== (cueSet.has(id) ? 1 : 0)) problems.push(`${id}: T cue rule count ${k}, expected ${cueSet.has(id) ? 1 : 0}`);
        if (cueSet.has(id) && count(s, spoken + cueRule) !== 1) problems.push(`${id}: the cue rule is not directly after the length rule`);
    }
    return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const refuse = (m) => { console.log(`REFUSED: ${m}`); process.exit(2); };
    const live40 = await loadLive40(), ids = expectedIds(live40), cue = new Set(cueIds(ids));
    const C = JSON.parse(fs.readFileSync(path.join(REPAIRED, 'interview60.prompts.json'), 'utf8'));
    if (Object.keys(C).length !== 42 || !ids.every((i) => C[i])) refuse('the repaired prompts.json is not the frozen 42 (run repair-pairing.mjs and crosscheck.mjs first)');
    const O = mainPrompts(), N = bundlePrompts(), { lastInterviewerLine } = bundleCapture();
    try { assertSameLengthRule(O.SPOKEN_LENGTH_AND_DEPTH, N.SPOKEN_LENGTH_AND_DEPTH); } catch (err) { refuse(err.message); }
    if (O.VERBAL_TYPED_PROMPT !== N.VERBAL_TYPED_PROMPT) refuse('VERBAL_TYPED_PROMPT differs between the r1-era dist and the bundle dist');
    if (N.CUE_RULE !== O.CUE_RULE) refuse('CUE_RULE differs between the r1-era dist and the bundle dist (the spec says unchanged, sha 8e15e4e7dd41)');
    if (sha12(N.CUE_RULE) !== '8e15e4e7dd41') refuse(`CUE_RULE sha12 ${sha12(N.CUE_RULE)} is not the spec's 8e15e4e7dd41`);
    if (N.VERBAL_WHAT_TO_ANSWER_PROMPT !== N.VERBAL_TYPED_PROMPT + N.CUE_RULE) refuse('bundle invariant VERBAL_WHAT_TO_ANSWER_PROMPT === VERBAL_TYPED_PROMPT + CUE_RULE does not hold');
    if (typeof N.cueRuleApplies !== 'function') refuse('the bundle dist has no cueRuleApplies (build is not the bundle build)');
    // the gate on the captures' own last lines must reproduce the frozen split
    const gateBad = ids.filter((id) => N.cueRuleApplies(lastInterviewerLine(C[id].user) ?? '') !== cue.has(id));
    if (gateBad.length) refuse(`the new dist's gate disagrees with the frozen 22/20 split on: ${gateBad.join(',')}`);
    const T = {};
    for (const id of ids) {
        const c = C[id];
        T[id] = { ...c, system: transformSystem(id, c.system, { spoken: N.SPOKEN_LENGTH_AND_DEPTH, cueRule: N.CUE_RULE, stripCue: NOCUE_IDS.includes(id) }) };
        if (T[id].user !== c.user) refuse(`${id}: user turn changed`);
    }
    // post-conditions: the length rule identical once, the cue rule absent on exactly the 22 no-cue ids and present on the other 20
    const bad = checkCueSplit(T, ids, cue, N.SPOKEN_LENGTH_AND_DEPTH, N.CUE_RULE);
    if (bad.length) refuse(bad.join('; '));
    const fC = path.join(BENCH, 'arms', 'captured.C.json'), fT = path.join(BENCH, 'arms', 'captured.T.json');
    writeJsonNew(fC, C); writeJsonNew(fT, T);
    const manifest = {
        builtAt: new Date().toISOString(), ids: ids.length, cueIds: cue.size, noCueIds: NOCUE_IDS.length,
        oldSpoken: { sha12: sha12(O.SPOKEN_LENGTH_AND_DEPTH), chars: O.SPOKEN_LENGTH_AND_DEPTH.length }, newSpoken: { sha12: sha12(N.SPOKEN_LENGTH_AND_DEPTH), chars: N.SPOKEN_LENGTH_AND_DEPTH.length },
        oldTyped: sha12(O.VERBAL_TYPED_PROMPT), newTyped: sha12(N.VERBAL_TYPED_PROMPT), cueRule: sha12(N.CUE_RULE),
        capturedSha12: sha12(fs.readFileSync(fC)), transformedSha12: sha12(fs.readFileSync(fT)),
        sourcePromptsSha12: sha12(fs.readFileSync(path.join(REPAIRED, 'interview60.prompts.json'))),
    };
    fs.writeFileSync(path.join(BENCH, 'arms', 'manifest.json'), JSON.stringify(manifest, null, 1));
    console.log(`arms: C ${ids.length} captures (sha12 ${manifest.capturedSha12}); T ${ids.length} (sha12 ${manifest.transformedSha12}); cue rule kept on ${cue.size}, stripped on ${NOCUE_IDS.length}`);
    console.log(`arms: SPOKEN old ${manifest.oldSpoken.sha12} (${manifest.oldSpoken.chars} chars) -> new ${manifest.newSpoken.sha12} (${manifest.newSpoken.chars}); typed prompt old ${manifest.oldTyped} -> new ${manifest.newTyped}; gate agrees with the frozen split on 42 of 42`);
}
