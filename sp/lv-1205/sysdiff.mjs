// Throwaway (2026-12-18): does grouping change what each chain's system instruction says? Prints hashes/counts only, never text.
// Per captured run: distinct captured system parts, distinct CONTEXT slices; per group (from lv38-grp.json): parts whose CONTEXT slice differs from the first's,
// and whether that differing slice holds prep-note-like content (line count only).
import fs from 'node:fs';
import { MAIN, HERE, sha12 } from './lib/paths.mjs';
const { chains } = JSON.parse(fs.readFileSync(`${HERE}/items.json`, 'utf8'));
const byChain = Object.fromEntries(chains.map((c) => [c.chain, c]));
const P = {};
const parts = (c) => {
  const p = (P[c.run] ??= JSON.parse(fs.readFileSync(`${MAIN}/electron/test/golden/interview60.runs/${c.run}/interview60.prompts.json`, 'utf8')))[c.systemFrom];
  const a = p.user.indexOf('CONTEXT:'), b = p.user.indexOf('USER QUESTION:');
  return { sys: sha12(p.system), ctx: p.user.slice(a, b).trim() };
};
const runs = {};
for (const c of chains) { const x = parts(c); (runs[c.run] ??= { sys: new Set(), ctx: new Set(), ctxLen: [] }); runs[c.run].sys.add(x.sys); runs[c.run].ctx.add(sha12(x.ctx)); runs[c.run].ctxLen.push(x.ctx.length); }
for (const [r, v] of Object.entries(runs)) console.log(r, 'chains', v.ctxLen.length, 'distinct system', v.sys.size, 'distinct CONTEXT', v.ctx.size, 'CONTEXT chars min/max', Math.min(...v.ctxLen), Math.max(...v.ctxLen));
const g = JSON.parse(fs.readFileSync(`${HERE}/runs/lv38-grp.json`, 'utf8'));
let diff = 0, tot = 0;
for (const grp of Object.values(g.chains)) {
  const first = parts(byChain[grp.parts[0]]);
  for (const id of grp.parts.slice(1)) { tot++; const x = parts(byChain[id]); if (x.ctx !== first.ctx || x.sys !== first.sys) diff++; }
}
console.log('grouped non-first chains', tot, 'with a different system or CONTEXT than their group head', diff);
