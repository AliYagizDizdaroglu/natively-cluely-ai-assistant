// What-if for the Qwen stall trigger S: answer first token = min(T_gemini, S + Q), Q = Qwen first token drawn from today's measured
// qspeed.base-seq rows (cycled). Uses the logged first-token lines since 10-15 (those already include Qwen wins on drill days, so the tail
// is if anything optimistic for S=10). Reports p90/p95/p99, answers > 8.3 s and > 10 s, and how many answers would start a Qwen leg.
import fs from 'fs';
const LOG = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-11-26T22-07-53-b1-final/verbal-diag.log';
const Q = JSON.parse(fs.readFileSync(new URL('./qspeed.base-seq.json', import.meta.url), 'utf8')).rows.map((r) => r.first);
const T = []; for (const l of fs.readFileSync(LOG, 'utf8').split('\n')) { const m = l.match(/^\[(\d{4}-\d{2}-\d{2})T[^\]]+\] first token (\d+)ms/); if (m && m[1] >= '2026-10-15') T.push({ d: m[1], t: Number(m[2]) }); }
const BAD = new Set(['2026-10-26', '2026-11-02', '2026-11-10', '2026-11-19', '2026-11-25']);
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
for (const set of [['all days', T], ['overload days', T.filter((x) => BAD.has(x.d))], ['healthy days', T.filter((x) => !BAD.has(x.d))]]) {
  console.log(`--- ${set[0]} (n=${set[1].length})`);
  for (const S of [10000, 8000, 7000, 6000, 5000]) {
    const out = set[1].map((x, i) => Math.min(x.t, S + Q[i % Q.length])); const legs = set[1].filter((x) => x.t > S).length;
    console.log(`S=${S / 1000}s  p90 ${q(out, .9)}  p95 ${q(out, .95)}  p99 ${q(out, .99)}  >8.3s ${out.filter((v) => v > 8300).length}  >10s ${out.filter((v) => v > 10000).length}  Qwen legs started ${legs} (${(100 * legs / set[1].length).toFixed(1)}%)`);
  }
}
