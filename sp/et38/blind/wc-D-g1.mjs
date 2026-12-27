import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = path.dirname(fileURLToPath(import.meta.url));
const p = JSON.parse(fs.readFileSync(path.join(dir, 'packet-D.json'), 'utf8'));
console.log('items', p.items.length);
for (const it of p.items) {
  const words = it.answer.trim().split(/\s+/).filter(Boolean).length;
  console.log(it.key.padEnd(10), String(words).padStart(4));
}
