// Run the plain b1 smoke DRY twin for T (guard only, never starts the app); full output to dry-smoke.out.txt, last lines printed.
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const T = process.argv[2];
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const L = 'C:\\Users\\sotka\\OneDrive\\Masaüstü\\natively-lab\\sp\\bundle-1\\smoke\\launch-b1-smoke-dry.cmd';
const r = spawnSync('cmd.exe', ['/c', L, T], { cwd: MAIN, encoding: 'utf8', timeout: 600000, windowsVerbatimArguments: false });
const out = (r.stdout || '') + (r.stderr || '');
fs.writeFileSync(path.join(__dirname, 'dry-smoke.out.txt'), out);
console.log('exit', r.status); console.log(out.trim().split(/\r?\n/).slice(-14).join('\n'));
const errs = fs.readdirSync(os.tmpdir()).filter((f) => /^natively-b1-.*-launcher-error\.log$/.test(f)); console.log('launcher error logs:', errs.join(', ') || 'none');
