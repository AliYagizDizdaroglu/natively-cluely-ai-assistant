// fix-1126: add the worktree for the Qwen follow-ups at MAIN's head 9525accb (git run with cwd MAIN).
const { spawnSync } = require('child_process');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const r = spawnSync('git', ['worktree', 'add', MAIN + '/.claude/worktrees/qwen-followups', '-b', 'fix/qwen-followups', '9525accb'], { cwd: MAIN, encoding: 'utf8' });
console.log(r.status, (r.stdout + r.stderr).trim().split('\n').slice(-2).join(' | '));
