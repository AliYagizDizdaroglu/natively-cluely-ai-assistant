// Throwaway: list keys, word counts and non-speakable markers for packet-D (grader g2).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const packet = JSON.parse(readFileSync(join(here, 'packet-D.json'), 'utf8'));

console.log('top-level fields:', Object.keys(packet).join(', '));
console.log('items:', packet.items.length);

const keys = packet.items.map((i) => i.key);
console.log('unique keys:', new Set(keys).size);

const perId = {};
for (const it of packet.items) perId[it.id] = (perId[it.id] || 0) + 1;
console.log('per id:', JSON.stringify(perId));

const markers = [
  ['markdown-bold', /\*\*/],
  ['markdown-heading', /^#+\s/m],
  ['bullet', /^\s*[-*•]\s+/m],
  ['numbered-list', /^\s*\d+[.)]\s+/m],
  ['backtick', /`/],
  ['complexity-line', /\bO\([^)]*\)/],
  ['uri', /\b[a-z]+:\/\//i],
  ['question-mark', /\?/],
  ['offer', /would you like|do you want me|shall i|let me know if/i],
  ['inner-newline', /\S\s*\n\s*\S/],
];

for (const it of packet.items) {
  const words = it.answer.trim().split(/\s+/).filter(Boolean).length;
  const hits = markers.filter(([, re]) => re.test(it.answer)).map(([n]) => n);
  console.log(`${it.key}\twords=${words}\t${hits.length ? hits.join(',') : '-'}`);
}
