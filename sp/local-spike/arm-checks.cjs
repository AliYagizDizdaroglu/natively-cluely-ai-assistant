// Check counts, words and TTFT for one answers file (no text printed). node arm-checks.cjs <answers.json>
const fs = require('fs');
const s = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const v = Object.values(s).filter((x) => x.spoken);
const pct = (a, p) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
console.log(process.argv[2].split(/[\\/]/).pop(), 'n', v.length, '| words median', pct(v.map((x) => x.words), 0.5), '| ttft p50', pct(v.map((x) => x.ttft).filter(Boolean), 0.5));
for (const n of Object.keys(v[0].checks || {})) console.log(' ', n.padEnd(18), `${v.filter((x) => x.checks[n]).length}/${v.length}`);
