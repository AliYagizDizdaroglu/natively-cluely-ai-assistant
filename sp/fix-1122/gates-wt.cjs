// Gates on the fix/b1-1122 worktree: tsc root, tsc electron (6 pre-existing errors expected), full vitest (--root WT, temp cwd).
const { spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const WT = MAIN + '/.claude/worktrees/agent-a8567cdd42e245818';
const TSC = MAIN + '/node_modules/typescript/bin/tsc', VT = MAIN + '/node_modules/vitest/vitest.mjs';
const run = (label, args, cwd) => { const t = Date.now(); const r = spawnSync(process.execPath, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, CI: '1' } });
  const out = (r.stdout || '') + (r.stderr || ''); fs.writeFileSync(path.join(__dirname, `gate-wt-${label}.log`), out); console.log(`== ${label}: exit ${r.status} in ${Math.round((Date.now() - t) / 1000)} s`); return out; };
console.log('HEAD', spawnSync('git', ['rev-parse', 'HEAD'], { cwd: WT, encoding: 'utf8' }).stdout.trim());
const t1 = run('tsc-root', [TSC, '--noEmit', '-p', WT + '/tsconfig.json'], WT); console.log('   errors:', (t1.match(/error TS\d+/g) || []).length);
const t2 = run('tsc-electron', [TSC, '--noEmit', '-p', WT + '/electron/tsconfig.json'], WT);
console.log('   errors:', (t2.match(/error TS\d+/g) || []).length, [...new Set((t2.match(/^[^\s(]+\(\d+/gm) || []))].join(' '));
const v = run('vitest', [VT, 'run', '--root', WT], fs.mkdtempSync(path.join(os.tmpdir(), 'vt-')));
v = v.replace(/[[0-9;]*m/g, ''); console.log('   ', (v.match(/^\s*Test Files .*$/m) || ['?'])[0].trim(), '|', (v.match(/^\s*Tests .*$/m) || ['?'])[0].trim());
for (const l of v.split('\n').filter((l) => /FAIL /.test(l)).slice(0, 15)) console.log('   ', l.trim().slice(0, 160));
