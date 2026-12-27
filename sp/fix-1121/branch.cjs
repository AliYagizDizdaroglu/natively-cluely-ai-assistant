// In the merged fix/b1-1120-frag worktree: refuse if dirty, then create fix/b1-1121 at MAIN's 3eab0668 and switch to it.
const { spawnSync } = require('child_process');
const WT = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/agent-a8567cdd42e245818';
const g = (...a) => { const r = spawnSync('git', a, { cwd: WT, encoding: 'utf8' }); return { ok: r.status === 0, out: (r.stdout || '').trim() + (r.stderr || '').trim() }; };
const st = g('status', '--porcelain').out; console.log('status:', st || '(clean)');
if (st) { console.log('REFUSED: dirty worktree'); process.exit(2); }
console.log(g('switch', '-c', 'fix/b1-1121', '3eab0668b4021fac210dc37def3a3a9fe5be4fee').out);
console.log('HEAD', g('rev-parse', 'HEAD').out, g('rev-parse', '--abbrev-ref', 'HEAD').out);
