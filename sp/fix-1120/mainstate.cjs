// Prints MAIN's branch, head, status (short) and worktree list. Read-only.
const { spawnSync } = require('child_process');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
for (const a of [['rev-parse', '--abbrev-ref', 'HEAD'], ['rev-parse', 'HEAD'], ['status', '--short'], ['worktree', 'list']]) {
    const r = spawnSync('git', a, { cwd: MAIN, encoding: 'utf8' });
    console.log(`$ git ${a.join(' ')}\n${(r.stdout || r.stderr).trim()}`);
}
