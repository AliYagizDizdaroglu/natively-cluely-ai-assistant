// Union the row lines of a base INDEX.md into the current one: keeps the current header and footer, all rows from both,
// sorted by run name (the current file wins on the same run). Usage: node index-union.cjs <base> <current>
const fs = require('fs'); const [base, cur] = process.argv.slice(2);
const isRow = (l) => /^\| \d{4}-\d\d-\d\d/.test(l);   // runs (2026-12-13T…) and named passes (2026-09-02-before, 2026-10-13..17 …)
const c = fs.readFileSync(cur, 'utf8').split('\n'), b = fs.readFileSync(base, 'utf8').split('\n');
const first = c.findIndex(isRow), last = c.length - 1 - [...c].reverse().findIndex(isRow);
if (first < 0) throw new Error('no rows in current INDEX');
const byRun = new Map();
for (const r of [...b.filter(isRow), ...c.filter(isRow)]) byRun.set(r.split('|')[1].trim(), r);
const all = [...byRun.keys()].sort().map((k) => byRun.get(k));
fs.writeFileSync(cur, [...c.slice(0, first), ...all, ...c.slice(last + 1)].join('\n'));
console.log(`base ${b.filter(isRow).length} + current ${c.filter(isRow).length} -> ${all.length} rows`);
