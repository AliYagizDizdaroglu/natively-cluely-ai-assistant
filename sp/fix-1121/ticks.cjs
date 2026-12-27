// node ticks.cjs <pairs file>... -> ids whose answer has a backtick, with the count (no texts)
const fs = require('fs');
for (const f of process.argv.slice(2)) {
  const p = JSON.parse(fs.readFileSync(f, 'utf8'));
  const items = Array.isArray(p) ? p : (p.items || p.pairs || Object.values(p));
  const hits = items.filter((x) => /`/.test(String(x.answer || ''))).map((x) => `${x.id}:${(String(x.answer).match(/`/g) || []).length}`);
  console.log(f.split(/[\\/]/).slice(-2).join('/'), 'items', items.length, 'with backticks', hits.length, hits.join(' '));
}
