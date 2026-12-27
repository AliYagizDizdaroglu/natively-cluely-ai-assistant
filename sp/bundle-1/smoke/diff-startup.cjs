// Diff the normalized first N lines of two natively_debug.log files (timestamps cut, numbers -> N, key/token lines dropped).
// node diff-startup.cjs <a.log> <b.log> [N]
const fs = require('fs');
const N = Number(process.argv[4] ?? 260);
const norm = (f) => new Set(fs.readFileSync(f, 'utf8').split('\n').slice(0, N).map((l) => l.slice(25).replace(/\d{3,}/g, 'N').trim()).filter((l) => l && !/key|token/i.test(l)));
const a = norm(process.argv[2]), b = norm(process.argv[3]);
for (const l of a) if (!b.has(l)) console.log('- ' + l.slice(0, 200));
for (const l of b) if (!a.has(l)) console.log('+ ' + l.slice(0, 200));
