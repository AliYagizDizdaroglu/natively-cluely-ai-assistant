// Copies q4-1212/grade-f2 (runner + tally) to n4-1215/<dir>, re-pointed at a new run; OLD = F2's verdicts. Usage: node make-grade.cjs <dir> <runName>
const fs = require('fs');
const [dir, run] = process.argv.slice(2);
const S = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/q4-1212/grade-f2', D = `C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/n4-1215/${dir}`;
fs.mkdirSync(`${D}/verdicts`, { recursive: true });
const BS = String.fromCharCode(92, 92); // the source holds JS-escaped backslashes
const oldRunBs = ['wt-guard', 'electron', 'test', 'golden', 'interview60.runs', '2026-12-13T11-54-23-f2-guard'].join(BS);
const newRunBs = ['wt-integrate', 'electron', 'test', 'golden', 'interview60.runs', run].join(BS);
const rep = (f, pairs) => {
    let s = fs.readFileSync(`${S}/${f}`, 'utf8');
    for (const [a, b] of pairs) { if (!s.includes(a)) throw new Error(`${f}: not found: ${a}`); s = s.split(a).join(b); }
    fs.writeFileSync(`${D}/${f}`, s);
};
rep('run-graders.cjs', [['q4-1212/grade-f2', `n4-1215/${dir}`], [oldRunBs, newRunBs]]);
rep('tally.mjs', [['q4-1212/grade-f2/verdicts', `n4-1215/${dir}/verdicts`], ['q4-1212/grade-f1/verdicts', 'q4-1212/grade-f2/verdicts'],
    ['wt-guard/electron/test/golden/interview60.runs/2026-12-13T11-54-23-f2-guard', `wt-integrate/electron/test/golden/interview60.runs/${run}`]]);
console.log('ok', D);
