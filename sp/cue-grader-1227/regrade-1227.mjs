// regrade-1227.mjs: the 17 blocks of the second turn of a split question + 17 one-turn control blocks, each against the text its own turn was asked (the logged pinned question); for a split turn the
// first half is given as context marked "already answered". Plants: the kit's 48 unchanged (files re2-1..3) and 8 new ones in re2-4 (4 missing-own-part + 4 good, each with an already-answered context).
//   node regrade-1227.mjs [--write]      ids and counts only
import fs from 'node:fs';
import { dirsOf, readJson, writeJson, shuffled, pairsProblem, pairsName, verdictsName, worse, sha12 } from './lib.mjs';
import { loadTag } from './score-cue.mjs';
import { RUNS_1227 } from './export-1227.mjs';

const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
const W = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5/electron/test/golden/interview60.runs';
const info = readJson(`${SP}/night-1227/cues/diag/blocks.json`);
const REPAIRED = new Set(['o1:E06', 'w1:E06', 'w1:E13']);
export const context = (asked, first) => `${asked} [Context, already answered: ${first}]`;
const words = (s) => (s.match(/\S+/g) ?? []).length;

/** The blocks as graded before: cues, answer, old final verdict. */
export function oldBlocks() {
    const out = [];
    for (const base of ['mix-1', 'mix-2', 'mix-3']) {
        const [a, b] = ['g1', 'g2'].map((g) => loadTag(`${base}.${g}`)), pairs = readJson(`pairs/${pairsName(`${base}.g1`)}`).items;
        a.blocks.forEach((x, i) => { const m = x.meta; if (m.origin !== 'real') return; const it = pairs.find((p) => p.key === x.key); out.push({ run: m.run, id: m.id, turn: m.turn, onScreen: m.onScreen, writer: m.writer, cues: it.cues, answer: it.answer, oldQuestion: it.question, old: worse(x.derived, b.blocks[i].derived) }); });
    }
    return out;
}
/** turn -> pinned question, and the dispatch time, from the run's log. */
function turnsOf(run) {
    const d = `${W}/${RUNS_1227[run]}`, L = fs.readFileSync(`${d}/natively_debug.log`, 'utf8').split('\n'), t = {};
    let turn = null;
    for (const l of L) {
        let m;
        if ((m = /\[Router\] dispatch turn=(\d+) at=(\d+)/.exec(l))) { turn = +m[1]; t[turn] = { at: +m[2], pinned: [] }; }
        else if ((m = /runWhatShouldISay: pinned question "(.*)"\r?$/.exec(l)) && turn) t[turn].pinned.push(m[1]);
    }
    return { t, items: [...readJson(`${d}/interview60.timeline.json`).items].sort((a, b) => a.playedAt - b.playedAt) };
}

export function selection() {
    const blocks = oldBlocks(), runs = Object.fromEntries(Object.keys(RUNS_1227).map((r) => [r, turnsOf(r)]));
    const inf = (b) => { const x = info.filter((o) => o.run === b.run && o.id === b.id && o.turn === b.turn); if (x.length !== 1 && !REPAIRED.has(`${b.run}:${b.id}`)) throw new Error(`no diag row for ${b.run} ${b.id}`); return x[0]; };
    const pinned = (b) => { const p = runs[b.run].t[b.turn].pinned; if (p.length !== 1) throw new Error(`${b.run} ${b.id}: ${p.length} pinned lines`); return p[0]; };
    const split = blocks.filter((b) => inf(b)?.split).map((b) => {
        const { t, items } = runs[b.run], i = items.findIndex((x) => x.id === b.id), from = items[i].playedAt;
        const before = Object.entries(t).filter(([n, v]) => +n < b.turn && v.at >= from).map(([n]) => +n);
        if (before.length !== 1 || t[before[0]].pinned.length !== 1) throw new Error(`${b.run} ${b.id}: ${before.length} earlier turns in the item window`);
        return { ...b, group: 'split', asked: pinned(b), first: t[before[0]].pinned[0], ruleW: inf(b).ruleW };
    });
    if (split.length !== 17) throw new Error(`${split.length} split blocks, expected 17`);
    // control: one-turn blocks (not split, no earlier pair, not re-paired). All those graded not-good before, then on-screen good ones by a seeded shuffle up to 17, matched to o1 6 / w1 5 / h1 2.
    const one = blocks.filter((b) => !REPAIRED.has(`${b.run}:${b.id}`) && !split.some((s) => s.run === b.run && s.id === b.id) && !inf(b).split && !inf(b).firstHalfTurn);
    const bad = one.filter((b) => b.old !== 'good');
    if (bad.length !== 4) throw new Error(`${bad.length} not-good one-turn blocks, expected 4`);
    const good = shuffled(one.filter((b) => b.old === 'good' && b.onScreen), 'cue-1227-control'), pick = [...bad], want = { o1: 6, w1: 5, h1: 2 };
    for (const b of good) if (want[b.run] > 0 && !pick.some((p) => p.id === b.id) && !split.some((s) => s.id === b.id && s.run === b.run)) { pick.push(b); want[b.run]--; }
    const control = pick.map((b) => ({ ...b, group: 'control', asked: pinned(b), first: null, ruleW: inf(b).ruleW }));
    if (control.length !== 17) throw new Error(`${control.length} control blocks`);
    return [...split, ...control];
}

