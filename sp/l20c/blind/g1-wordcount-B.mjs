// Throwaway: word counts and surface flags for packet-B answers (grader g1 aid).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const packet = JSON.parse(readFileSync(join(here, 'packet-B.json'), 'utf8'));
console.log('top-level fields:', Object.keys(packet).join(', '));
console.log('items:', packet.items.length);
const keys = new Set();
for (const it of packet.items) {
  if (keys.has(it.key)) console.log('DUPLICATE KEY', it.key);
  keys.add(it.key);
  const a = it.answer;
  const words = a.trim().split(/\s+/).filter(Boolean).length;
  const flags = [];
  if (/\n/.test(a)) flags.push('newline');
  if (/[*_`#]/.test(a)) flags.push('md-char');
  if (/^\s*[-•]\s/m.test(a)) flags.push('bullet');
  if (/\?/.test(a)) flags.push('question-mark');
  if (/O\(/.test(a)) flags.push('big-O');
  if (/[a-z]+:\/\//i.test(a)) flags.push('uri');
  if (/would you like/i.test(a)) flags.push('offer');
  if (/^[a-z]/.test(a)) flags.push('lowercase-start');
  console.log(it.key.padEnd(10), String(words).padStart(4), flags.join(','));
}
