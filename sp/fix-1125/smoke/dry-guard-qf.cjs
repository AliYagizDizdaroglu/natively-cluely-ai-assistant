// Dry check of the QF smoke guard: take every `set NAME=VALUE` line of launch-qf-smoke.cmd that comes before the guard call,
// run guard-qf.mjs --kind smoke (WITHOUT --require-precheck) with exactly that env from MAIN's cwd, print its output lines (names/counts only).
// node dry-guard-qf.cjs "yyyy-MM-dd HH:mm"
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const T = process.argv[2]; if (!/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(T || '')) { console.log('usage: dry-guard-qf.cjs "yyyy-MM-dd HH:mm"'); process.exit(2); }
const KIND = process.argv[3] === 'flight' ? 'flight' : 'smoke';   // optional 2nd arg: flight -> launch-qf-flight.cmd
const cmd = fs.readFileSync(path.join(__dirname, `launch-qf-${KIND}.cmd`), 'utf8').split(/\r?\n/);
const stop = cmd.findIndex((l) => l.includes(`guard-qf.mjs" --kind ${KIND}`));
const env = { ...process.env };
for (const l of cmd.slice(0, stop)) { const m = /^set ([A-Z0-9_]+)=(.*)$/.exec(l); if (m) { if (m[2] === '') delete env[m[1]]; else env[m[1]] = m[2].replace('%~1', T); } }   // cmd `set X=` unsets X
const r = spawnSync(process.execPath, [path.join(__dirname, 'guard-qf.mjs'), '--kind', KIND], { cwd: 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant', env, encoding: 'utf8', timeout: 180000 });
console.log('guard exit', r.status); console.log(((r.stdout || '') + (r.stderr || '')).split(/\r?\n/).filter(Boolean).slice(-8).map((s) => s.slice(0, 300)).join('\n'));
