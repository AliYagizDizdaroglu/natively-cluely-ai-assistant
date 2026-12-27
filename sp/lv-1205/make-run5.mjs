// 2026-12-18: run4.mjs -> run5.mjs, adding LV_GROUP=N (N consecutive chains of the same captured run share ONE Live session, under the first chain's
// system instruction) for gemini-live-1's free tier (20 requests/day). Each replacement must hit exactly once.
import fs from 'node:fs';
const H = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/lv-1205';
let s = fs.readFileSync(`${H}/run4.mjs`, 'utf8');
const rep = (a, b) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error(`expected 1 hit, got ${n}: ${a.slice(0, 60)}`); s = s.replace(a, b); };
rep('const CHAINS = (ONLY ?', 'const CHAINS0 = (ONLY ?');
rep('const SYSTEMS = Object.fromEntries(CHAINS.map((c) => [c.chain, systemFor(c)]));   // fail before any network call',
`const SYS0 = Object.fromEntries(CHAINS0.map((c) => [c.chain, systemFor(c)]));   // fail before any network call
// LV_GROUP=N (2026-12-18, gemini-live-1 free tier 20 requests/day): N consecutive chains of the SAME captured run share one session, under the first chain's
// system instruction; the next chain's first clip follows GAP_MS of silence, like a follow-up. A retry replays the whole group.
const GROUP = Number(process.env.LV_GROUP ?? 1), GROUP_ITEMS = Number(process.env.LV_GROUP_ITEMS ?? 1e9);   // LV_GROUP_ITEMS caps a session so it ends before Google closes it (~10 min)
const CHAINS = [];
for (const c of CHAINS0) {
  const g = CHAINS.at(-1);
  if (GROUP > 1 && g && g.run === c.run && g.parts.length < GROUP && g.items.length + c.items.length <= GROUP_ITEMS) { g.items.push(...c.items); g.scored.push(...c.scored); g.parts.push(c.chain); }
  else CHAINS.push({ ...c, chain: GROUP > 1 ? \`G\${String(CHAINS.length + 1).padStart(2, '0')}\` : c.chain, items: [...c.items], scored: [...c.scored], parts: [c.chain], sys: SYS0[c.chain] });
}
if (process.env.LV_PRINT_GROUPS) { for (const c of CHAINS) console.log(c.chain, c.run, c.parts.length, c.items.length); console.log('sessions', CHAINS.length); process.exit(0); }
const SYSTEMS = Object.fromEntries(CHAINS.map((c) => [c.chain, c.sys]));`);
rep("chains: CHAINS.map(({ chain, items, scored }) => ({ chain, items, scored }))", "chains: CHAINS.map(({ chain, items, scored, parts }) => ({ chain, items, scored, parts }))");
fs.writeFileSync(`${H}/run5.mjs`, s);
console.log('wrote run5.mjs');
