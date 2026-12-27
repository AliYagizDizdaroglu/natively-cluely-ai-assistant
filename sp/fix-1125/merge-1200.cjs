// fix-1125: merge the 12:00 QF flight's inapp.g1 verdicts into its pass record (judge --model claude-opus-5-5). node merge-1200.cjs
// INDEX first is not needed: commit-passes-1121 rebuilds INDEX from HEAD + one row. node merge-1121.cjs
const { spawnSync } = require('child_process'), fs = require('fs');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant', RUN = '2026-11-25T09-24-10-b1-final';
const runDir = `${MAIN}/electron/test/golden/interview60.runs/${RUN}`;
const dst = `${runDir}/interview60.judge.verdicts.json`;
if (fs.existsSync(dst)) { console.log('REFUSED: verdicts already in run'); process.exit(2); }
fs.copyFileSync('C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/fix-1125/grade-flight-1200/verdicts/verdicts.inapp.g1.json', dst);
const r = spawnSync('node', ['electron/test/golden/interview60.judge.mjs', runDir, '--verdicts', dst, '--model', 'claude-opus-5-5'], { cwd: MAIN, encoding: 'utf8' });
console.log('exit', r.status); console.log((r.stdout || '').slice(-2500)); console.log((r.stderr || '').slice(-800));
