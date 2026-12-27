// qsmall-1204: per-arm acceptable / weak / wrong from grade/verdicts (same classing as the flight tally: correctness 2 + on_topic 2 =
// acceptable; correctness 0 or on_topic 0 = wrong; else weak). Also lists ids that are wrong. Numbers and ids only.
const fs = require('fs'), path = require('path');
const D = path.join(__dirname, 'grade', 'verdicts');
for (const f of fs.readdirSync(D).filter((x) => x.endsWith('.json')).sort()) {
  const v = JSON.parse(fs.readFileSync(path.join(D, f), 'utf8'));
  const items = Array.isArray(v) ? v : Object.entries(v).map(([id, x]) => ({ id, ...x }));
  let acc = 0, weak = 0, wrong = 0; const wr = [], wk = [];
  for (const it of items) {
    const c = Number(it.correctness ?? it.scores?.correctness), o = Number(it.on_topic ?? it.scores?.on_topic);
    if (!Number.isFinite(c) || !Number.isFinite(o)) { console.log('UNREADABLE item in', f, JSON.stringify(Object.keys(it))); process.exit(2); }
    if (c === 0 || o === 0) { wrong++; wr.push(it.id); } else if (c === 2 && o === 2) acc++; else { weak++; wk.push(it.id); }
  }
  console.log(f.replace(/^verdicts\.|\.json$/g, '').padEnd(12), `n ${items.length}  ${acc}/${weak}/${wrong}`, '| weak', wk.join(',') || '-', '| wrong', wr.join(',') || '-');
}
