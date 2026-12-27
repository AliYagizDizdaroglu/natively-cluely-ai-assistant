// Verdict classes (interview60.judge.mjs verdictOf rule) for the 2026-11-11 thinking arms, paired per id. Scores only, no text.
// node compare-think.cjs <armA> <armB> [more arms...]   (arm = verdicts file stem under grade-think/verdicts, e.g. q3-off-cool-q)
const fs = require('fs'), path = require('path');
const V = path.join(__dirname, 'grade-think', 'verdicts');
const R6 = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/bundle-1/flight/grade-r6/verdicts/verdicts.qwen38-q3-fair-r6-q.json';
const load = (a) => JSON.parse(fs.readFileSync(a === 'r6' ? R6 : path.join(V, `verdicts.${a}.json`), 'utf8'));
const cls = (x) => (x.correctness === 0 || x.on_topic === 0 ? 'W' : x.correctness === 2 && x.on_topic === 2 && x.delivery >= 1 ? 'A' : 'k');
const arms = process.argv.slice(2), data = arms.map(load), ids = Object.keys(data[0]);
for (const [i, a] of arms.entries()) {
    const c = { A: 0, k: 0, W: 0 }; let miss = 0;
    for (const id of ids) { const x = data[i][id]; if (!x) { miss++; continue; } c[cls(x)]++; }
    console.log(`${a.padEnd(18)} acceptable ${c.A}  weak ${c.k}  wrong ${c.W}  missing ${miss}  | wrong ids: ${ids.filter((id) => data[i][id] && cls(data[i][id]) === 'W').join(',') || '-'}`);
}
if (arms.length >= 2) {
    const t = {}; for (const id of ids) { const k = `${cls(data[0][id])}>${cls(data[1][id])}`; t[k] = (t[k] ?? 0) + 1; }
    console.log(`transitions ${arms[0]} > ${arms[1]}: ${JSON.stringify(t)}`);
}
