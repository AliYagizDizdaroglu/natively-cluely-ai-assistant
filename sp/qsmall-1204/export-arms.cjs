// qsmall-1204: copy the 12-04 flight run folder (no 60 MB prompt log) into the lab, add the model arms' answers, export judge pairs.
// usage: node export-arms.cjs <arm> [<arm> ...]   (answers/interview60.answers.<arm>.json must exist). Prints file names and counts only.
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const RUNNAME = '2026-12-04T03-22-53-b1-final';
const SRC = `${MAIN}/electron/test/golden/interview60.runs/${RUNNAME}`;
const DST = path.join(__dirname, 'run', RUNNAME);
if (!fs.existsSync(DST)) {
  fs.mkdirSync(DST, { recursive: true });
  for (const f of fs.readdirSync(SRC)) if (f !== 'verbal-prompts.log' && fs.statSync(path.join(SRC, f)).isFile()) fs.copyFileSync(path.join(SRC, f), path.join(DST, f));
  console.log('copied run folder files:', fs.readdirSync(DST).length);
}
for (const arm of process.argv.slice(2)) {
  const a = path.join(__dirname, 'answers', `interview60.answers.${arm}.json`);
  const n = Object.values(JSON.parse(fs.readFileSync(a, 'utf8'))).filter((v) => v.spoken).length;
  fs.copyFileSync(a, path.join(DST, path.basename(a)));
  const r = spawnSync(process.execPath, [`${MAIN}/electron/test/golden/interview60.judge.mjs`, DST, '--answers', path.join(DST, path.basename(a)), '--export'], { encoding: 'utf8', cwd: MAIN });
  const pairs = fs.readdirSync(DST).filter((f) => f.startsWith('interview60.judge.pairs.') && f.includes(arm));
  console.log(arm, 'answers', n, 'export exit', r.status, 'pairs files', pairs.join(','), (r.stderr || '').slice(0, 200));
}
