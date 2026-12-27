// Commit the two fix-1121 files on fix/b1-1121 in its worktree (named paths only; refuses if anything else is dirty).
const { spawnSync } = require('child_process');
const WT = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/agent-a8567cdd42e245818';
const g = (...a) => { const r = spawnSync('git', a, { cwd: WT, encoding: 'utf8' }); if (r.status !== 0) { console.log('git', a.join(' '), 'FAILED', r.stderr); process.exit(1); } return r.stdout.trim(); };
const FILES = ['electron/services/routerArbiter.ts', 'electron/services/routerArbiter.test.ts'];
if (g('rev-parse', '--abbrev-ref', 'HEAD') !== 'fix/b1-1121') { console.log('REFUSED: branch'); process.exit(2); }
const dirty = spawnSync('git', ['status', '--porcelain'], { cwd: WT, encoding: 'utf8' }).stdout.split('\n').filter(Boolean).map((l) => l.slice(3));
const extra = dirty.filter((f) => !FILES.includes(f)); if (extra.length) { console.log('REFUSED: other dirty files', extra); process.exit(2); }
console.log(g('diff', '--stat'));
g('add', '--', ...FILES);
g('commit', '-m', "fix(router): a Live-shown answer no longer shows or speaks backticks\n\nThe Live display path ran only the unknown-marker stripper; pipeline answers drop backticks in\nverbalStreamFilter. 2026-11-21 flight RE18 showed `git reset ...` with its backticks (8 of ~400 Live\nanswers since 10-08). sendLiveToken now drops backticks, so the tokens, the final, the capture and the\nhistory (all read from shownText) carry none.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>");
console.log('committed', g('rev-parse', 'HEAD'));
