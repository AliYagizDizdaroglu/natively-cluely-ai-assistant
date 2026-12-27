// Write the review package for fix/b1-1121 (3eab0668..HEAD): log, stat, diff -U12.
const { spawnSync } = require('child_process'), fs = require('fs');
const WT = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/agent-a8567cdd42e245818';
const g = (...a) => spawnSync('git', a, { cwd: WT, encoding: 'utf8' }).stdout;
fs.writeFileSync(__dirname + '/review-livetick.diff', g('log', '--oneline', '3eab0668..HEAD') + '\n' + g('diff', '--stat', '3eab0668', 'HEAD') + '\n' + g('diff', '-U12', '3eab0668', 'HEAD'));
console.log('written');
