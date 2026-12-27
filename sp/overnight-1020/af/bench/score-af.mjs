// af scorer driver (plan rev 2a sections 3 and 5): score-bench.mjs's integrity + join steps UNCHANGED (same calibrated functions, same refusals = VOID),
// then the af bars (bars-af.mjs, calibrated by cal-af.mjs) instead of bundle-1's allBars. Root = this folder. NO network, NO model. Prints ids/counts/numbers only.
//   node score-af.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson, loadLive40, expectedIds } from './common.mjs';
import { REPS } from './bars.mjs';
import { launchProblems, runHashProblems, joinGrades } from './score-bench.mjs';
import { afBars, verdictOf, report } from './bars-af.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const refuse = (m) => { console.log(`VOID (scorer refused): ${m}`); process.exit(2); };
const ids = expectedIds(await loadLive40());
const runs = { C: {}, T: {} };
for (const a of ['C', 'T']) for (const r of REPS) {
    const f = path.join(root, 'runs', `b1${a.toLowerCase()}${r}.json`);
    if (!fs.existsSync(f)) refuse(`${f} missing`);
    runs[a][r] = readJson(f);
    const miss = ids.filter((id) => !runs[a][r][id]?.spoken || runs[a][r][id].transientError);
    if (miss.length) refuse(`${a} rep ${r}: ${miss.length} ids without an answer (${miss.slice(0, 5).join(',')})`);
}
const recFile = path.join(root, 'keyhold', 'build-record-b1.json');
if (!fs.existsSync(recFile)) refuse(`${recFile} missing`);
const hp = runHashProblems(readJson(recFile), (a, r) => path.join(root, 'runs', `b1${a.toLowerCase()}${r}.json`));
if (hp.length) refuse(hp.join(' | '));
const key = readJson(path.join(root, 'keyhold', 'key-b1.json'));
const pairsPath = (tag) => path.join(root, 'blind', `pairs.${tag.replace(/\.g\d$/, '')}.json`);
const verdictsPath = (tag) => path.join(root, 'grade', 'verdicts', `verdicts.${tag}.json`);
const tags = [1, 2, 3].flatMap((k) => [`blind-${k}.g1`, `blind-${k}.g2`]);
for (const t of tags) if (!fs.existsSync(verdictsPath(t))) refuse(`${verdictsPath(t)} missing`);
const launches = path.join(root, 'grade', 'launches.jsonl');
const lp = launchProblems(fs.existsSync(launches) ? fs.readFileSync(launches, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)) : [], tags, pairsPath, verdictsPath);
if (lp.length) refuse(`grader launch records are not clean: ${lp.join(' | ')}`);
const pairsByFile = Object.fromEntries([1, 2, 3].map((k) => [k, readJson(pairsPath(`blind-${k}.g1`)).items]));
const verdicts = Object.fromEntries(tags.map((t) => [t, readJson(verdictsPath(t))]));
const { grades, problems } = joinGrades(pairsByFile, key, verdicts, ids);
if (problems.length) refuse(`the join is not clean: ${problems.slice(0, 8).join(' | ')}`);

const bars = afBars(runs, grades, ids);
for (const b of bars) console.log(`${b.pass ? 'PASS' : 'FAIL'} ${b.id.padEnd(6)} ${b.detail}`);
const v = verdictOf(bars);
console.log(`VERDICT: ${v.verdict}${v.why ? ` (${v.why})` : ''}`);
const rp = report(runs, ids);
console.log('report (not bars):', JSON.stringify(rp));
fs.writeFileSync(path.join(root, 'score-af.result.json'), JSON.stringify({ at: new Date().toISOString(), grader: 'claude-opus-5-5 --setting-sources project,local', bars, verdict: v, report: rp }, null, 1));
