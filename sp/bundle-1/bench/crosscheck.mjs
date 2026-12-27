// bench step 2 (SPEC 8 "Cross-check: content match"). INDEPENDENT of the repaired tool's pairing: for each dispatch (time order) take the earliest unused capture whose last
// [INTERVIEWER] line equals the dispatched question (the app's normalisation); the id is the harness's play-window id. The resulting id -> capture map must equal the repaired
// prompts.json byte for byte. Also: each capture's last [INTERVIEWER] line is compared with its ROSTER question (word-set similarity) and with the dispatched text.
// Calibrated in-script on known cases (a swapped pair; r1's old shifted prompts.json). NO network, NO model. Prints ids and counts only, never question text.
//   node crosscheck.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { REPAIRED, R1_DIR, GOLDEN_BUNDLE, BENCH, sha256, norm, jaccard, loadLive40, expectedIds, bundleCapture } from './common.mjs';

const P = await import(pathToFileURL(`${GOLDEN_BUNDLE}/interview60.prompts.mjs`).href);   // readDispatches + idsForDispatches (the harness's own)
const { lastInterviewerLine } = bundleCapture();
export const SIM_MIN = 0.6;   // roster-vs-heard word-set similarity floor. Provenance: measured below on r1 (the minimum is printed); a shifted capture asks ANOTHER question (similarity ~0-0.3)

/** { id -> capture } by content match. Pure on its inputs. */
export function contentMatch(captures, dispatches) {
    const byTime = [...captures].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    const used = new Set(), out = {};
    for (const d of [...dispatches].sort((a, b) => Date.parse(a.dispatchedAt) - Date.parse(b.dispatchedAt))) {
        const at = Date.parse(d.dispatchedAt), q = norm(d.question);
        const hit = byTime.find((c) => { if (used.has(c)) return false; const l = lastInterviewerLine(c.user); return l !== null && norm(l) !== '' && norm(l) === q && Date.parse(c.at) >= at - 1000; });
        if (hit) { used.add(hit); out[d.id] = hit; } else delete out[d.id];   // the LAST dispatch of an id decides, as in the tool
    }
    return out;
}
const sig = (c) => sha256(c.system + '\u0000' + c.user);
/** ids whose content-matched capture differs from the repaired file's entry, or that are missing on either side */
export function mapDiff(matched, repaired) {
    const ids = new Set([...Object.keys(matched), ...Object.keys(repaired)]);
    return [...ids].filter((id) => !matched[id] || !repaired[id] || sig(matched[id]) !== sig(repaired[id])).sort();
}
/** ids whose capture's last line is not the dispatched question or is too far from the roster question */
export function lineProblems(repaired, lastDispatchQ, rosterQ, simMin = SIM_MIN) {
    const bad = [], sims = {};
    for (const [id, c] of Object.entries(repaired)) {
        const l = lastInterviewerLine(c.user);
        const sim = l === null ? 0 : jaccard(l, rosterQ[id] ?? '');
        sims[id] = sim;
        if (l === null || norm(l) !== norm(lastDispatchQ[id] ?? '\u0001') || sim < simMin) bad.push(id);
    }
    return { bad: bad.sort(), sims };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const live40 = await loadLive40(), want = expectedIds(live40);
    const rosterQ = Object.fromEntries(live40.map((i) => [i.id, i.q]));
    const repaired = JSON.parse(fs.readFileSync(path.join(REPAIRED, 'interview60.prompts.json'), 'utf8'));
    const captures = fs.readFileSync(path.join(REPAIRED, 'verbal-prompts.log'), 'utf8').split('\n').filter((l) => l.trim()).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    const dispatches = P.idsForDispatches(P.readDispatches(fs.readFileSync(path.join(REPAIRED, 'natively_debug.log'), 'utf8')), JSON.parse(fs.readFileSync(path.join(REPAIRED, 'interview60.timeline.json'), 'utf8')));
    const lastQ = {}; for (const d of dispatches) lastQ[d.id] = d.question;
    const matched = contentMatch(captures, dispatches);
    let ok = true;
    const say = (s, good = true) => { console.log(`${good ? 'OK  ' : 'FAIL'} ${s}`); if (!good) ok = false; };

    // ---- the real check
    const ids = Object.keys(repaired).sort();
    say(`repaired prompts.json holds exactly the frozen 42 ids (${ids.length})`, ids.length === 42 && want.every((i) => repaired[i]) && Object.keys(matched).length === 42);
    const diff = mapDiff(matched, repaired);
    say(`content-match map == repaired map for all 42 ids (differing ids: ${diff.length ? diff.join(',') : 'none'})`, diff.length === 0);
    const { bad, sims } = lineProblems(repaired, lastQ, rosterQ);
    const simVals = Object.values(sims);
    say(`each capture's last [INTERVIEWER] line == its dispatched question AND >= ${SIM_MIN} similar to its roster question (bad ids: ${bad.length ? bad.join(',') : 'none'}); similarity min ${Math.min(...simVals).toFixed(2)} median ${simVals.sort((a, b) => a - b)[21].toFixed(2)}`, bad.length === 0);

    // ---- calibration on known cases (rule 8): the checks must FAIL on a broken input
    const swapped = { ...repaired, [ids[0]]: repaired[ids[1]], [ids[1]]: repaired[ids[0]] };
    const d2 = mapDiff(matched, swapped);
    say(`CAL mapDiff flags a swapped pair (flagged ${d2.join(',')} ; need exactly ${[ids[0], ids[1]].sort().join(',')})`, d2.join(',') === [ids[0], ids[1]].sort().join(','));
    const lp = lineProblems(swapped, lastQ, rosterQ).bad;
    say(`CAL lineProblems flags a swapped pair (flagged ${lp.length}, need exactly those 2)`, lp.join(',') === [ids[0], ids[1]].sort().join(','));
    const dropped = { ...repaired }; delete dropped[ids[2]];
    say(`CAL mapDiff flags a missing id`, mapDiff(matched, dropped).join(',') === ids[2]);
    // r1's committed prompts.json is the OLD time-based pairing: the dcefca0 --check must report it shifted (it did: 17 of 42)
    const old = path.join(R1_DIR, 'interview60.prompts.json');
    const tmp = fs.mkdtempSync(path.join(process.env.TEMP ?? '.', 'xchk-'));
    for (const f of ['interview60.prompts.json', 'natively_debug.log', 'interview60.timeline.json']) fs.copyFileSync(path.join(R1_DIR, f), path.join(tmp, f));
    const oc = spawnSync(process.execPath, [`${GOLDEN_BUNDLE}/interview60.prompts.mjs`, '--check', tmp], { encoding: 'utf8' });
    fs.rmSync(tmp, { recursive: true, force: true });
    const nShift = Number(/(\d+) shifted/.exec(oc.stdout)?.[1] ?? 0);
    say(`CAL --check on r1's OLD prompts.json exits 1 and reports shifted ids (${nShift}) -- the check can fail`, oc.status === 1 && nShift > 0);
    say(`CAL lineProblems on the OLD prompts.json flags the same shifted ids (${lineProblems(JSON.parse(fs.readFileSync(old, 'utf8')), lastQ, rosterQ).bad.length})`, lineProblems(JSON.parse(fs.readFileSync(old, 'utf8')), lastQ, rosterQ).bad.length === nShift);
    fs.writeFileSync(path.join(BENCH, 'crosscheck.out.txt'), `ok ${ok} ids ${ids.length} diff ${diff.length} lineBad ${bad.length} simMin ${Math.min(...simVals).toFixed(3)} oldShifted ${nShift}\n`);
    process.exit(ok ? 0 : 1);
}
