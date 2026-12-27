// Runs a b1 dry twin (guards only: no app, no audio, no model call) from MAIN's cwd and prints exit + log tail + error-log presence.
//   node run-dry.cjs smoke|flight "yyyy-MM-dd HH:mm"
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const kind = process.argv[2], T = process.argv[3];
if (!['smoke', 'flight'].includes(kind) || !/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(T || '')) { console.log('usage: smoke|flight "yyyy-MM-dd HH:mm"'); process.exit(2); }
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const L = path.resolve(__dirname, '..', 'bundle-1', kind === 'smoke' ? 'smoke' : 'flight', `launch-b1-${kind}-dry.cmd`);
const t = Date.now();
const r = spawnSync('cmd.exe', ['/d', '/s', '/c', `""${L}" "${T}""`], { cwd: MAIN, encoding: 'utf8', windowsVerbatimArguments: true, timeout: 900000 });
console.log(`dry ${kind} exit ${r.status} in ${Math.round((Date.now() - t) / 1000)} s`);
const log = path.join(MAIN, 'electron/test/golden/interview60.runs', `b1-${kind}-dry.launcher.log`);
if (fs.existsSync(log)) for (const l of fs.readFileSync(log, 'utf8').split(/\r?\n/).filter((l) => /===|GUARD|REFUSED|FAIL|fail/.test(l)).slice(-8)) console.log('  ', l.slice(0, 400));
const err = path.join(os.tmpdir(), `natively-b1-${kind}-launcher-error.log`);
console.log('error log exists:', fs.existsSync(err), fs.existsSync(err) ? fs.readFileSync(err, 'utf8').slice(0, 400) : '');
