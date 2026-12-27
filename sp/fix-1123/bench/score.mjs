// Scorer: verdict files + key + refiltered answers -> every registered bar (Revision 3), mechanically. NO network, NO model. Prints ids/counts/numbers only.
// Integrity refusals = VOID. Verdict after 15:30 TST (2026-11-23) is VOID (late) unless --ignore-deadline (calibration/rehearsal only).
//   node score.mjs [--ignore-deadline]
import fs from 'node:fs';
import path from 'node:path';
import { BENCH, D, MODELS, MKS, ARMS, runsFor, REG_SHA12, GRADER_PROMPT, GRADER_PROMPT_SHA12, VERDICT_DEADLINE_ISO, readDesign, readJson, sha12, loadLive40, expectedIds, tagOf, filesOf, graderTags, registrationSha12, GOLDEN, distShas } from './common.mjs';
import { computeBars, verdictOf as bverdict, reports, holeProblems } from './bars.mjs';
import { joinGrades } from './join.mjs';
import { launchProblems, gradingLateProblems, verdictBindingProblems } from './grade-lib.mjs';
import { activeVoids } from './void-state.mjs';
import { readLedger, ledgerProblems } from './ledger-core.mjs';
import { runModelProblems } from './refilter.mjs';
import { pathToFileURL } from 'node:url';

const voidOut = (why) => { console.log(`VERDICT: VOID (${why})`); process.exit(2); };
const design = readDesign(), manifest = readJson(path.join(D.arms, 'manifest.json'));
const av = activeVoids(); if (av.length) voidOut(`VOID file(s): ${av.map((v) => `${v.file} (${v.reason})`).join(', ')}`);
const resumeRec = fs.existsSync(D.resume) ? readJson(D.resume) : null;
const caps = Object.fromEntries(MKS.map((mk) => [MODELS[mk].id, resumeRec?.models?.[mk] ?? 260]));
const lgp = ledgerProblems(readLedger(D.ledger), caps, REG_SHA12); if (lgp.length) voidOut(`ledger: ${lgp.join(' | ')}`);
for (const mk of MKS) for (const r of runsFor(design, mk)) { const rf = path.join(D.runs, `${r.tag}.json`); if (!fs.existsSync(rf)) voidOut(`${rf} missing`); const mp = runModelProblems(readJson(rf), `${MODELS[mk].id}_${r.tag}`); if (mp.length) voidOut(`run file ${r.tag}: ${mp.join('; ')}`); }
if (registrationSha12() !== REG_SHA12 || manifest.registrationSha12 !== REG_SHA12) voidOut('the registration changed after the arms were built');
if (JSON.stringify(distShas()) !== JSON.stringify(manifest.distSha16)) voidOut('the dist filters differ from the ones recorded at build-arms');
if (sha12(fs.readFileSync(GRADER_PROMPT)) !== GRADER_PROMPT_SHA12) voidOut('the frozen grader prompt changed');
const live40 = await loadLive40(), ids = expectedIds(live40, readJson(path.join(D.arms, 'captured.C.json')));
const A = {};
for (const mk of MKS) for (const arm of ARMS) for (const rep of [...design.mainReps, ...design.extraReps]) {
    const f = path.join(D.refiltered, `${tagOf(mk, arm, rep)}.json`);
    if (!fs.existsSync(f)) voidOut(`${f} missing`);
    (((A[mk] ??= {})[arm] ??= {})[rep] = readJson(f));
}
const rec = readJson(path.join(D.keyhold, 'build-record.json'));
for (const f of filesOf(design)) if (sha12(fs.readFileSync(path.join(D.blind, `pairs.${f.tag}.json`))) !== rec.pairsSha12[f.tag]) voidOut(`pairs file ${f.tag} changed since export`);
for (const [t, h] of Object.entries(rec.refilteredSha12)) if (sha12(fs.readFileSync(path.join(D.refiltered, `${t}.json`))) !== h) voidOut(`refiltered ${t} changed since export`);
const tags = graderTags(design);
const launches = fs.existsSync(path.join(D.grade, 'launches.jsonl')) ? fs.readFileSync(path.join(D.grade, 'launches.jsonl'), 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)) : [];
const lp = launchProblems(launches, tags, design.sessionsMax); if (lp.length) voidOut(`grader launch records are not clean: ${lp.join(' | ')}`);
const verdicts = {}; for (const t of tags) { const f = path.join(D.verdicts, `verdicts.${t}.json`); if (!fs.existsSync(f)) voidOut(`${f} missing`); verdicts[t] = readJson(f); }
const vb = verdictBindingProblems(launches, tags, (t) => sha12(fs.readFileSync(path.join(D.verdicts, `verdicts.${t}.json`))), (ft) => rec.pairsSha12[ft]); if (vb.length) voidOut(`verdict files are not bound to their sessions: ${vb.join(" | ")}`);
const key = readJson(path.join(D.keyhold, 'key.json'));
const pairsByTag = Object.fromEntries(filesOf(design).map((f) => [f.tag, readJson(path.join(D.blind, `pairs.${f.tag}.json`)).items]));
const { G, problems } = joinGrades(design, ids, A, pairsByTag, key, verdicts, filesOf(design).map((f) => f.tag));
if (problems.length) voidOut(`the join is not clean: ${problems.slice(0, 6).join(' | ')}`);
const J = await import(pathToFileURL(`${GOLDEN}/interview60.judge.mjs`).href);
const voids = holeProblems(design, ids, A);
if (!process.argv.includes('--ignore-deadline')) voids.push(...gradingLateProblems(launches));
if (!process.argv.includes('--ignore-deadline') && Date.now() > Date.parse(VERDICT_DEADLINE_ISO)) voids.push('late: no verdict by 15:30 TST, the rule stays out');
const bars = computeBars(design, ids, A, G, J.verdictOf);
for (const b of bars) console.log(`${b.pass ? 'PASS' : 'FAIL'} ${b.id.padEnd(3)} ${b.detail}`);
const v = bverdict(bars, voids);
console.log(`VERDICT: ${v.verdict}${v.why ? ` (${v.why})` : ''}   [design ${design.name}, registration ${REG_SHA12}, grader ${rec.instrument}]`);
const rp = reports(design, ids, A, G, J.verdictOf);
console.log('report (not bars):', JSON.stringify(rp));
fs.writeFileSync(path.join(BENCH, 'score.result.json'), JSON.stringify({ at: new Date().toISOString(), design: design.name, registration: REG_SHA12, grader: 'claude-opus-5-5 --setting-sources project,local', bars, verdict: v, report: rp }, null, 1));
process.exit(v.verdict === 'PASS' ? 0 : 1);
