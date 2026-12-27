import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = path.dirname(fileURLToPath(import.meta.url));
const packet = JSON.parse(fs.readFileSync(path.join(dir, 'packet-A.json'), 'utf8'));
const v = JSON.parse(fs.readFileSync(path.join(dir, 'verdicts-A-g1.json'), 'utf8'));
const pk = packet.items.map(i => i.key);
const vk = Object.keys(v);
console.log('packet items', pk.length, 'verdict keys', vk.length);
console.log('missing', pk.filter(k => !(k in v)));
console.log('extra', vk.filter(k => !pk.includes(k)));
const bad = [];
for (const [k, r] of Object.entries(v)) {
  for (const f of ['correctness', 'on_topic', 'delivery']) {
    if (!Number.isInteger(r[f]) || r[f] < 0 || r[f] > 2) bad.push(k + ':' + f);
  }
  const w = String(r.reason || '').trim().split(/\s+/).filter(Boolean).length;
  if (!r.reason || w > 25) bad.push(k + ':reason(' + w + ')');
}
console.log('bad fields', bad);
const both2 = vk.filter(k => v[k].correctness === 2 && v[k].on_topic === 2).length;
const zero = vk.filter(k => v[k].correctness === 0 || v[k].on_topic === 0).length;
console.log('c2&o2', both2, 'c0|o0', zero);
const ranked = vk
  .map(k => [k, v[k].correctness + v[k].on_topic + v[k].delivery, v[k].correctness + v[k].on_topic])
  .sort((a, b) => a[1] - b[1] || a[2] - b[2]);
console.log(ranked.slice(0, 14).map(r => r.join(' ')).join('\n'));
