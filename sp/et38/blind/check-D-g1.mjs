import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = path.dirname(fileURLToPath(import.meta.url));
const packet = JSON.parse(fs.readFileSync(path.join(dir, 'packet-D.json'), 'utf8'));
const raw = fs.readFileSync(path.join(dir, 'verdicts-D-g1.json'), 'utf8');
const v = JSON.parse(raw); // throws if invalid
const itemKeys = packet.items.map(i => i.key);
const vKeys = Object.keys(v);
const missing = itemKeys.filter(k => !(k in v));
const extra = vKeys.filter(k => !itemKeys.includes(k));
console.log('items', itemKeys.length, 'verdicts', vKeys.length, 'missing', missing, 'extra', extra);
let bad = [];
for (const [k, r] of Object.entries(v)) {
  for (const f of ['correctness', 'on_topic', 'delivery']) {
    if (!Number.isInteger(r[f]) || r[f] < 0 || r[f] > 2) bad.push(k + '.' + f);
  }
  if (typeof r.reason !== 'string' || !r.reason) bad.push(k + '.reason');
  const rw = r.reason.split(/\s+/).length;
  if (rw > 25) bad.push(k + '.reason>' + rw + 'w');
}
console.log('field problems', bad);
const both2 = vKeys.filter(k => v[k].correctness === 2 && v[k].on_topic === 2).length;
const any0 = vKeys.filter(k => v[k].correctness === 0 || v[k].on_topic === 0);
console.log('c2&o2', both2, 'c0|o0', any0.length, any0);
const ranked = vKeys.map(k => [k, v[k].correctness + v[k].on_topic + v[k].delivery, v[k].correctness, v[k].on_topic, v[k].delivery])
  .sort((a, b) => a[1] - b[1] || a[2] - b[2]);
console.log('lowest', ranked.slice(0, 8));
