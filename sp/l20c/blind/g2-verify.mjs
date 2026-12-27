// Throwaway verifier for grader g2: re-reads verdicts-A-g2.json from disk, checks it
// against packet-A.json, and prints the tallies the report needs.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const packet = JSON.parse(readFileSync(join(here, 'packet-A.json'), 'utf8'));
const raw = readFileSync(join(here, 'verdicts-A-g2.json'), 'utf8');

function validate(verdicts, itemKeys) {
  const problems = [];
  const vKeys = Object.keys(verdicts);
  if (vKeys.length !== itemKeys.length) problems.push(`key count ${vKeys.length} != items ${itemKeys.length}`);
  for (const k of itemKeys) if (!(k in verdicts)) problems.push(`missing ${k}`);
  for (const k of vKeys) if (!itemKeys.includes(k)) problems.push(`extra ${k}`);
  for (const [k, v] of Object.entries(verdicts)) {
    const fields = Object.keys(v).sort().join(',');
    if (fields !== 'correctness,delivery,on_topic,reason') problems.push(`${k}: fields ${fields}`);
    for (const f of ['correctness', 'on_topic', 'delivery']) {
      if (!Number.isInteger(v[f]) || v[f] < 0 || v[f] > 2) problems.push(`${k}: ${f}=${v[f]}`);
    }
    if (typeof v.reason !== 'string' || !v.reason.trim()) problems.push(`${k}: empty reason`);
    else if (v.reason.trim().split(/\s+/).length > 25) problems.push(`${k}: reason over 25 words`);
  }
  return problems;
}

const itemKeys = packet.items.map((i) => i.key);

// Calibration: the validator must FAIL on known-bad inputs before its pass means anything.
const good = Object.fromEntries(itemKeys.map((k) => [k, { correctness: 2, on_topic: 2, delivery: 2, reason: 'ok' }]));
const missing = { ...good }; delete missing[itemKeys[0]];
const outOfRange = { ...good, [itemKeys[1]]: { correctness: 3, on_topic: 2, delivery: 2, reason: 'ok' } };
const longReason = { ...good, [itemKeys[2]]: { correctness: 2, on_topic: 2, delivery: 2, reason: Array(26).fill('w').join(' ') } };
const extra = { ...good, 'NOPE#1': { correctness: 2, on_topic: 2, delivery: 2, reason: 'ok' } };
console.log('calibration good (expect 0 problems):', validate(good, itemKeys).length);
console.log('calibration missing key (expect >0):', validate(missing, itemKeys).length);
console.log('calibration out-of-range (expect >0):', validate(outOfRange, itemKeys).length);
console.log('calibration long reason (expect >0):', validate(longReason, itemKeys).length);
console.log('calibration extra key (expect >0):', validate(extra, itemKeys).length);

let verdicts;
try {
  verdicts = JSON.parse(raw);
  console.log('parses as JSON: yes');
} catch (e) {
  console.log('parses as JSON: NO -', e.message);
  process.exit(1);
}

const problems = validate(verdicts, itemKeys);
console.log('items in packet:', itemKeys.length, '| keys in verdicts:', Object.keys(verdicts).length);
console.log('problems:', problems.length ? problems : 'none');

const entries = Object.entries(verdicts);
const solid = entries.filter(([, v]) => v.correctness === 2 && v.on_topic === 2);
const wrong = entries.filter(([, v]) => v.correctness === 0 || v.on_topic === 0);
console.log('correctness 2 AND on_topic 2:', solid.length);
console.log('correctness 0 OR on_topic 0:', wrong.length, wrong.map(([k]) => k));
console.log('delivery 0:', entries.filter(([, v]) => v.delivery === 0).map(([k]) => k));

const dist = (f) => [0, 1, 2].map((n) => `${n}:${entries.filter(([, v]) => v[f] === n).length}`).join(' ');
console.log('correctness', dist('correctness'), '| on_topic', dist('on_topic'), '| delivery', dist('delivery'));

const byId = {};
for (const it of packet.items) {
  const v = verdicts[it.key];
  (byId[it.id] ??= { n: 0, solid: 0 });
  byId[it.id].n++;
  if (v && v.correctness === 2 && v.on_topic === 2) byId[it.id].solid++;
}
console.log('solid per question:', Object.entries(byId).map(([id, s]) => `${id} ${s.solid}/${s.n}`).join(', '));

const ranked = entries
  .map(([k, v]) => ({ k, sum: v.correctness + v.on_topic + v.delivery, co: v.correctness + v.on_topic, v }))
  .sort((a, b) => a.sum - b.sum || a.co - b.co);
console.log('lowest 12:');
for (const r of ranked.slice(0, 12)) console.log(' ', r.k.padEnd(10), `c${r.v.correctness} o${r.v.on_topic} d${r.v.delivery}`, 'sum', r.sum);
