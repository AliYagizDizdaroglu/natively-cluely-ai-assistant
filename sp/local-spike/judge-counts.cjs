// Verdict-class counts for judge files (no answer text). node judge-counts.cjs <judge.json>...
const fs = require('fs');
for (const f of process.argv.slice(2)) {
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    const items = Object.values(j.items);
    const c = {};
    for (const it of items) { const v = it?.verdict ?? it?.class ?? it?.grade; if (v) c[v] = (c[v] ?? 0) + 1; }
    console.log(f.split(/[\\/]/).pop(), JSON.stringify(c), 'model', j.model ?? j.graderModel ?? '?');
}
