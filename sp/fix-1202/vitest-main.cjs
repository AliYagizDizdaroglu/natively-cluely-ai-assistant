// Full vitest of MAIN from a temp cwd with --root MAIN (cwd-relative writes land in the temp dir). Prints the summary lines only.
const { spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vt-1202-'));
const r = spawnSync(process.execPath, [path.join(MAIN, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--root', MAIN], { cwd: tmp, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 1500000 });
const out = (r.stdout || '') + (r.stderr || '');
fs.writeFileSync(path.join(__dirname, 'vitest-main.log'), out);
console.log('exit', r.status);
console.log(out.split(/\r?\n/).filter((l) => /Test Files|Tests |FAIL /.test(l)).map((l) => l.replace(/\x1b\[[0-9;]*m/g, '').slice(0, 200)).join('\n'));
