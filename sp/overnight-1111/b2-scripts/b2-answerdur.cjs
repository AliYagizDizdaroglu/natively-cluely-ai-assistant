// Answer durations per run: dispatch (`[Router] dispatch turn=N at=`) -> `[IntelligenceEngine] answer end turn=N kind=...`.
// Prints total p50/p90/max and the remaining time an answer still had 8 s / 20 s after its dispatch (the queue wait a next sealed question would pay).
const fs = require('fs'); const path = require('path');
const [runsDir, ...runs] = process.argv.slice(2);
const pct = (a, p) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))]; };
const all = [];
for (const run of runs) {
  const L = fs.readFileSync(path.join(runsDir, run, 'natively_debug.log'), 'utf8').split(/\r?\n/);
  const disp = new Map(); const dur = [];
  for (const l of L) {
    const m = /^(\S+Z) /.exec(l); if (!m) continue; const at = Date.parse(m[1]); let r;
    if ((r = /\[Router\] dispatch turn=(\d+) at=(\d+)/.exec(l))) { if (!disp.has(r[1])) disp.set(r[1], Number(r[2])); }
    else if ((r = /answer end turn=(\d+) kind=(\w+)/.exec(l)) && disp.has(r[1]) && r[2] === 'completed') { dur.push(at - disp.get(r[1])); disp.delete(r[1]); }
  }
  all.push(...dur);
  const rem = (x) => dur.map((d) => Math.max(0, d - x));
  console.log(`${run}: completed answers ${dur.length}; dispatch->end p50 ${pct(dur, .5)} p90 ${pct(dur, .9)} max ${Math.max(...dur)}; remaining at +8 s p50 ${pct(rem(8000), .5)} p90 ${pct(rem(8000), .9)}; still running at +20 s: ${dur.filter((d) => d > 20000).length}`);
}
const rem8 = all.map((d) => Math.max(0, d - 8000));
console.log(`POOLED ${all.length}: dispatch->end p50 ${pct(all, .5)} p90 ${pct(all, .9)}; remaining at +8 s p50 ${pct(rem8, .5)} p90 ${pct(rem8, .9)}; running at +20 s ${all.filter((d) => d > 20000).length}`);
