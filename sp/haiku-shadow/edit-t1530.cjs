const fs = require('fs');
const path = require('path');
const G = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/bundle-1/flight/grade/';
const reps = {
  'score-b1.mjs': [["T: IS_R6 ? '2026-11-04 10:30'", "T: IS_R6 ? '2026-11-04 15:30'"]],
  'launch-grader-b1.mjs': [["b3cd1b9f / 2026-11-04 10:30", "b3cd1b9f / 2026-11-04 15:30"], ["T: IS_R6 ? '2026-11-04 10:30'", "T: IS_R6 ? '2026-11-04 15:30'"]],
  'cal-score-b1.mjs': [
    ["T: '2026-11-04 10:30', Twrong: '2026-11-04 10:31', clock: 'Wed 11/04/2026 10:30:01.34'", "T: '2026-11-04 15:30', Twrong: '2026-11-04 15:31', clock: 'Wed 11/04/2026 15:30:01.34'"],
    ["runH: 10, beforeH: 9, deadline: '2026-11-05", "runH: 15, beforeH: 14, deadline: '2026-11-05"]],
  'mutants-score-b1-r6.mjs': [["T: IS_R6 ? '2026-11-04 10:30' :\", \"T: IS_R6 ? '2026-11-04 10:31' :", "T: IS_R6 ? '2026-11-04 15:30' :\", \"T: IS_R6 ? '2026-11-04 15:31' :"]],
};
const D = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/haiku-shadow/T1104-to-1530.diff.txt';
fs.writeFileSync(D, '');
const { spawnSync } = require('child_process');
for (const [f, rs] of Object.entries(reps)) {
  const p = G + f;
  let t = fs.readFileSync(p, 'utf8');
  fs.copyFileSync(p, p + '.pre-r6-T1530.bak');
  for (const [a, b] of rs) {
    const n = t.split(a).length - 1;
    if (n !== 1) throw new Error(f + ' matches=' + n + ' ' + a);
    t = t.replace(a, () => b);
  }
  fs.writeFileSync(p, t);
  const d = spawnSync('diff', ['-u', p + '.pre-r6-T1530.bak', p], { encoding: 'utf8' });
  fs.appendFileSync(D, '=== flight/grade/' + f + '\n' + d.stdout);
}
console.log('edited');
