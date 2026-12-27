// Full vitest on MAIN from a temp cwd (--root MAIN), invoked via node (no cmd quoting). Prints the summary + FAIL lines.
const { spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vt-'));
const t = Date.now();
const r = spawnSync(process.execPath, [path.join(MAIN, 'node_modules/vitest/vitest.mjs'), 'run', '--root', MAIN], { cwd: tmp, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, CI: '1' } });
const v = (r.stdout || '') + (r.stderr || '');
fs.writeFileSync(path.join(__dirname, 'gate-vitest.log'), v);
console.log(`vitest exit ${r.status} in ${Math.round((Date.now() - t) / 1000)} s`);
console.log((v.match(/^\s*Test Files .*$/m) || ['?'])[0].trim(), '|', (v.match(/^\s*Tests .*$/m) || ['?'])[0].trim());
for (const l of v.split('\n').filter((l) => /FAIL |✗|×/.test(l)).slice(0, 20)) console.log('  ', l.trim().slice(0, 170));
