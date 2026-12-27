// fix-1227.mjs: three blocks were filed under the small-talk item before the question they answer (o1 E06 -> E07, w1 E06 -> E07, w1 E13 -> E14; verified in the logs: the only dispatch follows the next item's speech).
// Re-pairs them with the right question and writes ONE small blind file (fix-1); the mix verdicts of these three are not counted.
import fs from 'node:fs';
import { dirsOf, readJson, writeJson, shuffled, pairsProblem, pairsName, verdictsName } from './lib.mjs';
import { extract, RUNS_1227 } from './export-1227.mjs';
const W = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5/electron/test/golden/interview60.runs';
export const REPAIR = { 'o1:E06': 'E07', 'w1:E06': 'E07', 'w1:E13': 'E14' };
const rows = [];
for (const run of ['o1', 'w1']) {
    const items = readJson(`${W}/${RUNS_1227[run]}/interview60.timeline.json`).items, x = extract(run);
    for (const b of x.blocks) {
        const to = REPAIR[`${run}:${b.id}`]; if (!to) continue;
        if (b.windowAgrees) throw new Error(`${run} ${b.id}: expected a window disagreement`);
        if (x.blocks.some((o) => o.id === to)) throw new Error(`${run} ${to} already has a block`);
        const it = items.find((i) => i.id === to);
        rows.push({ question: it.q, cues: b.cues, answer: b.answer, meta: { origin: 'real', run, id: to, filedAs: b.id, turn: b.turn, onScreen: b.onScreen, writer: b.writer } });
    }
}
if (rows.length !== 3) throw new Error(`${rows.length} rows`);
const D = dirsOf('.'), order = shuffled([0, 1, 2], 'cue-1227-fix'), items = [], key = {};
order.forEach((ri, n) => { const r = rows[ri], k = `c0${n + 1}`; items.push({ key: k, question: r.question, cues: r.cues, answer: r.answer }); key[k] = r.meta; });
const why = pairsProblem({ items }); if (why) throw new Error(why);
const pp = `${D.pairs}/${pairsName('fix-1.g1')}`; if (fs.existsSync(pp)) throw new Error('exists');
writeJson(pp, { items }); writeJson(`${D.keyhold}/key.fix-1.json`, { base: 'fix-1', run: 'mix', source: 'mix', items: key });
console.log(`fix-1: ${items.length} items (${rows.map((r) => `${r.meta.run} ${r.meta.filedAs}->${r.meta.id}`).join(', ')}), file ${pairsName('fix-1.g1')}, verdicts ${verdictsName('fix-1.g1')} ${verdictsName('fix-1.g2')}`);
