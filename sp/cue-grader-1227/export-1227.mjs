// export-1227.mjs: extraction for the 26 Dec flights (o1, w1, h1) and the ONE mixed blind batch (flight blocks + the kit's 48 plants). Read-only on the runs; prints ids and counts only.
//   node export-1227.mjs            counts only (nothing written)
//   node export-1227.mjs --write    writes pairs\ (3 files) and keyhold\ (never overwrites)
// Differences from extract.mjs/export.mjs: the Router turn is now opened by "[Router] dispatch turn=N" and its decision line may come anywhere later, so a cue line is joined by dispatch segment, not by
// "closed by the next Router line". On a shown=live turn [Answer] full: is Live's text (never carries cues): the cue block belongs to the hidden pipeline answer, taken from the [RouterAnswer] shadow line.
import fs from 'node:fs';
import { dirsOf, readJson, writeJson, shuffled, shapeFlags, pairsProblem, pairsName, verdictsName, sha12 } from './lib.mjs';

const W = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5/electron/test/golden/interview60.runs';
export const RUNS_1227 = { o1: '2026-12-26T09-52-53-o1-v1', w1: '2026-12-26T08-56-49-w1-v2', h1: '2026-12-26T20-15-36-h1-v2' };
export const REPORT_LINE = { o1: { present: 41, skipped: 49 }, w1: { present: 41, skipped: 49 }, h1: { present: 30, skipped: 16 } };
const MODEL = { 'gemini-3.5-flash-lite': '3.5-lite', 'gemini-3.1-flash-lite': '3.1-lite', 'qwen-local': 'qwen4' };

