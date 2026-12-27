// Verdict counts of several judge or raw-verdict files restricted to the ids the FIRST file graded (no answer text).
// Raw verdict files (scores only) are classed with interview60.judge.mjs's verdictOf rule.
// node same-ids.cjs <judge.first.json> <judge-or-verdicts.other.json>...
const fs = require('fs');
const verdictOf = ({ correctness, on_topic, delivery }) =>
    correctness === 0 || on_topic === 0 ? 'wrong' : correctness === 2 && on_topic === 2 && delivery >= 1 ? 'acceptable' : 'weak';
const load = (f) => { const j = JSON.parse(fs.readFileSync(f, 'utf8')); return j.items ?? j; };
const ids = Object.keys(load(process.argv[2])).filter((k) => !k.includes('#'));
for (const f of process.argv.slice(2)) {
    const it = load(f); const c = {}; let missing = 0;
    for (const id of ids) { const x = it[id]; if (!x) { missing++; continue; } const v = x.verdict ?? verdictOf(x); c[v] = (c[v] ?? 0) + 1; }
    console.log(f.split(/[\\/]/).pop(), JSON.stringify(c), 'missing', missing, 'of', ids.length);
}
