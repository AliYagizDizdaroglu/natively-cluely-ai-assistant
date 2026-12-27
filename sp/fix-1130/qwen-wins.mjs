// How many answers would Qwen actually WIN (S + Q < Gemini first token) at S = 10 s vs 6 s. Same inputs as stall-sim.mjs.
import fs from 'fs';
const LOG = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-11-26T22-07-53-b1-final/verbal-diag.log';
const Q = JSON.parse(fs.readFileSync(new URL('./qspeed.base-seq.json', import.meta.url), 'utf8')).rows.map((r) => r.first);
const BAD = new Set(['2026-10-26', '2026-11-02', '2026-11-10', '2026-11-19', '2026-11-25']);
const T = []; for (const l of fs.readFileSync(LOG, 'utf8').split('\n')) { const m = l.match(/^\[(\d{4}-\d{2}-\d{2})T[^\]]+\] first token (\d+)ms/); if (m && m[1] >= '2026-10-15') T.push({ d: m[1], t: +m[2] }); }
const s = [...Q].sort((a, b) => a - b); console.log('Qwen first token p50', s[Math.floor(s.length / 2)], 'n', s.length);
for (const [n, set] of [['healthy', T.filter((x) => !BAD.has(x.d))], ['overload', T.filter((x) => BAD.has(x.d))]])
  for (const S of [10000, 6000]) {
    const started = set.filter((x) => x.t > S).length, w = set.filter((x, i) => S + Q[i % Q.length] < x.t).length;
    console.log(`${n} n=${set.length} S=${S / 1000}s Qwen started ${started}, Qwen wins ${w} (${(100 * w / set.length).toFixed(1)}%)`);
  }
