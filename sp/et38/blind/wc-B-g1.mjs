import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const packet = JSON.parse(readFileSync(join(here, 'packet-B.json'), 'utf8'));
console.log('model field:', JSON.stringify(packet.model));
console.log('items:', packet.items.length);
const keys = new Set();
for (const it of packet.items) {
  if (keys.has(it.key)) console.log('DUPLICATE KEY', it.key);
  keys.add(it.key);
  const words = it.answer.trim().split(/\s+/).filter(Boolean).length;
  const flags = [];
  if (/[*#`]|^\s*[-•]\s/m.test(it.answer)) flags.push('md?');
  if (/\n/.test(it.answer.trim())) flags.push('newline');
  if (/\?/.test(it.answer)) flags.push('question-mark');
  if (/[A-Za-z]\.[A-Za-z_]/.test(it.answer)) flags.push('dotted-ident');
  if (/_/.test(it.answer)) flags.push('underscore');
  console.log(`${it.key.padEnd(10)} words=${String(words).padStart(3)} ${flags.join(' ')}`);
}
