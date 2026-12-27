// node hedge-stats.cjs <run folder name> -> hedge win split + p50/p90 ms, dispatch sources, G exempt lines (numbers only, no texts)
const fs = require('fs');
const R = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/' + process.argv[2];
const t = fs.readFileSync(R + '/natively_debug.log', 'utf8').split(/\r?\n/);
const ms = [], by = {};
for (const l of t) { const m = l.match(/verbal hedge: won by (\S+) at (\d+)ms/); if (m) { ms.push(+m[2]); by[m[1]] = (by[m[1]] || 0) + 1; } }
ms.sort((a, b) => a - b);
const q = (p) => ms.length ? ms[Math.min(ms.length - 1, Math.ceil(p * ms.length) - 1)] : null;
const src = {}; for (const l of t) { const m = l.match(/dispatch: .*?source=(\w+)/); if (m && !/fragment/.test(l)) src[m[1]] = (src[m[1]] || 0) + 1; }
console.log(JSON.stringify({ wins: ms.length, by, p50: q(0.5), p90: q(0.9), max: ms[ms.length - 1],
  exemptG: t.filter((l) => /fragment exempt/.test(l)).length, dispatchSources: src,
  hedgeErrors: t.filter((l) => /verbal hedge/.test(l) && /error|fail/i.test(l)).length }));
