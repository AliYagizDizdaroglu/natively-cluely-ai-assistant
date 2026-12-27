// Healthy-run scan: the longest run of consecutive uncaptioned utterances OUTSIDE any ear-mute drill window (and before any failover),
// per rule variant, over every run folder that has utterance + caption lines. False-failover margin = k - max.
const fs = require('fs'); const path = require('path');
const [runsDir] = process.argv.slice(2);
const variants = { "tail10-worded": [2000, 10000, 10000, 1],  "tail10": [2000, 10000, 10000], "tail15": [2000, 10000, 15000],  'lead2': [2000, 10000], 'lead0': [0, 10000], 'lead2-g6': [2000, 6000], 'lead0-g6': [0, 6000] };
const agg = {}; for (const v in variants) agg[v] = { max: 0, hist: {} };
let n = 0; const perRun = [];
for (const run of fs.readdirSync(runsDir).sort()) {
  const p = path.join(runsDir, run, 'natively_debug.log'); if (!fs.existsSync(p)) continue;
  const log = fs.readFileSync(p, 'utf8'); if (!log.includes('[LiveCaption] fragment') || !log.includes('deepgram utterance-end')) continue;
  const ev = []; let T = null, F = null;
  for (const l of log.split(/\r?\n/)) {
    const m = /^(\S+Z) /.exec(l); if (!m) continue; const at = Date.parse(m[1]);
    if (/\[Drill\] ear-mute/.test(l) && T === null) T = at;
    if (/\[Router\] ear failover/.test(l) && F === null) F = at;
    if (/deepgram speech-started/.test(l)) ev.push({ at, k: 's' }); else if (/deepgram utterance-end/.test(l)) ev.push({ at, k: 'e' }); else if (/\[LiveCaption\] fragment/.test(l)) ev.push({ at, k: 'c' }); else if (/isFinal=(true|false), text=".*[A-Za-z0-9].*"$/.test(l)) ev.push({ at, k: 'w' });
  }
  const end = Math.min(T ?? Infinity, F ?? Infinity);
  const utt = []; let open = null;
  for (const e of ev) { if (e.k === 's') { if (open === null || e.at - open > 60000) open = e.at; } else if (e.k === 'e' && open !== null) { utt.push({ s: open, u: e.at }); open = null; } }
  const caps = ev.filter((e) => e.k === 'c').map((e) => e.at);
  if (caps.length === 0) continue;
  const firstCap = caps[0];
  n++; const row = [];
  for (const [v, [lead, grace, tail, worded]] of Object.entries(variants)) {
    let misses = 0, max = 0;
    const W = ev.filter((e) => e.k === 'w').map((e) => e.at); for (const x of utt) { if (x.s < firstCap - 60000 || x.u + grace > end) continue; if (worded && !W.some((t) => t >= x.s && t <= x.u + grace)) continue; const lo = tail ? Math.max(x.s - lead, x.u - tail) : x.s - lead; const c = caps.some((t) => t >= lo && t <= x.u + grace); misses = c ? 0 : misses + 1; max = Math.max(max, misses); }
    agg[v].max = Math.max(agg[v].max, max); agg[v].hist[max] = (agg[v].hist[max] ?? 0) + 1; row.push(`${v}=${max}`);
  }
  if (row.some((r) => !/=([0-2])$/.test(r))) perRun.push(`${run}: ${row.join(' ')}`);
}
console.log(`runs scanned ${n}`); for (const v in agg) console.log(v, 'max', agg[v].max, 'hist', JSON.stringify(agg[v].hist));
console.log(perRun.join('\n'));
