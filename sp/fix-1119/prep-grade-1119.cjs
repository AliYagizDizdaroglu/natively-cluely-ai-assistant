// fix-1119: make grade-1119\ from the 11-17 scripts for the 11-19 reflight. Only the run folder name, LAB and the comment header change;
// the grader runner gains the 'qwen-cleaned' arm (pairs from qwen-clean.mjs). node prep-grade-1119.cjs <run folder name>
const fs = require('fs'), path = require('path');
const run = process.argv[2];
if (!/^2026-11-19T\d\d-\d\d-\d\d-b1-final$/.test(run || '')) { console.log('REFUSED: run name', run); process.exit(2); }
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp', SRC = `${SP}/overnight-1111/grade-1117`, DST = `${SP}/fix-1119/grade-1119`;
const OLD = '2026-11-17T05-22-59-b1-final';
if (fs.existsSync(DST)) { console.log('REFUSED: grade-1119 exists'); process.exit(2); }
fs.mkdirSync(path.join(DST, 'verdicts'), { recursive: true }); fs.mkdirSync(path.join(DST, 'grading'));
const sub = (s) => { const n = s.split(OLD).length - 1; if (n < 1) { console.log('REFUSED: run name not found'); process.exit(2); } return s.split(OLD).join(run); };
let g = sub(fs.readFileSync(`${SRC}/run-graders.cjs`, 'utf8'));
g = g.replace("natively-lab/sp/overnight-1111/grade-1117'", "natively-lab/sp/fix-1119/grade-1119'");
g = g.replace("qwen: 'interview60.judge.pairs.qwen-live-shadow.json' }", "qwen: 'interview60.judge.pairs.qwen-live-shadow.json', 'qwen-cleaned': 'interview60.judge.pairs.qwen-live-shadow-cleaned.json' }");
if (!g.includes('fix-1119/grade-1119') || !g.includes("'qwen-cleaned'")) { console.log('REFUSED: runner edits did not apply'); process.exit(2); }
fs.writeFileSync(`${DST}/run-graders.cjs`, '// 2026-11-19 reflight: copied from grade-1117 by prep-grade-1119.cjs (run name, LAB, + qwen-cleaned arm).\n' + g);
fs.writeFileSync(`${DST}/build-qwen-pairs.cjs`, '// 2026-11-19 reflight: copied from grade-1117 (run name only).\n' + sub(fs.readFileSync(`${SRC}/build-qwen-pairs.cjs`, 'utf8')));
fs.writeFileSync(`${DST}/qwen-clean.mjs`, '// 2026-11-19 reflight: copied from fix-1119/qwen-clean.mjs (run name only).\n' + sub(fs.readFileSync(`${SP}/fix-1119/qwen-clean.mjs`, 'utf8')));
console.log('grade-1119 ready for', run);
