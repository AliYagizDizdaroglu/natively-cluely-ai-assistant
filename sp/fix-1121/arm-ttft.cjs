// node arm-ttft.cjs <answers json>... -> TTFT p50/p90 per arm file (numbers only); prints the item keys once if no ttft field found
const fs = require('fs');
for (const f of process.argv.slice(2)) {
  const p = JSON.parse(fs.readFileSync(f, 'utf8')); const items = Array.isArray(p) ? p : (p.items || p.answers || Object.values(p));
  const k = items[0] && Object.keys(items[0]).find((x) => /ttft|firstToken/i.test(x));
  if (!k) { console.log(f.split(/[\\/]/).pop(), 'no ttft key; keys:', Object.keys(items[0] || {}).join(',')); continue; }
  const v = items.map((x) => +x[k]).filter((n) => n > 0).sort((a, b) => a - b), q = (p) => v[Math.min(v.length - 1, Math.ceil(p * v.length) - 1)];
  console.log(f.split(/[\\/]/).slice(-2).join('/'), k, 'n', v.length, 'p50', q(0.5), 'p90', q(0.9));
}
