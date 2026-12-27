const fs = require('fs');
const { spawnSync } = require('child_process');
const G = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/bundle-1/flight/grade/';
const NONET = 'file:///C:/Users/sotka/OneDrive/Masa%C3%BCst%C3%BC/natively-lab/sp/flight-eq/A8/cal-mut/nonet.mjs';
const env = { ...process.env, NODE_OPTIONS: '--import=' + NONET, A8_NONET_LOG: 'C:/Users/sotka/AppData/Local/Temp/claude/t1530-nonet.log' };
fs.rmSync(env.A8_NONET_LOG, { force: true });
const jobs = [
  ['cal-score-b1.r6.T1530.out.txt', ['cal-score-b1.mjs', '--label', 'b1-final-r6', '--work', 'C:/Users/sotka/natively-fixtures/b1score-cal']],
  ['cal-score-b1.r4.T1530.out.txt', ['cal-score-b1.mjs', '--label', 'b1-final-r4', '--work', 'C:/Users/sotka/natively-fixtures/b1score-cal']],
  ['mutants-score-b1-r6.T1530.out.txt', ['mutants-score-b1-r6.mjs']],
  ['mutants-score-b1-r4.T1530.out.txt', ['mutants-score-b1-r4.mjs']],
  ['cal-haiku-read-b1.T1530.out.txt', ['--import=' + NONET, 'cal-haiku-read-b1.mjs']],
  ['score-b1.r6.T1530.dryrun.out.txt', ['score-b1.mjs', '--label', 'b1-final-r6']],
];
const only = process.argv[2];
for (const [out, args] of jobs) {
  if (only && !out.includes(only)) continue;
  const r = spawnSync('node', args, { cwd: G, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  fs.writeFileSync(G + out, (r.stdout || '') + (r.stderr || ''));
  const t = (r.stdout || '').trim().split('\n');
  console.log(out, 'exit', r.status, '|', t[t.length - 1]);
}
