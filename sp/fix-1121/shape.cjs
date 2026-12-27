// node shape.cjs <pairs file> ID... -> per item: answer word count, backtick count, keys present (no texts printed)
const fs = require('fs');
const [f, ...ids] = process.argv.slice(2);
const p = JSON.parse(fs.readFileSync(f, 'utf8'));
const items = Array.isArray(p) ? p : (p.items || p.pairs || Object.values(p));
for (const id of ids) {
  const it = items.find((x) => x && (x.id === id || x.itemId === id));
  if (!it) { console.log(id, 'MISSING'); continue; }
  const a = String(it.answer ?? it.response ?? '');
  console.log(id, 'keys', Object.keys(it).join(','), '| words', a.split(/\s+/).filter(Boolean).length, '| backticks', (a.match(/`/g) || []).length, '| source', it.source || it.model || it.wonBy || '');
}
