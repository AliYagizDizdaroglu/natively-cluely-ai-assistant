// fix-1122: make fix-1122\grade-1122\ from fix-1121\grade-1121 for the 2026-11-22 flight. Substitutions only:
//   run folder name; LAB fix-1121/grade-1121 -> fix-1122/grade-1122; tally: D = 11-22 verdicts (after), OLD = 11-21 verdicts (before), labels.
// node prep-grade-1122.cjs <run folder name>
const fs = require('fs'), path = require('path');
const run = process.argv[2];
if (!/^2026-11-22T\d\d-\d\d-\d\d-b1-final$/.test(run || '')) { console.log('REFUSED: run name', run); process.exit(2); }
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp', SRC = `${SP}/fix-1121/grade-1121`, DST = `${SP}/fix-1122/grade-1122`;
const OLDRUN = '2026-11-21T17-53-53-b1-final';
if (fs.existsSync(DST)) { console.log('REFUSED: grade-1122 exists'); process.exit(2); }
fs.mkdirSync(path.join(DST, 'verdicts'), { recursive: true }); fs.mkdirSync(path.join(DST, 'grading'));
const must = (s, a, b, file) => { if (!s.includes(a)) { console.log(`REFUSED: ${file} lacks ${a}`); process.exit(2); } return s.split(a).join(b); };
for (const f of ['run-graders.cjs', 'build-qwen-pairs.cjs', 'qwen-clean.mjs', 'tally.mjs']) {
  let s = fs.readFileSync(`${SRC}/${f}`, 'utf8');
  s = must(s, OLDRUN, run, f);
  if (f === 'run-graders.cjs') s = must(s, "sp/fix-1121/grade-1121'", "sp/fix-1122/grade-1122'", f);
  if (f === 'tally.mjs') {
    s = must(s, "sp/fix-1121/grade-1121/verdicts'", "sp/fix-1122/grade-1122/verdicts'", f); // D = after (11-22) first, else both lines match
    s = must(s, "sp/fix-1119/grade-1119/verdicts'", "sp/fix-1121/grade-1121/verdicts'", f); // OLD = before (11-21)
    s = must(s, '`11-21 ${a}`', '`11-22 ${a}`', f);                                          // labels: after first, then before
    s = must(s, '`11-19 ${a}`', '`11-21 ${a}`', f);
  }
  fs.writeFileSync(`${DST}/${f}`, `// 2026-11-22 flight: generated from fix-1121/grade-1121/${f} by prep-grade-1122.cjs (run name, LAB, before = 11-21).\n` + s);
}
console.log('grade-1122 ready for', run);
