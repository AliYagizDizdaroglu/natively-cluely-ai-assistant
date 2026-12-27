// Runs every known-answer file and prints only the FAIL / SUMMARY / crash lines (used for the fix-round "fail before" and "pass after" records).
//   node cal-mut/run-cals.mjs [outfile]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { A8 } from '../a8-common.mjs';
import { calEnv, preflight, totalAttempts } from './spawn-cal.mjs';
const NETLOG = path.join(A8, 'cal-tmp-nonet-runcals.log');
fs.rmSync(NETLOG, { force: true });
preflight(NETLOG);
const out = [];
let bad = 0;
for (const cal of ['a8-build', 'a8-run', 'a8-decide', 'a8-blind', 'a8-slots', 'falsefail-a8']) {
    const r = spawnSync(process.execPath, [path.join(A8, `${cal}.cal.mjs`)], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 600000, env: calEnv(NETLOG) });
    const lines = `${r.stdout}\n${r.stderr}`.split('\n').filter((l) => /^FAIL|^SUMMARY|^(Error|TypeError|ReferenceError)/.test(l));
    if (r.status !== 0) bad++;
    out.push(`=== ${cal}.cal exit ${r.status}`, ...lines.map((l) => l.slice(0, 240)));
}
const net = totalAttempts(NETLOG);
out.push(`NO-NETWORK PRELOAD: ${net.processes} processes reported, fetch attempts outside stubs: ${net.attempts}`);
if (net.attempts) bad++;
const text = out.join('\n') + '\n';
if (process.argv[2]) fs.writeFileSync(process.argv[2], text);
process.stdout.write(text);
process.exit(bad ? 1 : 0);
