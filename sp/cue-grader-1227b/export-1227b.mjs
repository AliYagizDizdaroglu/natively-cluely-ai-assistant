// export-1227b.mjs: ONE blind batch: the cue blocks of h2, k1, k2 (per dispatched turn), the 17 control blocks of the 27 Dec regrade and its plants (kit 48 + 8 context), item texts copied unchanged.
//   node export-1227b.mjs [--write]      ids and counts only
import fs from 'node:fs';
import { dirsOf, readJson, writeJson, shuffled, pairsProblem, pairsName, verdictsName, parseTag, sha12 } from './lib.mjs';
import { extract } from './extract-1227b.mjs';

export const RUNS = { h2: '2026-12-27T09-10-18-h2-v1', k1: '2026-12-27T10-10-44-k1-v1', k2: '2026-12-27T11-06-27-k2-v1' };
export const REPORT_LINE = { h2: { present: 30, skipped: 14 }, k1: { present: 44, skipped: 48 }, k2: { present: 42, skipped: 46 } };
const PREV = '../cue-grader-1227';
const opaquePairs = async () => { const m = await import('../cue-grader-1227/lib.mjs'); return m; };

async function main() {
    const prev = await opaquePairs();
    const controls = [], ctxPlants = [];
    for (const n of [1, 2, 3, 4]) {
        const items = readJson(`${PREV}/pairs/${prev.pairsName(`re2-${n}.g1`)}`).items, key = readJson(`${PREV}/keyhold/key.re2-${n}.json`).items;
        for (const it of items) {
            const m = key[it.key], row = { question: it.question, cues: it.cues, answer: it.answer };
            if (m.origin === 'real' && m.group === 'control') controls.push({ ...row, meta: { origin: 'real', group: 'control', run: m.run, id: m.id, turn: m.turn, onScreen: m.onScreen, writer: m.writer } });
            if (m.origin === 'plant' && n === 4) ctxPlants.push({ ...row, meta: { origin: 'plant', baseId: m.baseId, plantKind: m.plantKind } });
        }
    }
    if (controls.length !== 17 || ctxPlants.length !== 8) throw new Error(`${controls.length} controls, ${ctxPlants.length} context plants`);
    const fresh = [];
    for (const [run, dir] of Object.entries(RUNS)) {
        const x = extract(dir), exp = REPORT_LINE[run];
        console.log(`${run}: cue blocks ${x.blocks.length} (report ${exp.present}), gate-skipped ${x.skipped} (report ${exp.skipped}), on screen ${x.blocks.filter((b) => b.onScreen).length}, split turns ${x.blocks.filter((b) => b.split).length}, problems ${x.problems.length}`);
        if (x.blocks.length !== exp.present || x.skipped !== exp.skipped || x.problems.length) throw new Error(`${run}: does not reproduce the flight report`);
        for (const b of x.blocks) fresh.push({ question: b.question, cues: b.cues, answer: b.answer, meta: { origin: 'real', group: 'new', run, id: b.id, turn: b.turn, logLine: b.logLine, onScreen: b.onScreen, writer: b.writer, split: b.split, itemShare: b.itemShare } });
    }
    const plants = readJson('plants/plants.json').plants;
    const files = [1, 2, 3].map((n) => plants.filter((p) => p.file === n).map((p) => ({ question: p.question, cues: p.cues, answer: p.answer, meta: { origin: 'plant', baseId: p.baseId, plantKind: p.kind } })));
    files.push([...ctxPlants]);
    const real = [...fresh, ...controls], total = real.length + 56, cap = [0, 1, 2, 3].map((i) => Math.ceil(total / 4) - files[i].length);
    const times = real.reduce((a, r) => a.set(r.meta.id, (a.get(r.meta.id) ?? 0) + 1), new Map()), n = [0, 0, 0, 0];
    for (const r of shuffled(real, 'cue-1227b').sort((a, b) => times.get(b.meta.id) - times.get(a.meta.id))) {
        const free = [0, 1, 2, 3].filter((f) => n[f] < cap[f] && !files[f].some((o) => o.meta.origin === 'real' && o.meta.id === r.meta.id));
        if (!free.length) throw new Error(`no file for ${r.meta.run} ${r.meta.id}`);
        free.sort((a, c) => (cap[c] - n[c]) - (cap[a] - n[a]));
        n[free[0]]++; files[free[0]].push(r);
    }
    console.log(`new ${fresh.length}, control ${controls.length}, plants 56; per file real ${n.join('/')}, all ${files.map((f) => f.length).join('/')}`);
    if (!process.argv.includes('--write')) return;
    const D = dirsOf('.');
    files.forEach((rows, i) => {
        const base = `b27-${i + 1}`, order = shuffled(rows.map((_, k) => k), `cue-1227b-${base}`), items = [], key = {};
        order.forEach((ri, m) => { const r = rows[ri], k = `c${String(m + 1).padStart(2, '0')}`; items.push({ key: k, question: r.question, cues: r.cues, answer: r.answer }); key[k] = r.meta; });
        const why = pairsProblem({ items }); if (why) throw new Error(`${base}: ${why}`);
        const pp = `${D.pairs}/${pairsName(`${base}.g1`)}`, kp = `${D.keyhold}/key.${base}.json`;
        if (fs.existsSync(pp) || fs.existsSync(kp)) throw new Error(`${base}: exists, never overwritten`);
        writeJson(pp, { items }); writeJson(kp, { base, run: 'mix', source: 'mix', items: key });
        console.log(`${base}: ${items.length} items, ${fs.statSync(pp).size} bytes, pairs sha12 ${sha12(fs.readFileSync(pp))}, verdicts ${verdictsName(`${base}.g1`)} ${verdictsName(`${base}.g2`)}`);
    });
}
if (process.argv[1]?.replace(/\\/g, '/').endsWith('/export-1227b.mjs')) await main();
