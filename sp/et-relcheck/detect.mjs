// apology detectability: clip end -> first outputTx at which the cumulative turn text contains the canned apology (ERR_RE). ids/numbers only.
import fs from 'node:fs';
const ERR_RE = /(sorry|apolog\w+)[^.]{0,40}\berror\b/i;
const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return Math.round(s[lo] + (s[hi] - s[lo]) * (i - lo)); };
const summ = JSON.parse(fs.readFileSync('summary.json', 'utf8'));
const out = {};
for (const name of process.argv.slice(2)) {
  const R = JSON.parse(fs.readFileSync(`runs/${name}.json`, 'utf8'));
  const A = JSON.parse(fs.readFileSync(`runs/${name}.answers.json`, 'utf8')).answers;
  const times = [], ids = [];
  for (const row of summ[name].rows.filter((r) => r.outcome === 'error')) {
    const evs = R.events.filter((e) => e.item === row.id);
    const ce = evs.find((e) => e.kind === 'clipEnd'); let pos = 0; const full = A[row.id].text; let cum = '', hit = null;
    for (const e of evs) { if (e.t < ce.t || e.kind !== 'outputTx') continue; cum += full.slice(pos, pos + e.chars); pos += e.chars; if (ERR_RE.test(cum)) { hit = e.t - ce.t; break; } }
    if (hit == null) throw new Error(`${name} ${row.id}: apology not found cumulatively`);
    times.push(hit); ids.push(`${row.id}:${hit}`);
  }
  out[name] = times; console.log(name, 'n', times.length, ids.join(' '));
}
for (const grp of [['low-r1', 'low-r2'], ['medium-r1', 'medium-r2'], ['bare-r1']]) {
  const t = grp.flatMap((n) => out[n] ?? []); if (t.length) console.log(grp.join('+'), 'n', t.length, 'detect p50/p90 (ms)', pct(t, .5), pct(t, .9));
}
