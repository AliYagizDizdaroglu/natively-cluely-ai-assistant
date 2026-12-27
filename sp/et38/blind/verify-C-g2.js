// Throwaway: verify verdicts-C-g2.json against packet-C.json.
const fs = require('fs');
const path = require('path');
const packet = JSON.parse(fs.readFileSync(path.join(__dirname, 'packet-C.json'), 'utf8'));
const v = JSON.parse(fs.readFileSync(path.join(__dirname, 'verdicts-C-g2.json'), 'utf8'));
const itemKeys = packet.items.map(i => i.key);
const vKeys = Object.keys(v);
const missing = itemKeys.filter(k => !(k in v));
const extra = vKeys.filter(k => !itemKeys.includes(k));
const dupItems = itemKeys.length - new Set(itemKeys).size;
let bad = [];
let both2 = 0, zero = 0;
const rows = [];
for (const k of vKeys) {
  const r = v[k];
  for (const f of ['correctness', 'on_topic', 'delivery']) {
    if (!Number.isInteger(r[f]) || r[f] < 0 || r[f] > 2) bad.push(`${k}.${f}=${r[f]}`);
  }
  const rw = (r.reason || '').trim().split(/\s+/).filter(Boolean).length;
  if (!r.reason || rw > 25) bad.push(`${k}.reason words=${rw}`);
  if (r.correctness === 2 && r.on_topic === 2) both2++;
  if (r.correctness === 0 || r.on_topic === 0) zero++;
  rows.push([k, r.correctness + r.on_topic + r.delivery, r.correctness, r.on_topic, r.delivery]);
}
rows.sort((a, b) => a[1] - b[1] || a[2] - b[2]);
console.log('items in packet:', itemKeys.length, 'duplicate item keys:', dupItems);
console.log('verdict keys:', vKeys.length, 'missing:', JSON.stringify(missing), 'extra:', JSON.stringify(extra));
console.log('bad fields:', JSON.stringify(bad));
console.log('c2 & o2:', both2, ' c0 or o0:', zero);
console.log('lowest 8 (key, sum, c, o, d):');
for (const r of rows.slice(0, 8)) console.log('  ' + r.join('\t'));