export function extract(run) {
    const d = `${W}/${RUNS_1227[run]}`, tl = readJson(`${d}/interview60.timeline.json`);
    const pairs = readJson(`${d}/interview60.judge.pairs.json`).items, answeredBy = readJson(`${d}/interview60.judge.answeredBy.json`);
    const L = fs.readFileSync(`${d}/natively_debug.log`, 'utf8').split('\n');
    const stamp = (l) => { const m = /^(\S+Z) /.exec(l); return m ? Date.parse(m[1]) : null; };
    const items = [...tl.items].sort((a, b) => a.playedAt - b.playedAt);
    const windowId = (ts) => { let id = null; for (const it of items) { if (it.playedAt <= ts) id = it.id; else break; } return id; };
    const shown = {}, shadow = {}, seg = {}, rows = [];
    let turn = null;
    L.forEach((l, n) => {
        let m;
        if ((m = /\[Router\] turn=(\d+) route=\S+ reason=\S+ .*shown=(pipeline|live)/.exec(l))) shown[m[1]] = m[2];
        else if ((m = /\[RouterAnswer\] (\{.*)$/.exec(l))) { const j = JSON.parse(m[1]); if (j.kind === 'appended') throw new Error(`${run}: turn ${j.turn} was appended; the extraction does not handle that`); if (j.kind === 'shadow') shadow[j.turn] = j.text; }
        else if ((m = /\[Router\] dispatch turn=(\d+) at=\d+ q_at=(\d+)/.exec(l))) { turn = +m[1]; if (seg[turn]) throw new Error(`${run}: turn ${turn} dispatched twice`); seg[turn] = { q: +m[2], fulls: [], src: [], cues: 0 }; }
        else if ((m = /\[Answer\] full: (.*)$/.exec(l))) seg[turn]?.fulls.push(JSON.parse(m[1]));
        else if ((m = /\[Main\] answer source: (\S+) \((?:hedge|fallback)\)$/.exec(l))) seg[turn]?.src.push(m[1]);
        else if ((m = /\[Answer\] cues: (.*)$/.exec(l))) { if (seg[turn]) seg[turn].cues++; rows.push({ n, ts: stamp(l), turn, cues: JSON.parse(m[1]) }); }
    });
    const inWindow = rows.filter((r) => r.ts >= tl.startedMs && r.ts <= tl.endedMs + 120000);
    const present = inWindow.filter((r) => r.cues.length), skipped = inWindow.length - present.length;
    const blocks = present.map((r) => {
        const s = seg[r.turn], sh = shown[r.turn];
        if (!s || !sh) throw new Error(`${run}: log line ${r.n + 1} has no turn or no Router decision`);
        if (s.cues !== 1 || s.fulls.length !== 1) throw new Error(`${run}: turn ${r.turn} has ${s.cues} cue lines and ${s.fulls.length} full lines`);
        const ps = pairs.filter((p) => p.answer === s.fulls[0]);
        if (ps.length !== 1) throw new Error(`${run}: turn ${r.turn}: the full answer equals ${ps.length} judge pairs`);
        const p = ps[0], answer = sh === 'live' ? shadow[r.turn] : s.fulls[0];
        if (!answer) throw new Error(`${run}: turn ${r.turn} is live-shown and has no shadow answer`);
        const writer = MODEL[s.src.at(-1)];
        if (!writer) throw new Error(`${run}: turn ${r.turn}: no known writer model (${s.src.at(-1)})`);
        if (sh === 'pipeline' && MODEL[answeredBy[p.key]?.answeredBy] !== writer) throw new Error(`${run}: ${p.key}: writer ${writer} disagrees with answeredBy`);
        const cues = r.cues.filter((c) => typeof c === 'string' && c.trim() !== '');
        return { run, id: p.id, pairKey: p.key, turn: r.turn, logLine: r.n + 1, onScreen: sh === 'pipeline', writer, question: p.question, answer, cues, emptyLineDrops: r.cues.length - cues.length, windowAgrees: windowId(s.q) === p.id, shape: shapeFlags(cues) };
    });
    if (new Set(blocks.map((b) => b.id)).size !== blocks.length) throw new Error(`${run}: an id occurs twice`);
    return { blocks, skipped };
}

const main = () => {
    const all = [];
    for (const run of Object.keys(RUNS_1227)) {
        const x = extract(run), exp = REPORT_LINE[run];
        const on = x.blocks.filter((b) => b.onScreen).length;
        console.log(`${run}: cue blocks ${x.blocks.length} (report ${exp.present}), gate-skipped ${x.skipped} (report ${exp.skipped}); on screen ${on}, hidden behind Live ${x.blocks.length - on}; empty lines dropped ${x.blocks.reduce((s, b) => s + b.emptyLineDrops, 0)}; shape-flagged ${x.blocks.filter((b) => b.shape.length).map((b) => `${b.id}:${b.shape.join('+')}`).join(' ') || 0}; play-window disagrees: ${x.blocks.filter((b) => !b.windowAgrees).map((b) => b.id).join(' ') || 'none'}; writers ${JSON.stringify(x.blocks.reduce((a, b) => ((a[b.writer] = (a[b.writer] ?? 0) + 1), a), {}))}`);
        if (x.blocks.length !== exp.present || x.skipped !== exp.skipped) throw new Error(`${run}: counts do not reproduce the flight report`);
        all.push(...x.blocks);
    }
    const plants = readJson('./plants/plants.json').plants;
    // the three files: file n holds the kit's plant file n unchanged (a base and its mutants stay apart); the flight blocks are spread over the three, one question never twice in a file,
    // and never in a file that holds a plant with the same question text.
    const norm = (q) => q.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const files = [1, 2, 3].map((n) => plants.filter((p) => p.file === n).map((p) => ({ question: p.question, cues: p.cues, answer: p.answer, meta: { origin: 'plant', baseId: p.baseId, plantKind: p.kind } })));
    const cap = Math.ceil(all.length / 3);
    const real = [0, 0, 0];
    let plantOverlap = 0;
    for (const b of shuffled(all, 'cue-1227-spread')) {
        const free = [0, 1, 2].filter((f) => real[f] < cap + 1 && !files[f].some((r) => norm(r.question) === norm(b.question) || (r.meta.origin === 'real' && r.meta.id === b.id)));
        if (plants.some((p) => norm(p.question) === norm(b.question))) plantOverlap++;
        if (!free.length) throw new Error(`no file left for ${b.run} ${b.id}`);
        free.sort((a, c) => real[a] - real[c]);
        const f = free[0]; real[f]++;
        files[f].push({ question: b.question, cues: b.cues, answer: b.answer, meta: { origin: 'real', run: b.run, id: b.id, turn: b.turn, logLine: b.logLine, onScreen: b.onScreen, writer: b.writer, windowAgrees: b.windowAgrees } });
    }
    console.log(`flight blocks ${all.length}; per file real ${real.join('/')}, plants ${files.map((f) => f.length - real[files.indexOf(f)]).join('/')}; flight questions equal to a plant question: ${plantOverlap}`);
    if (!process.argv.includes('--write')) return;
    const D = dirsOf('.');
    files.forEach((rows, i) => {
        const base = `mix-${i + 1}`, order = shuffled(rows.map((_, k) => k), `cue-1227-${base}`);
        const items = [], key = {};
        order.forEach((ri, n) => { const r = rows[ri], k = `c${String(n + 1).padStart(2, '0')}`; items.push({ key: k, question: r.question, cues: r.cues, answer: r.answer }); key[k] = r.meta; });
        const p = { items }, why = pairsProblem(p); if (why) throw new Error(`${base}: ${why}`);
        const pp = `${D.pairs}/${pairsName(`${base}.g1`)}`, kp = `${D.keyhold}/key.${base}.json`;
        if (fs.existsSync(pp) || fs.existsSync(kp)) throw new Error(`${base}: exists, never overwritten`);
        writeJson(pp, p); writeJson(kp, { base, run: 'mix', source: 'mix', items: key });
        console.log(`${base}: ${items.length} items, ${fs.statSync(pp).size} bytes, pairs sha12 ${sha12(fs.readFileSync(pp))}, file ${pairsName(`${base}.g1`)}, verdicts ${verdictsName(`${base}.g1`)} ${verdictsName(`${base}.g2`)}`);
    });
};
if (process.argv[1]?.replace(/\\/g, '/').endsWith('/export-1227.mjs')) main();
