import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const packet = JSON.parse(readFileSync(join(here, 'packet-B.json'), 'utf8'));
const verdicts = JSON.parse(readFileSync(join(here, 'verdicts-B-g1.json'), 'utf8'));

const itemKeys = packet.items.map((i) => i.key);
const vKeys = Object.keys(verdicts);
console.log('items in packet:', itemKeys.length, ' verdict keys:', vKeys.length);
const missing = itemKeys.filter((k) => !(k in verdicts));
const extra = vKeys.filter((k) => !itemKeys.includes(k));
console.log('missing:', JSON.stringify(missing), ' extra:', JSON.stringify(extra));

let bad = 0;
for (const [k, v] of Object.entries(verdicts)) {
  for (const f of ['correctness', 'on_topic', 'delivery']) {
    if (!Number.isInteger(v[f]) || v[f] < 0 || v[f] > 2) { bad++; console.log('BAD SCORE', k, f, v[f]); }
  }
  const rw = String(v.reason || '').trim().split(/\s+/).filter(Boolean).length;
  if (!v.reason || rw > 25) { bad++; console.log('BAD REASON', k, rw); }
}
console.log('invalid fields:', bad);

const both2 = vKeys.filter((k) => verdicts[k].correctness === 2 && verdicts[k].on_topic === 2);
const zero = vKeys.filter((k) => verdicts[k].correctness === 0 || verdicts[k].on_topic === 0);
console.log('correctness=2 AND on_topic=2:', both2.length);
console.log('correctness=0 OR on_topic=0:', zero.length, JSON.stringify(zero));

const ranked = vKeys
  .map((k) => ({ k, t: verdicts[k].correctness + verdicts[k].on_topic + verdicts[k].delivery, v: verdicts[k] }))
  .sort((a, b) => a.t - b.t || a.v.correctness - b.v.correctness || a.v.on_topic - b.v.on_topic);
console.log('lowest totals:');
for (const r of ranked.slice(0, 8)) console.log(` ${r.k.padEnd(10)} total=${r.t} c=${r.v.correctness} o=${r.v.on_topic} d=${r.v.delivery}`);
