// af: the two Live runs, SEQUENTIAL (B0 then L1), through et-relcheck\run-app.mjs unchanged (plain gemini-3.8-live, --level bare, all 31 chains). Writes its own PID to chain.pid; logs ids/counts only.
import fs from 'node:fs';
import { spawn } from 'node:child_process';
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
const AF = `${SP}/overnight-1020/af/live`;
fs.writeFileSync(`${AF}/chain.pid`, String(process.pid));
const run = (name, sys) => new Promise((resolve) => {
    const out = fs.openSync(`${AF}/${name}.console.txt`, 'w');
    const p = spawn(process.execPath, ['run-app.mjs', '--level', 'bare', '--system-file', sys, '--name', name], { cwd: `${SP}/et-relcheck`, stdio: ['ignore', out, out] });
    fs.writeFileSync(`${AF}/${name}.pid`, String(p.pid));
    p.on('close', (code) => { fs.appendFileSync(`${AF}/chain.log`, `${new Date().toISOString()} ${name} exit ${code}\n`); resolve(code); });
});
fs.appendFileSync(`${AF}/chain.log`, `${new Date().toISOString()} chain start\n`);
const a = await run('af-B0', `${AF}/app-system.B0.txt`);
if (a !== 0) { fs.appendFileSync(`${AF}/chain.log`, 'B0 failed; L1 not started\n'); process.exit(1); }
const b = await run('af-L1', `${AF}/app-system.L1.txt`);
fs.appendFileSync(`${AF}/chain.log`, `${new Date().toISOString()} chain done (L1 exit ${b})\n`);
