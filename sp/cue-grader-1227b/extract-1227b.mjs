// extract-1227b.mjs: the cue blocks of a flight, per DISPATCHED turn (the method of the 27 Dec per-turn regrade). Read-only on the runs; ids and counts only.
// question = the turn's logged pinned question; a turn that follows another dispatch for the same scripted item gets that first part as context marked "already answered".
import fs from 'node:fs';
import { readJson, shapeFlags } from './lib.mjs';

export const W = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5/electron/test/golden/interview60.runs';
const MODEL = { 'gemini-3.5-flash-lite': '3.5-lite', 'gemini-3.1-flash-lite': '3.1-lite', 'qwen-local': 'qwen4' };
const STOP = new Set('about that this with what when would your have from they them there here which could should into does just like some more than then been were will over also each much very such only other these those their because while where after before tell walk explain describe give'.split(' '));
export const stems = (s) => new Set(String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter((w) => w.length > 3 && !STOP.has(w)).map((w) => w.slice(0, 6)));
const share = (a, b) => { const x = stems(a), y = stems(b); return x.size ? [...x].filter((w) => y.has(w)).length / x.size : 0; };
export const context = (asked, first) => `${asked} [Context, already answered: ${first}]`;

export function extract(dirName) {
    const d = `${W}/${dirName}`, tl = readJson(`${d}/interview60.timeline.json`);
    const pairs = readJson(`${d}/interview60.judge.pairs.json`).items, answeredBy = readJson(`${d}/interview60.judge.answeredBy.json`);
    const L = fs.readFileSync(`${d}/natively_debug.log`, 'utf8').split('\n');
    const stamp = (l) => { const m = /^(\S+Z) /.exec(l); return m ? Date.parse(m[1]) : null; };
    const items = [...tl.items].sort((a, b) => a.playedAt - b.playedAt);
    const winIndex = (ts) => { let k = -1; items.forEach((it, i) => { if (it.playedAt <= ts) k = i; }); return k; };
    const shown = {}, shadow = {}, appended = new Set(), seg = {}, rows = [], problems = [];
    let turn = null;
    L.forEach((l, n) => {
        let m;
        if ((m = /\[Router\] turn=(\d+) route=\S+ reason=\S+ .*shown=(pipeline|live)/.exec(l))) shown[m[1]] = m[2];
        else if ((m = /\[RouterAnswer\] (\{.*)$/.exec(l))) { const j = JSON.parse(m[1]); if (j.kind === 'appended') appended.add(String(j.turn)); if (j.kind === 'shadow') shadow[j.turn] = j.text; }
        else if ((m = /\[Router\] dispatch turn=(\d+) at=(\d+) q_at=(\d+)/.exec(l))) { turn = +m[1]; if (seg[turn]) throw new Error(`${dirName}: turn ${turn} dispatched twice`); seg[turn] = { turn, at: +m[2], q: +m[3], fulls: [], src: [], pinned: [], cues: 0 }; }
        else if ((m = /runWhatShouldISay: pinned question "(.*)"\r?$/.exec(l))) seg[turn]?.pinned.push(m[1]);
        else if ((m = /\[Answer\] full: (.*)$/.exec(l))) seg[turn]?.fulls.push(JSON.parse(m[1]));
        else if ((m = /\[Main\] answer source: (\S+) \((?:hedge|fallback)\)$/.exec(l))) seg[turn]?.src.push(m[1]);
        else if ((m = /\[Answer\] cues: (.*)$/.exec(l))) { if (seg[turn]) seg[turn].cues++; rows.push({ n, ts: stamp(l), turn, cues: JSON.parse(m[1]) }); }
    });
    const inWindow = rows.filter((r) => r.ts >= tl.startedMs && r.ts <= tl.endedMs + 120000);
    const present = inWindow.filter((r) => r.cues.length), skipped = inWindow.length - present.length;
    // the scripted item of a dispatch: of the item whose play window holds it and the two before it, the one whose text the pinned question shares most (ties: the window's own)
    const itemOf = (s) => {
        const k = winIndex(s.at); if (k < 0 || s.pinned.length !== 1) return null;
        const cand = [k, k - 1, k - 2].filter((i) => i >= 0).map((i) => ({ i, sh: share(s.pinned[0], items[i].q) }));
        cand.sort((a, b) => b.sh - a.sh || b.i - a.i);
        return { id: items[cand[0].sh > 0 ? cand[0].i : k].id, share: cand[0].sh };
    };
    const blocks = present.map((r) => {
        const s = seg[r.turn]; if (!s) throw new Error(`${dirName}: log line ${r.n + 1} has no turn`);
        const sh = shown[r.turn], it = itemOf(s);
        if (!sh) problems.push(`turn ${r.turn}: no Router decision line`);
        if (s.cues !== 1) problems.push(`turn ${r.turn}: ${s.cues} cue lines`);
        if (s.pinned.length !== 1) throw new Error(`${dirName}: turn ${r.turn}: ${s.pinned.length} pinned questions`);
        const onScreen = sh === 'pipeline' || appended.has(String(r.turn));
        // the answer shown under the cues (on screen) or, behind a Live answer, the hidden pipeline answer
        let answer = sh === 'live' && !appended.has(String(r.turn)) ? shadow[r.turn] : null;
        if (!answer) { if (s.fulls.length !== 1) throw new Error(`${dirName}: turn ${r.turn}: ${s.fulls.length} full lines, shown=${sh}`); answer = s.fulls[0]; }
        const writer = MODEL[s.src.at(-1)];
        if (!writer) throw new Error(`${dirName}: turn ${r.turn}: no writer (${s.src.at(-1)})`);
        const p = pairs.filter((x) => x.answer === answer);
        if (sh === 'pipeline' && p.length === 1 && answeredBy[p[0].key]?.answeredBy && MODEL[answeredBy[p[0].key].answeredBy] !== writer) problems.push(`turn ${r.turn}: writer disagrees with answeredBy`);
        const before = Object.values(seg).filter((o) => o.turn < r.turn && o.pinned.length === 1 && itemOf(o)?.id === it.id).sort((a, b) => a.turn - b.turn);
        const asked = s.pinned[0], first = before.length ? before.map((o) => o.pinned[0]).join(' ') : null;
        const cues = r.cues.filter((c) => typeof c === 'string' && c.trim() !== '');
        return { id: it.id, turn: r.turn, logLine: r.n + 1, onScreen, writer, split: !!first, parts: before.length + 1, question: first ? context(asked, first) : asked, asked, first, answer, cues, itemShare: it.share, emptyLineDrops: r.cues.length - cues.length, shape: shapeFlags(cues), judged: p.length === 1 };
    });
    return { blocks, skipped, problems };
}
