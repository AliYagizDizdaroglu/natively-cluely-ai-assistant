// Throwaway: verify verdicts-D-g2.json against packet-D.json (grader g2).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const packet = JSON.parse(readFileSync(join(here, 'packet-D.json'), 'utf8'));
const verdicts = JSON.parse(readFileSync(join(here, 'verdicts-D-g2.json'), 'utf8'));

const itemKeys = packet.items.map((i) => i.key);
const verdictKeys = Object.keys(verdicts);
const missing = itemKeys.filter((k) => !(k in verdicts));
const extra = verdictKeys.filter((k) => !itemKeys.includes(k));

const bad = [];
for (const [k, v] of Object.entries(verdicts)) {
  for (const f of ['correctness', 'on_topic', 'delivery']) {
    if (!Number.isInteger(v[f]) || v[f] < 0 || v[f] > 2) bad.push(`${k}.${f}=${v[f]}`);
  }
  if (typeof v.reason !== 'string' || !v.reason.trim()) bad.push(`${k}.reason empty`);
  const rw = String(v.reason).trim().split(/\s+/).length;
  if (rw > 25) bad.push(`${k}.reason ${rw} words`);
  const fields = Object.keys(v).sort().join(',');
  if (fields !== 'correctness,delivery,on_topic,reason') bad.push(`${k} fields: ${fields}`);
}

const both2 = verdictKeys.filter((k) => verdicts[k].correctness === 2 && verdicts[k].on_topic === 2);
const any0 = verdictKeys.filter((k) => verdicts[k].correctness === 0 || verdicts[k].on_topic === 0);
const ranked = verdictKeys
  .map((k) => ({ k, total: verdicts[k].correctness + verdicts[k].on_topic + verdicts[k].delivery, v: verdicts[k] }))
  .sort((a, b) => a.total - b.total);

console.log('parses: yes');
console.log('items in packet:', itemKeys.length, '| verdict keys:', verdictKeys.length);
console.log('missing:', missing.length ? missing.join(', ') : 'none', '| extra:', extra.length ? extra.join(', ') : 'none');
console.log('schema problems:', bad.length ? bad.join('; ') : 'none');
console.log('correctness 2 AND on_topic 2:', both2.length);
console.log('correctness 0 OR on_topic 0:', any0.length, any0.join(', '));
const dist = {};
for (const r of ranked) dist[r.total] = (dist[r.total] || 0) + 1;
console.log('total-score distribution:', JSON.stringify(dist));
console.log('lowest:');
for (const r of ranked.filter((r) => r.total <= 4)) {
  console.log(`  ${r.k}\ttotal=${r.total}\tc=${r.v.correctness} t=${r.v.on_topic} d=${r.v.delivery}`);
}
