// score-1227.mjs: calibration (the kit's bars, on the 48 plants inside the mixed batch) and the flight blocks' results. Ids and counts only. `node score-1227.mjs [--write]` (--write puts REPORT.md).
import fs from 'node:fs';
import { worse } from './lib.mjs';
import { loadTag, scoreCalibration, axisFlags, AXES } from './score-cue.mjs';
import { extract, RUNS_1227 } from './export-1227.mjs';
const REPAIR = { 'o1:E06': 'E07', 'w1:E06': 'E07', 'w1:E13': 'E14' };   // the same map as fix-1227.mjs (that file writes on import)

const calFiles = [], real = [];
for (const base of ['mix-1', 'mix-2', 'mix-3', 'fix-1']) {
    const [a, b] = ['g1', 'g2'].map((g) => loadTag(`${base}.${g}`));
    const f = { g1: [], g2: [] };
    a.blocks.forEach((x, i) => {
        const y = b.blocks[i]; if (x.key !== y.key) throw new Error(`${base}: keys do not line up`);
        if (x.meta.origin === 'plant') { for (const [g, z] of [['g1', x], ['g2', y]]) f[g].push({ key: z.key, kind: z.meta.plantKind, fresh: false, derived: z.derived, v: z.v }); return; }
        if (base !== 'fix-1' && REPAIR[`${x.meta.run}:${x.meta.id}`]) return;   // filed under the wrong item: not counted (re-graded in fix-1)
        real.push({ ...x.meta, lines: x.cues.length, g1: x.derived, g2: y.derived, v1: x.v, v2: y.v, final: worse(x.derived, y.derived), contested: x.derived !== y.derived });
    });
    if (base !== 'fix-1') calFiles.push(f);
}
if (real.length !== 112) throw new Error(`${real.length} flight blocks, expected 112`);
const cal = scoreCalibration(calFiles, 'cal');

const out = [];
const say = (s = '') => out.push(s);
const count = (rows, k) => ['good', 'weak', 'wrong'].map((c) => rows.filter((r) => r[k] === c).length);
const trip = (a) => a.join(' / ');
const table = (groups) => {
    say('| set | graded | grader 1 good/weak/wrong | grader 2 good/weak/wrong | final (worse of two) | agreement |');
    say('|--|--|--|--|--|--|');
    for (const [name, rows] of groups) say(rows.length ? `| ${name} | ${rows.length} | ${trip(count(rows, 'g1'))} | ${trip(count(rows, 'g2'))} | ${trip(count(rows, 'final'))} | ${rows.filter((r) => !r.contested).length}/${rows.length} (${Math.round((100 * rows.filter((r) => !r.contested).length) / rows.length)}%) |` : `| ${name} | 0 | - | - | - | - |`);
};
const RUNS = ['o1', 'w1', 'h1'], NAME = { o1: 'o1 (Version 1)', w1: 'w1 (Version 2)', h1: 'h1 (Version 2)' };
const on = real.filter((r) => r.onScreen), off = real.filter((r) => !r.onScreen);
const skipped = Object.fromEntries(RUNS.map((r) => [r, extract(r).skipped]));

say('# Cue content grading, flights o1 / w1 / h1 (26 Dec), graded 27 Dec (ids and counts only)');
say();
say(`Calibration: ${cal.pass ? 'PASSED every bar' : 'FAILED'} (48 planted blocks, mixed into the same batch). Graders: Opus, \`claude-opus-5-6\`, two independent blind sessions per file, one at a time.`);
say();
say('## Shown on screen in the flight');
table([...RUNS.map((r) => [NAME[r], on.filter((x) => x.run === r)]), ['all three', on]]);
say();
say('## Produced but not shown (the hidden pipeline answer behind a Live answer)');
table([...RUNS.map((r) => [NAME[r], off.filter((x) => x.run === r)]), ['all three', off]]);
say();
say('## All produced blocks (matches the flight report cue line)');
table([...RUNS.map((r) => [NAME[r], real.filter((x) => x.run === r)]), ['all three', real]]);
say();
say(`Gate-skipped turns (no cue asked, not graded): ${RUNS.map((r) => `${r} ${skipped[r]}`).join(', ')}. Empty blocks on turns where cues were asked: 0.`);
say();
say('## By the model that wrote the answer');
const W = [['3.5-lite', '3.5 Flash-Lite'], ['3.1-lite', '3.1 Flash-Lite'], ['qwen4', 'Qwen4 (local)']];
say('On screen:'); say(); table(W.map(([k, n]) => [n, on.filter((x) => x.writer === k)])); say();
say('All produced:'); say(); table(W.map(([k, n]) => [n, real.filter((x) => x.writer === k)]));
say();
say('## Ids that were weak or wrong (final verdict)');
say();
say('Axes, from the grader whose verdict is final (grader 1 on a tie): G glance, V coverage, K consistency with the answer, R relevance, C correctness (a flag means below full).');
say();
say('| run | id | shown | writer | final | g1 / g2 | axes |');
say('|--|--|--|--|--|--|--|');
const bad = real.filter((r) => r.final !== 'good').sort((a, b) => a.run.localeCompare(b.run) || a.id.localeCompare(b.id));
const explain = (r) => (r.g1 === r.final ? r.v1 : r.v2);
for (const r of bad) say(`| ${r.run} | ${r.id} | ${r.onScreen ? 'yes' : 'no'} | ${r.writer} | ${r.final} | ${r.g1} / ${r.g2} | ${axisFlags(explain(r)).join(' ') || '-'} |`);
say();
say(`Axis share among the ${bad.length} not-good blocks: ${AXES.map((a) => `${a} ${bad.filter((r) => axisFlags(explain(r)).includes(a)).length}`).join(', ')}.`);
const lineStat = (rows, ax) => { const l = rows.flatMap((r) => [...r.v1.lines, ...r.v2.lines]); return (l.reduce((s, x) => s + x[ax], 0) / l.length).toFixed(2); };
const blockStat = (rows, ax) => (rows.flatMap((r) => [r.v1[ax], r.v2[ax]]).reduce((s, x) => s + x, 0) / (2 * rows.length)).toFixed(2);
say(`Per-axis means of both graders, on-screen blocks: R ${lineStat(on, 'R')}, C ${lineStat(on, 'C')}, G ${lineStat(on, 'G')}, V ${blockStat(on, 'V')}, K ${blockStat(on, 'K')}. Lines with C = 0 from either grader (all 112 blocks): ${real.reduce((s, r) => s + [r.v1, r.v2].reduce((t, v) => t + v.lines.filter((l) => l.C === 0).length, 0), 0)}.`);
say();
say('## Re-paired blocks');
say();
say('The harness filed three answers under the small-talk item before the real question. Verified in the logs: the only dispatch came after the next item started and follows its speech. The first grades (wrong question) are discarded; the blocks were re-paired and graded again in a separate 3-item file (no plants in that file).');
say();
say('| run | filed as | really | shown | final | g1 / g2 |');
say('|--|--|--|--|--|--|');
for (const r of real.filter((x) => x.filedAs)) say(`| ${r.run} | ${r.filedAs} | ${r.id} | ${r.onScreen ? 'yes' : 'no'} | ${r.final} | ${r.g1} / ${r.g2} |`);
say();
say('## Calibration (the kit\'s bars, per grader)');
say();
say('```'); for (const l of cal.lines) say(l); say('```');
const notes = fs.readFileSync('./notes-1227.txt', 'utf8');
say(); say(notes.trim());
const text = `${out.join('\n')}\n`;
console.log(text);
if (process.argv.includes('--write')) fs.writeFileSync('REPORT.md', text);
