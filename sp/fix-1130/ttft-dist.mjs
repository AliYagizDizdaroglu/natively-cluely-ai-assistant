// Distribution of the app's "first token Nms" lines (verbal answers) from the cumulative verbal-diag.log of the latest flight run,
// since a given date. Healthy-Gemini answers dominate; overload days (11-02, 11-19) are in the tail. Numbers only.
import fs from 'fs';
const LOG = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-11-26T22-07-53-b1-final/verbal-diag.log';
const SINCE = process.argv[2] || '2026-10-15';
const byDay = {}; const all = [];
for (const l of fs.readFileSync(LOG, 'utf8').split('\n')) {
  const m = l.match(/^\[(\d{4}-\d{2}-\d{2})T[^\]]+\] first token (\d+)ms/); if (!m || m[1] < SINCE) continue;
  const v = Number(m[2]); all.push(v); (byDay[m[1]] ||= []).push(v);
}
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
const over = (a, t) => a.filter((v) => v > t).length;
console.log('n', all.length, 'p50', q(all, .5), 'p90', q(all, .9), 'p95', q(all, .95), 'p99', q(all, .99), 'max', Math.max(...all));
for (const t of [4000, 5000, 6000, 7000, 8000, 10000]) console.log(`> ${t} ms: ${over(all, t)} (${(100 * over(all, t) / all.length).toFixed(1)} %)`);
console.log('per day (n, p90, >6s, >8s, >10s):');
for (const [d, a] of Object.entries(byDay)) console.log(' ', d, a.length, q(a, .9), over(a, 6000), over(a, 8000), over(a, 10000));
