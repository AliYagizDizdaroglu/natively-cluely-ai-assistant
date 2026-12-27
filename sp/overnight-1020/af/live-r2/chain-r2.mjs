// af-live-r2 (amendment S5-live-r2 section 1 / T5; made from af\live\chain.mjs 1f5801361b71): the two Live runs, SEQUENTIAL (B0 then L1), through et-relcheck\run-app.mjs unchanged (plain gemini-3.8-live, --level bare, all 31 chains).
// Changes: (a) run names af-B0r2 / af-L1r2; (b) its log, pids and consoles go to live-r2\ (OUT_DIR); (c) the system files stay af\live\app-system.{B0,L1}.txt; (d) it REFUSES, before spawning anything, if any et-relcheck\runs\af-*r2.* exists (run-app overwrites silently).
// (d) exemption, flagged to the controller: the registered dry runs are named af-dryr2 / af-dryr2L, and af-dryr2.json matches af-*r2.* literally; those files (af-dryr2.*) are exempt, otherwise the registered order (dry runs, then this chain) could never work.
// Importing this file starts nothing (ENTRY GUARD at the bottom). Logs ids/counts only.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const OUT_DIR = HERE;                                   // (b)
export const APP_DIR = `${SP}/overnight-1020/af/live`;         // (c) app-system.B0.txt / app-system.L1.txt
export const RUNS_DIR = `${SP}/et-relcheck/runs`;
export const NAMES = { B0: 'af-B0r2', L1: 'af-L1r2' };         // (a)

/** (d) files of the runs dir that match af-*r2.* (minus the registered dry runs af-dryr2.*) */
export function existingR2(runsDir) {
    return fs.readdirSync(runsDir).filter((f) => /^af-.*r2\./.test(f) && !/^af-dryr2\./.test(f)).sort();
}

/** Runs the chain; returns the exit code (0 = both arms exited 0). runsDir / outDir / spawnFn are injectable for the offline test. */
export async function main({ runsDir = RUNS_DIR, outDir = OUT_DIR, appDir = APP_DIR, spawnFn = spawn } = {}) {
    const hit = existingR2(runsDir);
    if (hit.length) { console.log(`REFUSED: runs already exist for af-*r2.* [${hit}]; run-app would overwrite them silently`); return 2; }
    const sys = { B0: `${appDir}/app-system.B0.txt`, L1: `${appDir}/app-system.L1.txt` };
    for (const [a, f] of Object.entries(sys)) if (!fs.existsSync(f)) { console.log(`REFUSED: system file for ${a} is missing`); return 2; }
    // review fix F4: amendment section 1 "refuses unless shas equal" - checked BEFORE an hour of Live, not at score time
    const sha12 = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 12);
    const pins = [[sys.B0, 'a4fa029cb80e'], [sys.L1, '50bc75ba3718'], [`${SP}/et-relcheck/run-app.mjs`, '4359bb7e8824']];
    for (const [f, want] of pins) { const got = fs.existsSync(f) ? sha12(f) : 'MISSING'; if (got !== want) { console.log(`REFUSED: ${path.basename(f)} sha12 ${got}, registered ${want}`); return 2; } }
    fs.writeFileSync(`${outDir}/chain.pid`, String(process.pid));
    const run = (name, sysFile) => new Promise((resolve) => {
        const out = fs.openSync(`${outDir}/${name}.console.txt`, 'w');
        const p = spawnFn(process.execPath, ['run-app.mjs', '--level', 'bare', '--system-file', sysFile, '--name', name], { cwd: `${SP}/et-relcheck`, stdio: ['ignore', out, out] });
        fs.writeFileSync(`${outDir}/${name}.pid`, String(p.pid));
        p.on('error', () => resolve(1));   // review F5: a spawn error without 'close' must not hang the chain
        p.on('close', (code) => { try { fs.closeSync(out); } catch { /* already closed */ } fs.appendFileSync(`${outDir}/chain.log`, `${new Date().toISOString()} ${name} exit ${code}\n`); resolve(code); });
    });
    fs.appendFileSync(`${outDir}/chain.log`, `${new Date().toISOString()} chain start\n`);
    const a = await run(NAMES.B0, sys.B0);
    if (a !== 0) { fs.appendFileSync(`${outDir}/chain.log`, 'B0 failed; L1 not started\n'); return 1; }
    const b = await run(NAMES.L1, sys.L1);
    fs.appendFileSync(`${outDir}/chain.log`, `${new Date().toISOString()} chain done (L1 exit ${b})\n`);
    return b === 0 ? 0 : 1;
}

// ENTRY GUARD: start the real chain only when this file is the entry point
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(await main());
