// Filter firings by month, from every flight's verbal-diag.log + natively_debug.log (copies are cumulative, so lines are deduped). Counts only.
import fs from 'fs'; import path from 'path';
const roots = process.argv.slice(2); const diag = new Set(), dbg = new Set();
for (const r of roots) for (const d of fs.readdirSync(r)) {
  const p = path.join(r, d); if (!fs.statSync(p).isDirectory()) continue;
  for (const [f, set] of [['verbal-diag.log', diag], ['natively_debug.log', dbg]]) {
    const fp = path.join(p, f); if (!fs.existsSync(fp)) continue;
    for (const l of fs.readFileSync(fp, 'utf8').split('\n')) if (/^\[?\d{4}-\d\d-\d\dT/.test(l)) set.add(l);
  }
}
const tags = { ans: /\] word budget: words=/, cut: /cut=yes/, list: /\] LIST_MARKER: /, drop: /\] HARD_DROP/, rew: /\] rewrite( \(streaming\))?: "/, skip: /\] rewrite: SKIP/ };
const dtags = { fence: /code fence suppressed/, offersFirst: /offers block before the spoken answer/ };
const m = {}; const mon = l => (l.match(/(\d{4}-\d\d)/) || [])[1];
for (const l of diag) { const k = mon(l); m[k] ??= {}; for (const [t, re] of Object.entries(tags)) if (re.test(l)) m[k][t] = (m[k][t] || 0) + 1; }
for (const l of dbg) { const k = mon(l); m[k] ??= {}; for (const [t, re] of Object.entries(dtags)) if (re.test(l)) m[k][t] = (m[k][t] || 0) + 1; }
const cols = [...Object.keys(tags), ...Object.keys(dtags)];
console.log('month   ', cols.map(c => c.padStart(12)).join(''));
for (const k of Object.keys(m).sort()) console.log(String(k).padEnd(8), cols.map(c => String(m[k][c] || 0).padStart(12)).join(''));
