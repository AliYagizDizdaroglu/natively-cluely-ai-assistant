// Throwaway check for verdicts-C-g2.json against packet-C.json.
// Reads both from disk, validates shape, and prints the summary numbers.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const packet = JSON.parse(fs.readFileSync(path.join(dir, 'packet-C.json'), 'utf8'));
const raw = fs.readFileSync(path.join(dir, 'verdicts-C-g2.json'), 'utf8');

function check(verdicts, items) {
  const problems = [];
  const want = items.map((i) => i.key);
  const got = Object.keys(verdicts);
  if (new Set(want).size !== want.length) problems.push('packet has duplicate keys');
  for (const k of want) if (!(k in verdicts)) problems.push('missing verdict: ' + k);
  for (const k of got) if (!want.includes(k)) problems.push('unknown key: ' + k);
  if (got.length !== want.length) problems.push('count mismatch: ' + got.length + ' vs ' + want.length);
  for (const [k, v] of Object.entries(verdicts)) {
    const fields = Object.keys(v).sort().join(',');
    if (fields !== 'correctness,delivery,on_topic,reason') problems.push(k + ': fields ' + fields);
    for (const f of ['correctness', 'on_topic', 'delivery']) {
      if (!Number.isInteger(v[f]) || v[f] < 0 || v[f] > 2) problems.push(k + ': bad ' + f + ' = ' + v[f]);
    }
    if (typeof v.reason !== 'string' || !v.reason.trim()) problems.push(k + ': empty reason');
    else if (v.reason.trim().split(/\s+/).length > 25) problems.push(k + ': reason over 25 words');
  }
  return problems;
}

const verdicts = JSON.parse(raw); // throws if the file is not valid JSON

// Calibration: the checker must object to known-bad inputs before its silence is believed.
const clone = () => JSON.parse(raw);
const bad1 = clone(); delete bad1['S2Q04#1'];
const bad2 = clone(); bad2['S2Q04#1'].correctness = 3;
const bad3 = clone(); bad3['EXTRA#1'] = { correctness: 1, on_topic: 1, delivery: 1, reason: 'x' };
const bad4 = clone(); bad4['S2Q04#1'].reason = Array(26).fill('w').join(' ');
const bad5 = clone(); bad5['S2Q04#1'].delivery = 1.5;
const calib = [bad1, bad2, bad3, bad4, bad5].map((b) => check(b, packet.items).length > 0);
console.log('calibration (each must be true):', calib.join(','));
let trailingCommaRejected = false;
try { JSON.parse('{"a":1,}'); } catch { trailingCommaRejected = true; }
console.log('parser rejects trailing comma:', trailingCommaRejected);

const problems = check(verdicts, packet.items);
console.log('packet items:', packet.items.length);
console.log('verdict keys:', Object.keys(verdicts).length);
console.log('problems:', problems.length ? problems.join(' | ') : 'none');

const rows = packet.items.map((i) => ({ key: i.key, ...verdicts[i.key] }));
const both2 = rows.filter((r) => r.correctness === 2 && r.on_topic === 2).length;
const anyZero = rows.filter((r) => r.correctness === 0 || r.on_topic === 0);
console.log('correctness 2 and on_topic 2:', both2);
console.log('correctness 0 or on_topic 0:', anyZero.length, anyZero.map((r) => r.key).join(','));
const dist = (f) => [0, 1, 2].map((n) => n + ':' + rows.filter((r) => r[f] === n).length).join(' ');
console.log('correctness', dist('correctness'), '| on_topic', dist('on_topic'), '| delivery', dist('delivery'));

const total = (r) => r.correctness + r.on_topic + r.delivery;
const sorted = [...rows].sort((a, b) => total(a) - total(b) || (a.correctness + a.on_topic) - (b.correctness + b.on_topic));
for (const r of sorted.slice(0, 14)) console.log(total(r), r.key, r.correctness + '/' + r.on_topic + '/' + r.delivery, '-', r.reason);

// Delivery 2 must not sit on an answer over 85 words (the length calibration).
const wc = (s) => s.trim().split(/\s+/).length;
const longBut2 = packet.items.filter((i) => wc(i.answer) > 85 && verdicts[i.key].delivery === 2).map((i) => i.key + '(' + wc(i.answer) + ')');
console.log('over 85 words yet delivery 2:', longBut2.length ? longBut2.join(',') : 'none');
const shortBut1 = packet.items.filter((i) => wc(i.answer) <= 85 && verdicts[i.key].delivery < 2).map((i) => i.key + '(' + wc(i.answer) + ')');
console.log('85 words or fewer yet delivery below 2:', shortBut1.join(',') || 'none');
