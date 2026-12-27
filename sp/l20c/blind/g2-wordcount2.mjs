// Throwaway helper for grader g2: word counts that also split on em/en dashes
// (a dash-joined pair like "preprocessing—scaling" is two spoken words).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const packet = JSON.parse(readFileSync(join(here, 'packet-A.json'), 'utf8'));

const count = (s) => s.trim().split(/[\s—–]+/).filter(Boolean).length;

// Calibration: a known case. "a—b c" is three spoken words; whitespace-only splitting says two.
const probe = 'a—b c';
console.log('calibration (expect 3):', count(probe), '| whitespace-only (expect 2):', probe.trim().split(/\s+/).length);

for (const it of packet.items) {
  const ws = it.answer.trim().split(/\s+/).filter(Boolean).length;
  const n = count(it.answer);
  const band = n > 85 ? 'OVER85' : n < 40 ? 'UNDER40' : '';
  const odd = [];
  if (/[a-z]{4,}(annotated|level|hop)\b/i.test(it.answer) && /humanannotated|customerlevel|multihop/i.test(it.answer)) odd.push('missing-hyphen');
  if (/LLMas-judge/.test(it.answer)) odd.push('LLMas-judge');
  console.log(it.key.padEnd(10), String(ws).padStart(4), String(n).padStart(4), band.padEnd(8), odd.join(','));
}
