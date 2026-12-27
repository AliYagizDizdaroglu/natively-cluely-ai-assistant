// List MAIN's worktrees and whether each has node_modules (names only).
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const out = spawnSync('git', ['worktree', 'list', '--porcelain'], { cwd: MAIN, encoding: 'utf8' }).stdout;
for (const b of out.split(/\r?\n\r?\n/)) { const p = (b.match(/^worktree (.*)$/m) || [])[1]; if (!p) continue;
  const br = (b.match(/^branch (.*)$/m) || [, '(detached)'])[1];
  const nm = fs.existsSync(path.join(p, 'node_modules')); console.log(br.replace('refs/heads/', ''), '|', p.replace(MAIN, 'MAIN'), '| node_modules', nm); }
