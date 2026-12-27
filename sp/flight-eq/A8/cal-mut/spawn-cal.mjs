// Shared by every harness that spawns a cal (run-cals, fail-before, a8-mutate): the environment that puts the no-network preload in front of every
// node process, the children of the cals included (NODE_OPTIONS is inherited), and a preflight that proves the preload works before any cal or mutant starts.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { A8 } from '../a8-common.mjs';

const NONET = pathToFileURL(path.join(A8, 'cal-mut', 'nonet.mjs')).href;
export function calEnv(logFile) {
    return { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import=${NONET}`.trim(), A8_NONET_LOG: logFile, A8_CAL: '1' };
}
/** Throws unless a fresh node process under calEnv cannot fetch. Call BEFORE the first cal or mutant. */
export function preflight(logFile) {
    const r = spawnSync(process.execPath, ['-e', "fetch('http://127.0.0.1:9/').then(()=>console.log('FETCH WENT OUT'),(e)=>console.log(e.message))"], { encoding: 'utf8', env: calEnv('') });      // the probe's own attempt is deliberate and is not logged
    if (!/NETWORK BLOCKED IN CAL/.test(r.stdout)) throw new Error(`no-network preflight FAILED (got: ${r.stdout.trim().slice(0, 80)}): nothing will be run`);
}
/** Sums the `fetch-attempts` lines the preloaded processes appended; returns { processes, attempts }. */
export function totalAttempts(logFile) {
    const lines = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean) : [];
    return { processes: lines.length, attempts: lines.reduce((n, l) => n + Number(/fetch-attempts (\d+)/.exec(l)?.[1] ?? 0), 0) };
}
