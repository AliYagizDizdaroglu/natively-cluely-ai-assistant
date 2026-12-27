// Throwaway: word counts per item for packet-C (grader g2). Whitespace split, and a
// second count that also splits on em/en dashes so "component—from" counts as two.
const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, 'packet-C.json');
const packet = JSON.parse(fs.readFileSync(p, 'utf8'));
let n = 0;
for (const it of packet.items) {
  n++;
  const a = it.answer;
  const ws = a.trim().split(/\s+/).filter(Boolean).length;
  const wd = a.trim().split(/[\s—–]+/).filter(Boolean).length;
  const nl = (a.match(/\n/g) || []).length;
  console.log(`${it.key}\t${ws}\t${wd}\tnewlines=${nl}`);
}
console.log('items', n, 'model', JSON.stringify(packet.model));
