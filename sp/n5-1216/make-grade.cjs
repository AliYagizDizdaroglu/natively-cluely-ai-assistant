// Copies n4-1215/<srcDir> (runner + tally) to n5-1216/<dir>, re-pointed at a new wt-n5 run; OLD = the n4-1215 verdicts of the same kind.
// Usage: node make-grade.cjs <srcDir: grade-n4|grade-drill> <dir> <runName>
const fs = require('fs');
const [src, dir, run] = process.argv.slice(2);
const OLDRUN = { 'grade-n4': '2026-12-15T09-57-30-n4-flight', 'grade-drill': '2026-12-15T10-52-25-n4-drill' }[src];
const OLDV = { 'grade-n4': 'q4-1212/grade-f2/verdicts', 'grade-drill': 'q4-1214/grade-f5b/verdicts' }[src];
if (!OLDRUN || !dir || !run) { console.error('usage: node make-grade.cjs grade-n4|grade-drill <dir> <runName>'); process.exit(2); }
const S = `C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/n4-1215/${src}`, D = `C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/n5-1216/${dir}`;
fs.mkdirSync(`${D}/verdicts`, { recursive: true });
const BS = String.fromCharCode(92, 92); // the source holds JS-escaped backslashes
const runBs = (wt, r) => [wt, 'electron', 'test', 'golden', 'interview60.runs', r].join(BS);
const rep = (f, pairs) => {
    let s = fs.readFileSync(`${S}/${f}`, 'utf8');
    for (const [a, b] of pairs) { if (!s.includes(a)) throw new Error(`${f}: not found: ${a}`); s = s.split(a).join(b); }
    fs.writeFileSync(`${D}/${f}`, s);
};
rep('run-graders.cjs', [[`n4-1215/${src}`, `n5-1216/${dir}`], [runBs('wt-integrate', OLDRUN), runBs('wt-n5', run)]]);
rep('tally.mjs', [[`n4-1215/${src}/verdicts`, `n5-1216/${dir}/verdicts`], [OLDV, `n4-1215/${src}/verdicts`],
    [`wt-integrate/electron/test/golden/interview60.runs/${OLDRUN}`, `wt-n5/electron/test/golden/interview60.runs/${run}`]]);
console.log('ok', D);
