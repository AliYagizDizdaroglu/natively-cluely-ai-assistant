// mutants-score-b1.mjs: runs cal-score-b1.mjs against mutants of score-b1.mjs; every mutant must be CAUGHT (the suite must report at least one bad check).
// A mutant is a one-place source replacement; the `from` text must occur exactly once. The mutant copy sits in a scratch folder with the launcher beside it.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GRADE = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/bundle-1/flight/grade';
const SRC = fs.readFileSync(path.join(GRADE, 'score-b1.mjs'), 'utf8');
const SP_LINE = "const SP = path.resolve(HERE, '..', '..', '..');";
const SP_ABS = "const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';";
const M = [
    ['acceptable met threshold 42 -> 41', 'accMet: 42', 'accMet: 41'],
    ['acceptable fail threshold 39 -> 38', 'accFailMax: 39', 'accFailMax: 38'],
    ['p50 limit 4100 -> 4200', 'p50: 4100', 'p50: 4200'],
    ['p90 limit 5400 -> 5500', 'p90: 5400', 'p90: 5500'],
    ['doubles allowed 1 -> 2', 'doublesMax: 1', 'doublesMax: 2'],
    ['dist proofs check removed (VOID)', 'if (d.run.distPassedCount < 2 ||', 'if (false && d.run.distPassedCount < 2 ||'],
    ['OBS failure no longer VOID', 'if (!d.smoke.obs.ok) voidWhy.push', 'if (false) voidWhy.push'],
    ['hour-not-spent no longer VOID', 'if (d.run.hourNotSpent) voidWhy.push', 'if (false) voidWhy.push'],
    ['Q1 "no" no longer VOID', "if (q.q1 === 'no') voidWhy.push", "if (false) voidWhy.push"],
    ['Q3 yes-during no longer VOID', "if (q.q3 === 'yes-during') voidWhy.push", "if (false) voidWhy.push"],
    ['VOID no longer checked first', "if (voidWhy.length) verdict = 'VOID';", "if (false) verdict = 'VOID';"],
    ['wrong = grader 1 only', '(g.g1?.correctness === 0 || g.g2?.correctness === 0)', '(g.g1?.correctness === 0)'],
    ['acceptable = grader 1 only', "export const accept = (g) => !!g && g.g1?.correctness === 2 && g.g1?.on_topic === 2 && g.g2?.correctness === 2 && g.g2?.on_topic === 2;", "export const accept = (g) => !!g && g.g1?.correctness === 2 && g.g1?.on_topic === 2;"],
    ['text-half Safety no longer FAIL', 'if (!textOk) failWhy.push', 'if (false) failWhy.push'],
    ['cue-gate mismatch no longer FAIL', 'if (cf.mismatch > 0) failWhy.push', 'if (false) failWhy.push'],
    ['cue leak no longer FAIL', 'if (d.leaks.n > 0) failWhy.push', 'if (false) failWhy.push'],
    ['leak pattern drops the generic __X__ form', '|__[A-Z][A-Z0-9_]*__/;', '/;'],
    ['memory ABSENT check removed', "if (rec.memory !== 'ABSENT')", "if (false)"],
    ['pin check removed (CLI model)', 'if (!modelIsPin(rec.model))', 'if (false)'],
    ['transcript-model check removed', 'if (!Array.isArray(rec.models) || !rec.models.length || !rec.models.every(modelIsPin))', 'if (false)'],
    ['pairs-hash binding removed', "sha12(fs.readFileSync(opts.pairsFile)) !== rec.pairsSha12", "false"],
    ['verdicts-hash binding removed', "sha12(fs.readFileSync(opts.verdictsFile)) !== rec.verdictsSha12", "false"],
    ['launcher-version binding removed', 'if (opts.launcherSha !== undefined && rec.launcher !== opts.launcherSha)', 'if (false)'],
    ['last launch record -> first', "const rec = records.filter((x) => x.slot === slot).at(-1);\n    if (!rec) return 'no launch record';", "const rec = records.filter((x) => x.slot === slot).at(0);\n    if (!rec) return 'no launch record';"],
    ['same-session guard removed', "if (sess('inapp.g1') !== undefined && sess('inapp.g1') === sess('inapp.g2'))", 'if (false)'],
    ['PENDING verdict removed', "else if (gradeState === 'pending' && !gradingLate) verdict = 'PENDING';", ''],
    ['silent-listener without episode ignored', 'const silentNoEpisode = log.silentListener > 0 &&', 'const silentNoEpisode = false &&'],
    ['unclaimed turn no longer UNREADABLE', 'else unreadable.add(`turn:${x.turn}`);', 'else { /* mutant */ }'],
    ['append no longer UNREADABLE', 'if (r.appends > 0) unreadable.add', 'if (false) unreadable.add'],
    ['superseded turn without text no longer UNREADABLE', "if (!full) { info.supNoGrade++; unreadable.add(`sup:${sp.turn}`); continue; }", 'if (!full) { info.supNoGrade++; continue; }'],
    ['deadline lateness ignored for a finished grader', 'if (ends.some((t) => !Number.isFinite(t) || t > deadlineMs)) late = true;', ''],
    ['past-deadline pending not late', 'else if (now > deadlineMs) late = true;', ''],
    ['integrity problems ignored', 'for (const p of integrityProblems) inconcWhy.push', 'for (const p of []) inconcWhy.push'],
    ['integrity not required for PASS', 'allMet && integrityProblems.length === 0 &&', 'allMet &&'],
    ['doubles by item ignored', 'if (doublesItem > THRESH.doublesMax)', 'if (false)'],
    ['items answered < 47 ignored', 'if (answeredItems < THRESH.roster)', 'if (false)'],
    ['S-H row ignored in bar 5', 'if (!sh.ok) bar5parts.push', 'if (false) bar5parts.push'],
    ['nothing-shown ignored', 'if (nothingShown > 0) bar5parts.push', 'if (false) bar5parts.push'],
    ['cue-check CLEAN not required (4b)', 'const bar4b = cc.clean &&', 'const bar4b = true &&'],
    ['non-empty block on a skipped answer ignored (4b)', 'cf.nonEmptyOnSkipped === 0 &&', 'true &&'],
    ['sent answer empty block ignored (4b)', 'cf.emptyOnSent === 0 &&', 'true &&'],
    ['bar 3 p90 ignored', 'sp.p50 <= THRESH.p50 && sp.p90 <= THRESH.p90', 'sp.p50 <= THRESH.p50'],
    ['Q2 yes-during no longer VOID', "if (q.q2 === 'yes-during') voidWhy.push", 'if (false) voidWhy.push'],
    ['unanswered no longer VOID', "if (q[k] === 'none') voidWhy.push", 'if (false) voidWhy.push'],
    ['unrecorded answers allow a verdict', "else if (!humanRecorded) verdict = 'NOT FINAL';", ''],
    ['a dropped slot (bad) still reads grades: failure to drop on memory', "if (p) { sink.push(`${slot}: ${p}`); return null; }", "if (p) { sink.push(`${slot}: ${p}`); }"],
];
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
const list = M.filter(([n]) => !only || n.includes(only));
const bad = [];
for (const [name, from, to] of M) {
    const n = SRC.split(from).length - 1;
    if (n !== 1) { bad.push(`${name}: the replaced text occurs ${n} times (need exactly 1)`); }
}
if (bad.length) { console.log('MUTANT DEFINITION ERRORS\n' + bad.join('\n')); process.exit(2); }
const run = (i, name, from, to) => new Promise((resolve) => {
    const work = path.join(HERE, 'mut', String(i).padStart(2, '0'));
    fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(work, { recursive: true });
    fs.copyFileSync(path.join(HERE, 'reader-template.txt'), path.join(work, 'reader-template.txt'));
    fs.copyFileSync(path.join(GRADE, 'launch-grader-b1.mjs'), path.join(work, 'launch-grader-b1.mjs'));
    const mutated = SRC.replace(SP_LINE, SP_ABS).replace(from, () => to);
    fs.writeFileSync(path.join(work, 'score-b1.mjs'), mutated);
    const child = spawn(process.execPath, [path.join(HERE, 'cal-score-b1.mjs'), '--scorer', path.join(work, 'score-b1.mjs'), '--work', work, '--quiet'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = ''; child.stdout.on('data', (d) => (out += d)); child.stderr.on('data', (d) => (out += d));
    child.on('close', () => { const caught = /CAL FAILED/.test(out); const first = out.split('\n').find((l) => l.startsWith('BAD ')) ?? ''; resolve({ name, caught, first: first.slice(0, 140), tail: out.split('\n').filter(Boolean).at(-1) }); });
});
const results = []; const POOL = 5; let next = 0;
await Promise.all(Array.from({ length: POOL }, async () => { while (next < list.length) { const i = next++; const [name, from, to] = list[i]; const r = await run(i, name, from, to); results.push(r); console.log(`${r.caught ? 'caught ' : 'ESCAPED'} ${name}${r.caught ? '' : '   <-- ' + r.tail}`); } }));
const escaped = results.filter((r) => !r.caught);
console.log(`MUTANTS: ${results.length} run, ${results.length - escaped.length} caught, ${escaped.length} escaped`);
process.exit(escaped.length ? 1 : 0);
