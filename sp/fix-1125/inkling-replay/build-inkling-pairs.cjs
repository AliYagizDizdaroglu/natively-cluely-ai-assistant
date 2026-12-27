// Builds interview60.judge.pairs.inkling.json (same shape as the qwen pairs) from inkling-raw.json; ids map 1:1 to prompts.json ids.
const fs = require('fs');
const R = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-11-25T03-37-44-b1-final';
const MODEL = 'hf.co/unsloth/Inkling-2-Mini-GGUF:UD-Q3_K_XL';
const A = JSON.parse(fs.readFileSync(`${R}/interview60.judge.pairs.json`, 'utf8'));
const raw = JSON.parse(fs.readFileSync(__dirname + '/inkling-raw.json', 'utf8'));
const items = A.items.filter((a) => raw[a.id] && raw[a.id].text && raw[a.id].text.trim()).map((a) => ({ key: a.key, id: a.id, kind: a.kind, level: a.level, topic: a.topic, question: a.question, heard: a.heard, source: 'inkling', verdict: 'n/a', dispatchedAt: a.dispatchedAt, answer: raw[a.id].text, model: MODEL }));
const out = `${R}/interview60.judge.pairs.inkling.json`;
if (fs.existsSync(out)) { console.log('REFUSED: exists'); process.exit(1); }
fs.writeFileSync(out, JSON.stringify({ model: A.model, rubric: A.rubric, items }, null, 1));
console.log('items', items.length, 'of', A.items.length, '| missing:', A.items.filter((a) => !items.find((i) => i.id === a.id)).map((a) => a.id).join(' ') || 'none');
