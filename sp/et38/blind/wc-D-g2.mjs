import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const packet = JSON.parse(readFileSync(join(here, 'packet-D.json'), 'utf8'));
for (const it of packet.items) {
  const words = it.answer.trim().split(/\s+/).filter(Boolean).length;
  console.log(`${it.key}\t${words}`);
}
console.log(`items=${packet.items.length}`);
