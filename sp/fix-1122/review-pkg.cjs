// Write the review package for fix/b1-1122 (4145c059..HEAD): log, stat, diff -U12.
const { spawnSync } = require('child_process'), fs = require('fs');
const WT = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/agent-a8567cdd42e245818';
const g = (...a) => spawnSync('git', a, { cwd: WT, encoding: 'utf8' }).stdout;
fs.writeFileSync(__dirname + '/review-header.diff', g('log', '--oneline', '4145c059..HEAD') + '\n' + g('diff', '--stat', '4145c059', 'HEAD') + '\n' + g('diff', '-U12', '4145c059', 'HEAD'));
console.log('written');
