// Runs each known-answer file against the stub (cal-mut/stub-all.mjs) and records the first failure line: the "watch it fail first" record.
//   node cal-mut/fail-before.mjs > a8-fail-before.txt
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import { A8 } from '../a8-common.mjs';
import { calEnv, preflight, totalAttempts } from './spawn-cal.mjs';
const NETLOG = path.join(A8, 'cal-tmp-nonet-failbefore.log');
fs.rmSync(NETLOG, { force: true });
preflight(NETLOG);
const stub = pathToFileURL(path.join(A8, 'cal-mut', 'stub-all.mjs')).href;
const cases = [['a8-build.cal.mjs', 'A8_BUILD'], ['a8-run.cal.mjs', 'A8_RUN'], ['a8-decide.cal.mjs', 'A8_DECIDE'], ['a8-blind.cal.mjs', 'A8_BLIND'], ['a8-slots.cal.mjs', 'A8_SLOTS'], ['falsefail-a8.cal.mjs', 'A8_FALSEFAIL']];
let bad = 0;
for (const [cal, env] of cases) {
    const r = spawnSync(process.execPath, [path.join(A8, cal)], { encoding: 'utf8', env: { ...calEnv(NETLOG), [env]: stub } });
    const lines = `${r.stdout}\n${r.stderr}`.split('\n');
    const err = lines.find((l) => /^(Error|TypeError)/.test(l)) ?? lines.find((l) => /^FAIL/.test(l)) ?? '(no failure line)';
    if (r.status === 0) bad++;
    console.log(`${cal.padEnd(24)} against the stub: exit ${r.status}; first failure line: ${err.slice(0, 150)}`);
}
console.log(`SUMMARY ${cases.length - bad} of ${cases.length} cal files fail against the stub; fetch attempts outside stubs: ${totalAttempts(NETLOG).attempts}`);
process.exit(bad ? 1 : 0);
