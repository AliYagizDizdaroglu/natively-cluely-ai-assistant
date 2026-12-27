import fs from 'node:fs';
import crypto from 'node:crypto';
const runs = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
const sha = (t) => (t == null ? 'null' : crypto.createHash('sha256').update(String(t)).digest('hex').slice(0, 8));
const j = JSON.parse(fs.readFileSync(`${runs}/2026-11-19T13-08-08-b1-final/interview60.judge.pairs.inapp-corrected.json`, 'utf8'));
console.log('top type', Array.isArray(j) ? 'array' : Object.keys(j).slice(0, 8));
const list = Array.isArray(j) ? j : (j.pairs ?? j.items ?? Object.values(j));
console.log('n', list.length, 'keys', Object.keys(list[0] ?? {}));
for (const x of list) { const id = x.id ?? x.key; if (/^(RH20|RE19)/.test(id)) console.log(id, sha(x.answer)); }
// queue lines in the 11-11 run, no content
const lg = fs.readFileSync(`${runs}/2026-11-11T10-01-46-b1-smoke/natively_debug.log`, 'utf8').split('\n');
lg.forEach((l, i) => { if (/answer queue:|dispatch: |\[Answer\] full/.test(l) && i >= 0) { const m = l.match(/^(\S+) \[LOG\] (.*)$/); if (m) { const t = m[1]; const lab = m[2].startsWith('[Answer] full') ? 'FULL' : m[2].slice(0, 60).replace(/anchor=.*/, ''); if (t >= '2026-11-11T09:59:20' && t <= '2026-11-11T09:59:40') console.log(t, lab); } } });
