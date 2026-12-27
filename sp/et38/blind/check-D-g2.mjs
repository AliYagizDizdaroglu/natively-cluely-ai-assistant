import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const packet = JSON.parse(readFileSync(join(here, 'packet-D.json'), 'utf8'));
const verdicts = JSON.parse(readFileSync(join(here, 'verdicts-D-g2.json'), 'utf8'));

const itemKeys = packet.items.map((i) => i.key);
const vKeys = Object.keys(verdicts);
const missing = itemKeys.filter((k) => !(k in verdicts));
const extra = vKeys.filter((k) => !itemKeys.includes(k));
const bad = [];
for (const [k, v] of Object.entries(verdicts)) {
  for (const f of ['correctness', 'on_topic', 'delivery']) {
    if (!Number.isInteger(v[f]) || v[f] < 0 || v[f] > 2) bad.push(`${k}.${f}=${v[f]}`);
  }
  if (typeof v.reason !== 'string' || !v.reason.trim()) bad.push(`${k}.reason`);
}
const both2 = vKeys.filter((k) => verdicts[k].correctness === 2 && verdicts[k].on_topic === 2).length;
const anyZero = vKeys.filter((k) => verdicts[k].correctness === 0 || verdicts[k].on_topic === 0).length;
const ranked = vKeys
  .map((k) => ({ k, s: verdicts[k].correctness + verdicts[k].on_topic + verdicts[k].delivery, v: verdicts[k] }))
  .sort((a, b) => a.s - b.s || a.v.correctness - b.v.correctness);
console.log(`items=${itemKeys.length} verdicts=${vKeys.length} missing=${missing.length} extra=${extra.length} bad=${bad.length}`);
if (missing.length) console.log('missing:', missing.join(', '));
if (extra.length) console.log('extra:', extra.join(', '));
if (bad.length) console.log('bad:', bad.join(', '));
console.log(`correctness2&on_topic2=${both2} correctness0|on_topic0=${anyZero}`);
for (const r of ranked.slice(0, 8)) console.log(`${r.k}\t${r.v.correctness}/${r.v.on_topic}/${r.v.delivery}\tsum=${r.s}`);
