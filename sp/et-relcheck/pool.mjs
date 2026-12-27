import fs from 'node:fs';
const S = JSON.parse(fs.readFileSync('summary.json', 'utf8'));
const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return Math.round(s[lo] + (s[hi] - s[lo]) * (i - lo)); };
for (const lvl of ['low', 'medium', 'bare']) {
  const rows = Object.entries(S).filter(([, v]) => v.level === lvl).flatMap(([, v]) => v.rows);
  for (const [lab, sel] of [['ALL', () => true], ['EASY', (r) => r.route === 'EASY'], ['HARD', (r) => r.route === 'HARD']]) {
    const g = rows.filter(sel), ans = g.filter((r) => r.outcome === 'answered'), er = g.filter((r) => r.outcome === 'error'), na = g.filter((r) => r.outcome === 'nonanswer');
    console.log(lvl, lab, `n=${g.length} ans=${ans.length} err=${er.length} nonans=${na.length} hold=${g.filter((r) => r.holding).length} cut=${g.filter((r) => r.cut).length}`,
      `start p50/p90 ${pct(ans.map((r) => r.startMs), .5)}/${pct(ans.map((r) => r.startMs), .9)} end p50/p90 ${pct(ans.map((r) => r.endMs), .5)}/${pct(ans.map((r) => r.endMs), .9)} thoughts ok p50 ${pct(ans.map((r) => r.thoughts ?? 0), .5)} err p50 ${pct(er.map((r) => r.thoughts ?? 0), .5)} errStart p50 ${pct(er.map((r) => r.startMs), .5)}`);
  }
}
let prompt = 0, resp = 0, thoughts = 0, turns = 0, wall = 0;
for (const n of ['low-r1', 'medium-r1', 'low-r2', 'medium-r2', 'probe', 'bare-r1']) {
  const R = JSON.parse(fs.readFileSync(`runs/${n}.json`, 'utf8'));
  for (const e of R.events) if (e.kind === 'usage') { prompt += e.prompt || 0; resp += e.response || 0; thoughts += e.thoughts || 0; turns++; }
  wall += R.events.at(-1).t / 60000;
}
console.log({ usageEvents: turns, promptTok: prompt, responseTok: resp, thoughtTok: thoughts, wallMinSum: Math.round(wall) });
const cnt = {};
for (const [n, v] of Object.entries(S)) for (const r of v.rows) if (r.outcome === 'error' || r.outcome === 'nonanswer') (cnt[r.id] ??= []).push(`${n}:${r.outcome === 'error' ? 'E' : 'N'}`);
console.log(JSON.stringify(cnt));
