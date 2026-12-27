// node reasons.cjs <verdicts file> ID... -> prints scores + the grader's reason text (grader prose only, truncated)
const fs = require('fs');
const [f, ...ids] = process.argv.slice(2);
const v = JSON.parse(fs.readFileSync(f, 'utf8'));
for (const id of ids) { const x = v[id]; if (!x) { console.log(id, 'MISSING'); continue; }
  const { reason, notes, why, ...rest } = x; console.log(id, JSON.stringify(rest).slice(0, 200), '|', String(reason || notes || why || '').slice(0, 400)); }