function main() {
    const real = selection();
    const mism = real.filter((b) => words(b.asked) !== b.ruleW);
    console.log(`split 17, control 17 (old not-good ${real.filter((b) => b.group === 'control' && b.old !== 'good').length}); asked-text word count differs from the cue-rule log line: ${mism.map((b) => `${b.run}:${b.id}`).join(' ') || 'none'}; control whose old question carried a follow-up suffix: ${real.filter((b) => b.group === 'control' && /\[Follow-up/.test(b.oldQuestion)).length}`);
    console.log(`control ids: ${real.filter((b) => b.group === 'control').map((b) => `${b.run}:${b.id}`).join(' ')}`);
    const plants = readJson('plants/plants.json').plants;
    const P = (p, question, kind, extra = {}) => ({ question, cues: p.cues, answer: p.answer, meta: { origin: 'plant', baseId: p.baseId, plantKind: kind, ...extra } });
    const files = [1, 2, 3].map((n) => plants.filter((p) => p.file === n).map((p) => P(p, p.question, p.kind)));
    const missing = plants.filter((p) => p.kind === 'missing');
    const goods = shuffled(plants.filter((p) => p.kind === 'good' && p.cues.length >= 2 && !missing.some((m) => m.baseId === p.baseId)), 'cue-1227-ctxgood').slice(0, 4);
    const ctx = shuffled(real.filter((b) => b.group === 'split').map((b) => b.first).filter((v, i, a) => a.indexOf(v) === i), 'cue-1227-ctx');
    if (missing.length !== 4 || goods.length !== 4 || ctx.length < 8) throw new Error('plant material short');
    files.push([...missing.map((p, i) => P(p, context(p.question, ctx[i]), 'ctx_missing')), ...goods.map((p, i) => P(p, context(p.question, ctx[4 + i]), 'ctx_good'))]);
    const cap = [7, 7, 7, 13], n = [0, 0, 0, 0];
    for (const b of shuffled(real, 'cue-1227-re2')) {
        const free = [0, 1, 2, 3].filter((f) => n[f] < cap[f] && !files[f].some((r) => r.meta.origin === 'real' && r.meta.id === b.id));
        if (!free.length) throw new Error(`no file for ${b.run} ${b.id}`);
        free.sort((a, c) => (cap[c] - n[c]) - (cap[a] - n[a]));
        const f = free[0]; n[f]++;
        files[f].push({ question: b.group === 'split' ? context(b.asked, b.first) : b.asked, cues: b.cues, answer: b.answer, meta: { origin: 'real', run: b.run, id: b.id, turn: b.turn, group: b.group, onScreen: b.onScreen, writer: b.writer, old: b.old } });
    }
    console.log(`per file: real ${n.join('/')}, plants ${files.map((f, i) => f.length - n[i]).join('/')}`);
    if (!process.argv.includes('--write')) return;
    const D = dirsOf('.');
    files.forEach((rows, i) => {
        const base = `re2-${i + 1}`, order = shuffled(rows.map((_, k) => k), `cue-1227-${base}`), items = [], key = {};
        order.forEach((ri, m) => { const r = rows[ri], k = `c${String(m + 1).padStart(2, '0')}`; items.push({ key: k, question: r.question, cues: r.cues, answer: r.answer }); key[k] = r.meta; });
        const why = pairsProblem({ items }); if (why) throw new Error(`${base}: ${why}`);
        const pp = `${D.pairs}/${pairsName(`${base}.g1`)}`, kp = `${D.keyhold}/key.${base}.json`;
        if (fs.existsSync(pp) || fs.existsSync(kp)) throw new Error(`${base}: exists`);
        writeJson(pp, { items }); writeJson(kp, { base, run: 'mix', source: 'mix', items: key });
        console.log(`${base}: ${items.length} items, pairs sha12 ${sha12(fs.readFileSync(pp))}, verdicts ${verdictsName(`${base}.g1`)} ${verdictsName(`${base}.g2`)}`);
    });
}
if (process.argv[1]?.replace(/\\/g, '/').endsWith('/regrade-1227.mjs')) main();
