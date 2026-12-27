const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, 'packet-C.json');
const d = JSON.parse(fs.readFileSync(p, 'utf8'));
console.log('top-level keys:', Object.keys(d).join(','));
console.log('items:', d.items.length);
for (const it of d.items) {
  const words = it.answer.split(/[\s—–]+/).filter(Boolean).length;
  const nl = (it.answer.match(/\n/g) || []).length;
  console.log(it.key.padEnd(10), String(words).padStart(4), 'words', nl ? `newlines=${nl}` : '');
}
