// Throwaway: verify verdicts-B-g1.json against packet-B.json (grader g1).
// Usage: node g1-verify-B.mjs [verdicts-file]   (default verdicts-B-g1.json)
import { readFileSync } from 'node:fs';
import { dirname, join, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const arg = process.argv[2] || 'verdicts-B-g1.json';
const verdictPath = isAbsolute(arg) ? arg : join(here, arg);
const packet = JSON.parse(readFileSync(join(here, 'packet-B.json'), 'utf8'));
const verdicts = JSON.parse(readFileSync(verdictPath, 'utf8')); // throws if not valid JSON

const itemKeys = packet.items.map((it) => it.key);
const verdictKeys = Object.keys(verdicts);
const problems = [];

if (new Set(itemKeys).size !== itemKeys.length) problems.push('packet has duplicate keys');
for (const k of itemKeys) if (!(k in verdicts)) problems.push('missing verdict for ' + k);
for (const k of verdictKeys) if (!itemKeys.includes(k)) problems.push('verdict for unknown key ' + k);

const wordsOf = (s) => s.trim().split(/\s+/).filter(Boolean).length;
const answerWords = Object.fromEntries(packet.items.map((it) => [it.key, wordsOf(it.answer)]));

for (const [k, v] of Object.entries(verdicts)) {
  const fields = Object.keys(v).sort().join(',');
  if (fields !== 'correctness,delivery,on_topic,reason') problems.push(k + ': fields are ' + fields);
  for (const axis of ['correctness', 'on_topic', 'delivery']) {
    if (!Number.isInteger(v[axis]) || v[axis] < 0 || v[axis] > 2) problems.push(k + ': ' + axis + ' = ' + v[axis]);
  }
  if (typeof v.reason !== 'string' || !v.reason.trim()) problems.push(k + ': empty reason');
  else if (wordsOf(v.reason) > 25) problems.push(k + ': reason is ' + wordsOf(v.reason) + ' words');
  // Length rule: over 85 words may not score delivery 2.
  if (answerWords[k] > 85 && v.delivery === 2) problems.push(k + ': ' + answerWords[k] + ' words but delivery 2');
  // A word count quoted in the reason must match the measured count.
  const quoted = /(\d+) words/.exec(v.reason || '');
  if (quoted && Number(quoted[1]) !== answerWords[k]) problems.push(k + ': reason says ' + quoted[1] + ' words, measured ' + answerWords[k]);
}

const entries = Object.entries(verdicts);
const both2 = entries.filter(([, v]) => v.correctness === 2 && v.on_topic === 2).length;
const anyZero = entries.filter(([, v]) => v.correctness === 0 || v.on_topic === 0).length;
const dist = (axis) => [0, 1, 2].map((n) => n + ':' + entries.filter(([, v]) => v[axis] === n).length).join(' ');

console.log('file:', verdictPath);
console.log('packet items:', itemKeys.length, '| verdict keys:', verdictKeys.length);
console.log('correctness', dist('correctness'), '| on_topic', dist('on_topic'), '| delivery', dist('delivery'));
console.log('correctness 2 AND on_topic 2:', both2);
console.log('correctness 0 OR on_topic 0:', anyZero);
const ranked = entries
  .map(([k, v]) => ({ k, sum: v.correctness + v.on_topic + v.delivery, c: v.correctness, o: v.on_topic, d: v.delivery }))
  .sort((a, b) => a.sum - b.sum || a.c - b.c || a.o - b.o || a.d - b.d);
console.log('lowest:');
for (const r of ranked.slice(0, 18)) console.log('  ', r.k.padEnd(10), 'sum', r.sum, 'c' + r.c, 'o' + r.o, 'd' + r.d);
console.log(problems.length ? 'PROBLEMS:\n  ' + problems.join('\n  ') : 'OK: no problems');
