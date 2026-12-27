// fix-1123: make fix-1123\grade-1123\ from fix-1122\grade-1122 for the 2026-11-23 flight. Substitutions only (each anchor must hit):
//   run folder name; LAB fix-1122/grade-1122 -> fix-1123/grade-1123; tally: D = 11-23 verdicts (after), OLD = 11-22 verdicts (before).
// node prep-grade-1123.cjs <run folder name>
const fs = require('fs');
const run = process.argv[2]; if (!/^2026-11-23T[\d-]+-b1-final$/.test(run || '')) { console.log('REFUSED: run name'); process.exit(2); }
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp', SRC = `${SP}/fix-1122/grade-1122`, DST = `${SP}/fix-1123/grade-1123`;
const OLDRUN = '2026-11-22T07-52-57-b1-final';
if (fs.existsSync(DST)) { console.log('REFUSED: grade-1123 exists'); process.exit(2); }
fs.mkdirSync(`${DST}/verdicts`, { recursive: true });
const all = (s, a, b, f) => { if (!s.includes(a)) { console.log('REFUSED: anchor', JSON.stringify(a), 'in', f); process.exit(2); } return s.split(a).join(b); };
for (const f of ['build-qwen-pairs.cjs', 'run-graders.cjs', 'qwen-clean.mjs', 'tally.mjs']) {
  let s = fs.readFileSync(`${SRC}/${f}`, 'utf8');
  if (f === 'tally.mjs') {
    s = all(s, "sp/fix-1121/grade-1121/verdicts'", "sp/fix-1122/grade-1122/verdicts'", f);   // OLD first: 11-21 -> 11-22
    s = all(s, "const D = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/fix-1122/grade-1122/verdicts'", "const D = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/fix-1123/grade-1123/verdicts'", f);
  } else if (f === 'run-graders.cjs') s = all(s, 'sp/fix-1122/grade-1122', 'sp/fix-1123/grade-1123', f);
  s = all(s, OLDRUN, run, f);
  fs.writeFileSync(`${DST}/${f}`, `// 2026-11-23 flight: generated from fix-1122/grade-1122/${f} by prep-grade-1123.cjs (run name, LAB, before = 11-22).\n` + s);
}
console.log('grade-1123 ready for', run);
