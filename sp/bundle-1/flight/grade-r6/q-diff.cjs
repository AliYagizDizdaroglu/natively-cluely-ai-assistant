// Compare the grader-facing `question` of the in-app pairs vs the Haiku pairs per id (counts and word lengths only, no text).
const fs = require('fs');
const R = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-11-04T12-59-46-b1-final';
const load = (f) => { const j = JSON.parse(fs.readFileSync(`${R}/${f}`, 'utf8')); return j.items ?? j; };
const A = new Map(load('interview60.judge.pairs.json').map((x) => [x.id, x])), H = load('interview60.judge.pairs.haiku55-shadow.json');
const w = (s) => (String(s ?? '').match(/\S+/g) || []).length;
let same = 0; const diff = [];
for (const h of H) { const a = A.get(h.id); if (!a) { diff.push(`${h.id}:no-inapp`); continue; } if (a.question === h.question) same++; else diff.push(`${h.id}(${w(a.question)}w vs ${w(h.question)}w)`); }
console.log('same', same, 'differ', diff.length, '\n' + diff.join(' '));
