// fix-1121: make fix-1121\grade-1121\ from fix-1119\grade-1119 for the 11-21 flight. Substitutions only:
//   run folder name; LAB fix-1119/grade-1119 -> fix-1121/grade-1121 (the tally's OLD compare dir becomes 11-19's verdicts = the "before");
//   in-app pairs: the hand-corrected file -> the plain export (fix E makes the export correct; no hand correction this time).
// node prep-grade-1121.cjs <run folder name>
const fs = require('fs'), path = require('path');
const run = process.argv[2];
if (!/^2026-11-21T\d\d-\d\d-\d\d-b1-final$/.test(run || '')) { console.log('REFUSED: run name', run); process.exit(2); }
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp', SRC = `${SP}/fix-1119/grade-1119`, DST = `${SP}/fix-1121/grade-1121`;
const OLDRUN = '2026-11-19T13-08-08-b1-final';
if (fs.existsSync(DST)) { console.log('REFUSED: grade-1121 exists'); process.exit(2); }
fs.mkdirSync(path.join(DST, 'verdicts'), { recursive: true }); fs.mkdirSync(path.join(DST, 'grading'));
const must = (s, a, b, file) => { if (!s.includes(a)) { console.log(`REFUSED: ${file} lacks ${a}`); process.exit(2); } return s.split(a).join(b); };
for (const f of ['run-graders.cjs', 'build-qwen-pairs.cjs', 'qwen-clean.mjs', 'tally.mjs']) {
  let s = fs.readFileSync(`${SRC}/${f}`, 'utf8');
  s = must(s, OLDRUN, run, f);
  if (f === 'run-graders.cjs') s = must(s, 'fix-1119/grade-1119', 'fix-1121/grade-1121', f);
  if (f === 'tally.mjs') {
    s = must(s, "sp/fix-1119/grade-1119/verdicts'", "sp/fix-1121/grade-1121/verdicts'", f); // D = after (11-21); before OLD's rewrite, else both lines match
    s = must(s, 'overnight-1111/grade-1117/verdicts', 'fix-1119/grade-1119/verdicts', f);   // OLD = before (11-19)
    s = must(s, '`11-19 ${a}`', '`11-21 ${a}`', f);                                          // labels: after first, then before
    s = must(s, '`11-17 ${a}`', '`11-19 ${a}`', f);
    s = must(s, "'captured-high', 'qwen']) if", "'captured-high', 'qwen', 'qwen-cleaned']) if", f);
  }
  if (s.includes('interview60.judge.pairs.inapp-corrected.json')) s = s.split('interview60.judge.pairs.inapp-corrected.json').join('interview60.judge.pairs.json');
  fs.writeFileSync(`${DST}/${f}`, `// 2026-11-21 flight: generated from fix-1119/grade-1119/${f} by prep-grade-1121.cjs (run name, LAB, plain export pairs).\n` + s);
}
console.log('grade-1121 ready for', run);
