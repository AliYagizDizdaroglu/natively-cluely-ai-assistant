// fix-1126: arm the QF smoke or flight at T (the 11-25 recipe in one place). Never starts the app.
//   node arm-qf.cjs smoke|flight "yyyy-MM-dd HH:mm" [--register]
// Without --register: dry checks only (QF guard dry with the launcher's env; prints guard lines). With --register: also registers the tasks
// (fix-1121/register.cjs <kind> all T) and points the main task at launch-qf-<kind>.cmd (set-qf-action.cjs, UTF-8 read-back).
// Refuses if Wow.exe runs (GPU + sound), if any electron.exe runs, or if %TEMP%\natively-b1-*-launcher-error.log exists (rename it first).
const { spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const [KIND, T] = process.argv.slice(2), REG = process.argv.includes('--register');
if (!/^(smoke|flight)$/.test(KIND || '') || !/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(T || '')) { console.log('usage: arm-qf.cjs smoke|flight "yyyy-MM-dd HH:mm" [--register]'); process.exit(2); }
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
const tl = spawnSync('tasklist', { encoding: 'utf8' }).stdout || '';
if (/^Wow\.exe/im.test(tl)) { console.log('REFUSED: Wow.exe is running'); process.exit(3); }
if (/^electron\.exe/im.test(tl)) { console.log('REFUSED: electron.exe is running'); process.exit(3); }
const errs = fs.readdirSync(os.tmpdir()).filter((f) => /^natively-b1-.*-launcher-error\.log$/.test(f));
if (errs.length) { console.log('REFUSED: stale launcher error log(s):', errs.join(', ')); process.exit(3); }
const run = (args) => { const r = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 600000 }); console.log(`$ node ${path.basename(args[0])} ${args.slice(1).join(' ')} -> exit ${r.status}`); console.log(((r.stdout || '') + (r.stderr || '')).trim().split(/\r?\n/).slice(-10).join('\n')); return r.status; };
if (REG) {
    if (run([`${SP}/fix-1121/register.cjs`, KIND, 'all', T]) !== 0) process.exit(4);
    if (run([`${SP}/fix-1125/smoke/set-qf-action.cjs`, T, KIND]) !== 0) process.exit(4);
}
const g = run([`${SP}/fix-1125/smoke/dry-guard-qf.cjs`, T, KIND]);
console.log(g === 0 ? 'QF GUARD DRY OK' : 'QF GUARD DRY: see lines above (a clock row fails when T is far away)');
