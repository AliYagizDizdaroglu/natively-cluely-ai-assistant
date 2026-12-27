// Run one vitest file in the fix/b1-1122 worktree (from a temp cwd, --root WT). node vt-one.cjs <relative test path> [-t name]
const { spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const WT = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/agent-a8567cdd42e245818';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vt-'));
const r = spawnSync(process.execPath, ['C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/node_modules/vitest/vitest.mjs', 'run', '--root', WT, ...process.argv.slice(2)], { cwd: tmp, encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, CI: '1' } });
const v = ((r.stdout||'')+(r.stderr||'')).replace(/[[0-9;]*m/g,'');
console.log('exit', r.status, '|', (v.match(/^\s*Test Files .*$/m) || ['?'])[0].trim(), '|', (v.match(/^\s*Tests .*$/m) || ['?'])[0].trim());
for (const l of v.split('\n').filter((l) => /FAIL |×|AssertionError|Expected|Received/.test(l)).slice(0, 14)) console.log('  ', l.trim().slice(0, 200));
