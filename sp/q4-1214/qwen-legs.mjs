// Per Qwen leg from a run's natively_debug.log: reason, round, first token ms, promptTok, promptMs. Numbers only.
// Usage: node qwen-legs.mjs <runDir> [label]
import fs from 'fs';
const dir = process.argv[2]; const label = process.argv[3] ?? dir.split(/[\\/]/).pop();
const lines = fs.readFileSync(`${dir}/natively_debug.log`, 'utf8').split('\n').filter((l) => l.includes('qwen leg:'));
const legs = []; let cur = null;
for (const l of lines) {
  let m;
  if ((m = l.match(/qwen leg: start reason=(\S+) round=(\S+)/))) { cur = { reason: m[1], round: m[2] }; legs.push(cur); continue; }
  if (!cur) continue;
  if ((m = l.match(/qwen leg: first token at (\d+)ms/))) cur.ft = +m[1];
  if ((m = l.match(/qwen leg: done promptTok=(\d+) promptMs=(\d+) evalTok=(\d+)/))) { cur.pt = +m[1]; cur.pms = +m[2]; cur.evalTok = +m[3]; }
}
const med = (xs) => { const s = xs.filter((x) => x != null).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
const skipped = fs.readFileSync(`${dir}/natively_debug.log`, 'utf8').split('\n').filter((l) => /qwen leg: skipped/.test(l)).length;
console.log(`== ${label}: legs ${legs.length}, skipped ${skipped}, with first token ${legs.filter((x) => x.ft != null).length}, done ${legs.filter((x) => x.pt != null).length}, evalTok 0: ${legs.filter((x) => x.evalTok === 0).length}`);
for (const key of ['reason', 'round']) {
  const groups = {}; for (const x of legs) (groups[x[key]] ??= []).push(x);
  for (const [g, xs] of Object.entries(groups))
    console.log(`  ${key}=${g.padEnd(12)} n ${String(xs.length).padStart(2)} | first token p50 ${med(xs.map((x) => x.ft))} ms | promptTok p50 ${med(xs.map((x) => x.pt))} | promptMs p50 ${med(xs.map((x) => x.pms))} | full re-reads (promptTok>3000) ${xs.filter((x) => x.pt > 3000).length}`);
}
console.log(`  ALL n ${legs.length} | first token p50 ${med(legs.map((x) => x.ft))} | promptTok p50 ${med(legs.map((x) => x.pt))} | promptMs p50 ${med(legs.map((x) => x.pms))} | full re-reads ${legs.filter((x) => x.pt > 3000).length}`);
