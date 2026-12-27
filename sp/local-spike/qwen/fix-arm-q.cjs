// The Haiku pairs carried the roster's short `q`; the in-app pairs carry the grader question (follow-ups with their parent,
// long questions whole). Haiku got the same prompt as the in-app answer, so it is graded against the SAME question.
// Writes interview60.judge.pairs.qwen38-q3-fair-r6-q.json beside the original (the original is kept). Refuses on any id mismatch.
const fs = require('fs');
const R = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-11-04T12-59-46-b1-final';
const read = (f) => JSON.parse(fs.readFileSync(`${R}/${f}`, 'utf8'));
const ARM = process.argv[2]; const A = read('interview60.judge.pairs.json'), H = read(`interview60.judge.pairs.${ARM}.json`);
const byId = new Map(); for (const a of A.items) { if (byId.has(a.id) && byId.get(a.id).question !== a.question) { console.log('REFUSED: in-app id', a.id, 'has two different questions'); process.exit(1); } byId.set(a.id, a); }
let changed = 0;
const items = H.items.map((h) => { const a = byId.get(h.id); if (!a) { console.log('REFUSED: no in-app pair for', h.id); process.exit(1); } if (a.question !== h.question) changed++; return { ...h, question: a.question }; });
const out = { ...H, items };
fs.writeFileSync(`${R}/interview60.judge.pairs.${ARM}-q.json`, JSON.stringify(out, null, 1));
console.log('items', items.length, 'question replaced', changed, 'other fields unchanged; wrote interview60.judge.pairs.qwen38-q3-fair-r6-q.json');
