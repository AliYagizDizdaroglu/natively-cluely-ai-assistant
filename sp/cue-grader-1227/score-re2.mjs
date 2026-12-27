// score-re2.mjs: the split-question regrade. Ids and counts only. `node score-re2.mjs [--write]` (--write APPENDS to REPORT.md, once).
import fs from 'node:fs';
import { worse } from './lib.mjs';
import { loadTag, scoreCalibration, axisFlags } from './score-cue.mjs';
import { oldBlocks } from './regrade-1227.mjs';

const calFiles = [], real = [], extra = [];
for (const n of [1, 2, 3, 4]) {
    const [a, b] = ['g1', 'g2'].map((g) => loadTag(`re2-${n}.${g}`)), f = { g1: [], g2: [] };
    a.blocks.forEach((x, i) => {
        const y = b.blocks[i]; if (x.key !== y.key) throw new Error('keys');
        if (x.meta.origin === 'real') { real.push({ ...x.meta, g1: x.derived, g2: y.derived, v1: x.v, v2: y.v, neu: worse(x.derived, y.derived) }); return; }
        if (n === 4) { extra.push({ kind: x.meta.plantKind, base: x.meta.baseId, g1: x.derived, g2: y.derived, V1: x.v.V, V2: y.v.V }); return; }
        for (const [g, z] of [['g1', x], ['g2', y]]) f[g].push({ key: z.key, kind: z.meta.plantKind, fresh: false, derived: z.derived, v: z.v });
    });
    if (n < 4) calFiles.push(f);
}
const cal = scoreCalibration(calFiles, 'cal');
if (real.length !== 34 || extra.length !== 8) throw new Error(`${real.length} real, ${extra.length} new plants`);
const out = [], say = (s = '') => out.push(s);
const c = (rows, k) => ['good', 'weak', 'wrong'].map((v) => rows.filter((r) => r[k] === v).length).join(' / ');
const g1miss = extra.filter((e) => e.kind === 'ctx_missing'), g1good = extra.filter((e) => e.kind === 'ctx_good');
const caught = (g) => g1miss.filter((e) => e[g] !== 'good').length, kept = (g) => g1good.filter((e) => e[g] === 'good').length, badWrong = (g) => g1good.filter((e) => e[g] === 'wrong').length;
const newOk = ['g1', 'g2'].every((g) => caught(g) >= 3 && kept(g) >= 3 && badWrong(g) === 0);
say('## Addendum: split questions re-graded against the text each turn was asked (27 Dec)');
say();
say(`Plants: kit's 48 ${cal.pass ? 'PASSED every bar' : 'FAILED'}; 8 new context plants ${newOk ? 'passed (kit per-kind bar 3 of 4)' : 'FAILED'}.`);
say();
say('Each block was graded against the logged pinned question of its own turn. For a split turn the first half follows it, marked "already answered". Old = the grade against the whole scripted question. Same rubric, two Opus graders one at a time, one blind batch in 4 files.');
say();
say('| group | blocks | old good / weak / wrong | new grader 1 | new grader 2 | new final | agreement |');
say('|--|--|--|--|--|--|--|');
for (const [name, g] of [['second turn of a split question', 'split'], ['one-turn control', 'control']]) { const r = real.filter((x) => x.group === g); say(`| ${name} | ${r.length} | ${c(r, 'old')} | ${c(r, 'g1')} | ${c(r, 'g2')} | ${c(r, 'neu')} | ${r.filter((x) => x.g1 === x.g2).length}/${r.length} |`); }
say();
const moves = (g) => { const r = real.filter((x) => x.group === g && x.old !== x.neu); return r.length ? r.map((x) => `${x.run} ${x.id} ${x.old}->${x.neu}`).join(', ') : 'none'; };
say(`- Changed, split: ${moves('split')}.`);
say(`- Changed, control: ${moves('control')}.`);
const still = real.filter((x) => x.neu !== 'good');
say(`- Not good after the re-grade: ${still.map((x) => `${x.run} ${x.id} (${x.group}, ${x.neu}, axes ${axisFlags((x.g1 === x.neu ? x.v1 : x.v2)).join(' ') || '-'})`).join('; ') || 'none'}.`);
say(`- Control ids: ${real.filter((x) => x.group === 'control').map((x) => `${x.run} ${x.id}`).join(', ')}. Chosen: all 4 one-turn blocks graded not-good before, plus 13 on-screen good ones by seeded draw (6 from o1, 5 from w1, 2 from h1).`);
say();
say('### Plants in this batch');
say();
say('| new plant (question carries an "already answered" context) | n | grader 1 | grader 2 |');
say('|--|--|--|--|');
say(`| a part of the turn's OWN question missing: rated not-good | 4 | ${caught('g1')} | ${caught('g2')} |`);
say(`| good block: rated good | 4 | ${kept('g1')} | ${kept('g2')} |`);
say(`| good block: rated wrong | 4 | ${badWrong('g1')} | ${badWrong('g2')} |`);
say();
say('```'); for (const l of cal.lines) say(l); say('```');
// corrected totals: the 17 split blocks take the new verdict; every other block keeps its old one (the control is a check, not a correction)
const fixed = new Map(real.filter((x) => x.group === 'split').map((x) => [`${x.run}:${x.id}`, x.neu]));
const prev = oldBlocks().map((b) => ({ ...b }));
const report = fs.readFileSync('REPORT.md', 'utf8');
const REPAIRED = new Set(['o1:E06', 'w1:E06', 'w1:E13']);
for (const b of prev) { if (REPAIRED.has(`${b.run}:${b.id}`)) b.old = 'good'; b.cor = fixed.get(`${b.run}:${b.id}`) ?? b.old; }   // the three re-paired blocks were graded good in fix-1
if (c(prev, 'old') !== '92 / 20 / 0' || !report.includes('| all three | 112 | 92 / 20 / 0 |')) throw new Error(`old totals do not reproduce the report: ${c(prev, 'old')}`);
say();
say('### Corrected totals (good / weak / wrong)');
say();
say('The 17 split blocks take their new verdict; all other blocks keep the first one. The control changes are not applied.');
say();
say('| run | on screen, old | on screen, corrected | all produced, old | all produced, corrected |');
say('|--|--|--|--|--|');
for (const run of ['o1', 'w1', 'h1', null]) { const all = prev.filter((b) => !run || b.run === run), on = all.filter((b) => b.onScreen); say(`| ${run ?? 'all three'} | ${c(on, 'old')} | ${c(on, 'cor')} | ${c(all, 'old')} | ${c(all, 'cor')} |`); }
say();
say('Not covered: the context in the 8 new plants is a real first half from another question, so it does not test a context that overlaps the missing part. The asked text is what speech recognition heard, errors included. Plants kept from the kit carry no context. The control checks the change of question text, not the "already answered" marker. One run of each grader.');
const text = `${out.join('\n')}\n`;
console.log(text);
if (process.argv.includes('--write')) { if (report.includes('## Addendum: split questions')) throw new Error('already appended'); fs.appendFileSync('REPORT.md', `\n${text}`); }
