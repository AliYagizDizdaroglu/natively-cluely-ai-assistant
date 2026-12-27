// fix-1125: make fix-1125\grade-flight-0625\ from fix-1123\grade-1123 for the 2026-11-25 06:15 flight (Qwen shadow ON, no fallback).
// Substitutions only (each anchor must hit): run folder name; LAB fix-1123/grade-1123 -> fix-1125/grade-flight-0625;
// tally: D = this flight's verdicts (after), OLD = 11-23 verdicts (before). Folder name differs from grade-1125 (Task 6 owns that).
// node prep-grade-0625.cjs <run folder name>
const fs = require('fs');
const run = process.argv[2]; if (!/^2026-11-25T[\d-]+-b1-final$/.test(run || '')) { console.log('REFUSED: run name'); process.exit(2); }
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp', SRC = `${SP}/fix-1123/grade-1123`, DST = `${SP}/fix-1125/grade-flight-0625`;
const OLDRUN = '2026-11-23T12-08-13-b1-final';
if (fs.existsSync(DST)) { console.log('REFUSED: grade-flight-0625 exists'); process.exit(2); }
fs.mkdirSync(`${DST}/verdicts`, { recursive: true });
const all = (s, a, b, f) => { if (!s.includes(a)) { console.log('REFUSED: anchor', JSON.stringify(a), 'in', f); process.exit(2); } return s.split(a).join(b); };
for (const f of ['build-qwen-pairs.cjs', 'run-graders.cjs', 'qwen-clean.mjs', 'tally.mjs']) {
  let s = fs.readFileSync(`${SRC}/${f}`, 'utf8');
  if (f === 'tally.mjs') {
    s = all(s, "sp/fix-1122/grade-1122/verdicts'", "sp/fix-1123/grade-1123/verdicts'", f);   // OLD first: 11-22 -> 11-23
    s = all(s, "const D = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/fix-1123/grade-1123/verdicts'", "const D = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/fix-1125/grade-flight-0625/verdicts'", f);
  } else if (f === 'run-graders.cjs') s = all(s, 'sp/fix-1123/grade-1123', 'sp/fix-1125/grade-flight-0625', f);
  s = all(s, OLDRUN, run, f);
  fs.writeFileSync(`${DST}/${f}`, `// 2026-11-25 06:15 flight: generated from fix-1123/grade-1123/${f} by prep-grade-0625.cjs (run name, LAB, before = 11-23).\n` + s);
}
console.log('grade-flight-0625 ready for', run);
