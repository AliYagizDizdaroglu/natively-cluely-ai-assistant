// how close prompt B's cue words are to the way the test items were built. Counts only.
import { K1, K2, K3, K5, TUNE } from './items.mjs'; import fs from 'node:fs';
const last = (s) => s.trim().replace(/[.,?]+$/, '').split(/\s+/).at(-1).toLowerCase(), cue = /^(so that|before|when|and|without)$/;
const listed = (s) => /(\bso that|\bbefore|\bwhen|\band|\bwithout)[,]?\s*$/i.test(s.trim());
console.log('K1 joints on a word prompt B lists:', K1.filter((t) => listed(t.split('|')[0])).length, 'of', K1.length, K1.map((t, i) => listed(t.split('|')[0]) ? 'U' + String(i + 1).padStart(2, '0') : null).filter(Boolean).join(' '));
console.log('K2 second halves starting And:', K2.filter((p) => /^And\b/.test(p[1])).length, 'of', K2.length, '| using it/that/them:', K2.filter((p) => /\b(it|that|them|they)\b/i.test(p[1])).length);
console.log('K3 second questions starting And:', K3.filter((p) => /^And\b/.test(p[1])).length, 'of', K3.length);
let j = 0, end = 0, and = 0; for (const t of K5) { const s = t.split('|').slice(0, -1); for (const x of s) { j++; if (/[.?!]\s*$/.test(x.trim())) end++; if (listed(x)) and++; } }
console.log('K5 joints', j, 'after a finished sentence', end, 'on a listed word', and);
console.log('tune kinds', TUNE.map((t, i) => `T${i + 1}:k${t.kind}`).join(' '), '| tune K1 joint listed', listed(TUNE[0].text.split('|')[0]), '| tune K2 second starts And', /^And/.test(TUNE[1].parts[1]));
