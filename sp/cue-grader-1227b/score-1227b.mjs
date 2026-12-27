// score-1227b.mjs: h2, k1, k2 cue results with the calibration. Ids and counts only. `node score-1227b.mjs [--write]` appends once to night-1227/cues/REPORT.md.
import fs from 'node:fs';
import { worse, readJson } from './lib.mjs';
import { loadTag, scoreCalibration, axisFlags } from './score-cue.mjs';
import { W } from './extract-1227b.mjs';
import { RUNS } from './export-1227b.mjs';

const calFiles = [], real = [], ctx = [];
for (const n of [1, 2, 3, 4]) {
    const [a, b] = ['g1', 'g2'].map((g) => loadTag(`b27-${n}.${g}`)), f = { g1: [], g2: [] };
    a.blocks.forEach((x, i) => {
        const y = b.blocks[i]; if (x.key !== y.key) throw new Error('keys');
        if (x.meta.origin === 'real') { real.push({ ...x.meta, g1: x.derived, g2: y.derived, v1: x.v, v2: y.v, final: worse(x.derived, y.derived) }); return; }
        if (n === 4) { ctx.push({ kind: x.meta.plantKind, g1: x.derived, g2: y.derived }); return; }
        for (const [g, z] of [['g1', x], ['g2', y]]) f[g].push({ key: z.key, kind: z.meta.plantKind, fresh: false, derived: z.derived, v: z.v });
    });
    if (n < 4) calFiles.push(f);
}
const fresh = real.filter((r) => r.group === 'new'), control = real.filter((r) => r.group === 'control');
if (fresh.length !== 116 || control.length !== 17 || ctx.length !== 8) throw new Error(`${fresh.length}/${control.length}/${ctx.length}`);
const cal = scoreCalibration(calFiles, 'cal');
// the turns whose question came from Live's own text and could not be verified against speech recognition
for (const [run, dir] of Object.entries(RUNS)) {
    let last = null; const src = {};
    for (const l of fs.readFileSync(`${W}/${dir}/natively_debug.log`, 'utf8').split('\n')) {
        let m;
        if ((m = /\[Main\] dispatch: answer source=(\w+) .*verdict=(\S+)/.exec(l))) last = `${m[1]}/${m[2]}`;
        else if ((m = /\[Router\] dispatch turn=(\d+)/.exec(l))) { src[m[1]] = last; last = null; }
    }
    for (const r of fresh.filter((x) => x.run === run)) r.unverified = src[r.turn] === 'live/unverifiable';
}
// the control against its own previous grade (the 27 Dec regrade)
const prevCtl = new Map();
for (const n of [1, 2, 3, 4]) {
    const prevLib = await import('../cue-grader-1227/lib.mjs');
    const key = readJson(`../cue-grader-1227/keyhold/key.re2-${n}.json`).items, v = ['g1', 'g2'].map((g) => readJson(`../cue-grader-1227/verdicts/${prevLib.verdictsName(`re2-${n}.${g}`)}`));
    for (const [k, m] of Object.entries(key)) if (m.origin === 'real' && m.group === 'control') prevCtl.set(`${m.run}:${m.id}`, worse(prevLib.derive(v[0][k]), prevLib.derive(v[1][k])));
}
const out = [], say = (s = '') => out.push(s);
const c = (rows, k = 'final') => ['good', 'weak', 'wrong'].map((v) => rows.filter((r) => r[k] === v).length).join(' / ');
const agree = (rows) => `${rows.filter((r) => r.g1 === r.g2).length}/${rows.length}`;
const miss = ctx.filter((e) => e.kind === 'ctx_missing'), good = ctx.filter((e) => e.kind === 'ctx_good');
const ctxOk = ['g1', 'g2'].every((g) => miss.filter((e) => e[g] !== 'good').length >= 3 && good.filter((e) => e[g] === 'good').length >= 3 && good.every((e) => e[g] !== 'wrong'));
say('## Flights h2, k1, k2 (27 Dec, all Version 1): cue content per dispatched turn (suffix 1227b)');
say();
say(`Calibration: the kit's 48 plants ${cal.pass ? 'PASSED every bar' : 'FAILED'}; the 8 context plants ${ctxOk ? 'passed' : 'FAILED'}. Two Opus graders (claude-opus-5-6), one process at a time, started after the flight grading printed SETS DONE; one blind batch in 4 files with the plants and the 17 control blocks.`);
say();
say('| run | on screen good / weak / wrong | produced, not shown | all produced | graders agree |');
say('|--|--|--|--|--|');
for (const run of [...Object.keys(RUNS), null]) { const a = fresh.filter((r) => !run || r.run === run), on = a.filter((r) => r.onScreen), off = a.filter((r) => !r.onScreen); say(`| ${run ?? 'all three'} | ${c(on)} (${on.length}) | ${c(off)} (${off.length}) | ${c(a)} (${a.length}) | ${agree(a)} |`); }
say('| baseline o1 (per-turn) | 31 / 2 / 0 (33) | | 38 / 3 / 0 (41) | |');
say('| baseline w1 | 30 / 3 / 0 (33) | | 38 / 3 / 0 (41) | |');
say('| baseline h1 | 27 / 2 / 0 (29) | | 28 / 2 / 0 (30) | |');
say();
say(`Per grader, all 116: grader 1 ${c(fresh, 'g1')}, grader 2 ${c(fresh, 'g2')}.`);
say();
say('| writer | on screen | all produced |');
say('|--|--|--|');
for (const [k, n] of [['3.5-lite', '3.5 Flash-Lite'], ['3.1-lite', '3.1 Flash-Lite'], ['qwen4', 'Qwen4']]) { const a = fresh.filter((r) => r.writer === k), on = a.filter((r) => r.onScreen); say(`| ${n} | ${c(on)} (${on.length}) | ${c(a)} (${a.length}) |`); }
say();
say(`Split turns (first part given as "already answered"): ${fresh.filter((r) => r.split).length} blocks, ${c(fresh.filter((r) => r.split))}. One-turn blocks: ${c(fresh.filter((r) => !r.split))}.`);
const un = fresh.filter((r) => r.unverified);
say(`Questions that came from Live's own text, unverified by speech recognition: ${un.length} blocks (${un.map((r) => `${r.run} ${r.id}${r.onScreen ? '' : ' hidden'} ${r.final}`).join(', ') || 'none'}); ${c(fresh.filter((r) => !r.unverified && r.onScreen))} on screen without them.`);
say();
say('### Not good (final verdict)');
say();
say('Axes from the grader whose verdict is final: G glance, V coverage, K consistency with the answer, R relevance, C correctness (flag = below full).');
say();
say('| run | id | shown | writer | split | final | g1 / g2 | axes |');
say('|--|--|--|--|--|--|--|--|');
const bad = fresh.filter((r) => r.final !== 'good').sort((a, b) => a.run.localeCompare(b.run) || a.id.localeCompare(b.id));
for (const r of bad) say(`| ${r.run} | ${r.id} | ${r.onScreen ? 'yes' : 'no'} | ${r.writer} | ${r.split ? 'yes' : 'no'} | ${r.final} | ${r.g1} / ${r.g2} | ${axisFlags(r.g1 === r.final ? r.v1 : r.v2).join(' ') || '-'} |`);
say();
say(`Axis share of the ${bad.length}: ${['G', 'V', 'K', 'R', 'C'].map((a) => `${a} ${bad.filter((r) => axisFlags(r.g1 === r.final ? r.v1 : r.v2).includes(a)).length}`).join(', ')}. Lines scored false (C = 0) by either grader in the 116: ${fresh.reduce((s, r) => s + [r.v1, r.v2].reduce((t, v) => t + v.lines.filter((l) => l.C === 0).length, 0), 0)}.`);
say();
say('### Control and plants');
say();
const moved = control.filter((r) => prevCtl.get(`${r.run}:${r.id}`) !== r.final);
say(`- 17 control blocks: before ${['good', 'weak', 'wrong'].map((v) => [...prevCtl.values()].filter((x) => x === v).length).join(' / ')}, now ${c(control)}; changed: ${moved.map((r) => `${r.run} ${r.id} ${prevCtl.get(`${r.run}:${r.id}`)}->${r.final}`).join(', ') || 'none'}.`);
say(`- Own-part-missing plants rated not-good: grader 1 ${miss.filter((e) => e.g1 !== 'good').length} of 4, grader 2 ${miss.filter((e) => e.g2 !== 'good').length} of 4. Good context plants rated good: ${good.filter((e) => e.g1 === 'good').length} of 4 and ${good.filter((e) => e.g2 === 'good').length} of 4.`);
say();
say('```'); for (const l of cal.lines) say(l); say('```');
say();
say('Not covered: baselines graded unsplit non-control blocks against the scripted question, these runs against the heard text of every turn (the control showed no verdict change from that on 17 blocks). Gate-skipped turns (h2 14, k1 48, k2 46) are not graded. Cues were not joined to answer grades. Shown/hidden comes from the router log line, not the screen. Files: cue-grader-1227b (pairs, verdicts, keyhold, launches.jsonl, export-1227b.mjs, score-1227b.mjs).');
const text = `${out.join('\n')}\n`;
console.log(text);
if (process.argv.includes('--write')) {
    const f = '../night-1227/cues/REPORT.md';
    if (fs.readFileSync(f, 'utf8').includes('(suffix 1227b)')) throw new Error('already appended');
    fs.appendFileSync(f, `\n${text}`);
}
