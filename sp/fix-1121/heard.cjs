// node heard.cjs <pairs file> -> per item: question words vs heard words + answer words; flags heard < 70% of question (numbers only)
const fs = require('fs');
const p = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const items = Array.isArray(p) ? p : (p.items || p.pairs || Object.values(p));
const w = (s) => String(s || '').split(/\s+/).filter(Boolean).length;
const ans = items.map((x) => w(x.answer)).sort((a, b) => a - b);
console.log('answer words p50', ans[Math.floor(ans.length / 2)], 'under 35:', ans.filter((n) => n < 35).length, 'of', ans.length);
for (const x of items) { const q = w(x.question), h = w(x.heard); if (h < 0.7 * q || process.argv.slice(3).includes(x.id)) console.log(x.id, 'q', q, 'heard', h, 'ans', w(x.answer)); }
