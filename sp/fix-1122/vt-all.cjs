// Full vitest on the fix/b1-1122 worktree (temp cwd, --root WT), totals with ANSI stripped + failing file names.
const { spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant', WT = MAIN + '/.claude/worktrees/agent-a8567cdd42e245818';
const r = spawnSync(process.execPath, [MAIN + '/node_modules/vitest/vitest.mjs', 'run', '--root', WT], { cwd: fs.mkdtempSync(path.join(os.tmpdir(), 'vt-')), encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, CI: '1' } });
const v = ((r.stdout || '') + (r.stderr || '')).replace(/\u001b\[[0-9;]*m/g, '');
console.log('exit', r.status, '|', (v.match(/^\s*Test Files .*$/m) || ['?'])[0].trim(), '|', (v.match(/^\s*Tests .*$/m) || ['?'])[0].trim());
for (const l of [...new Set(v.split('\n').filter((l) => /^\s*(FAIL|×)/.test(l)).map((l) => l.trim().slice(0, 160)))].slice(0, 12)) console.log('  ', l);
