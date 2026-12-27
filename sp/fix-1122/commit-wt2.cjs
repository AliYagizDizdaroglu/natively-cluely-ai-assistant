// Commit the review follow-up (two files) on fix/b1-1122 in its worktree (named paths only; refuses if anything else is dirty).
const { spawnSync } = require('child_process');
const WT = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/agent-a8567cdd42e245818';
const g = (...a) => { const r = spawnSync('git', a, { cwd: WT, encoding: 'utf8' }); if (r.status !== 0) { console.log('git', a.join(' '), 'FAILED', r.stderr); process.exit(1); } return r.stdout.trim(); };
const FILES = ['electron/llm/verbalStreamFilter.ts', 'electron/llm/verbalStreamFilter.test.ts'];
if (g('rev-parse', '--abbrev-ref', 'HEAD') !== 'fix/b1-1122') { console.log('REFUSED: branch'); process.exit(2); }
if (g('rev-parse', 'HEAD') !== '40c20b114124433ad19b6096dd425eb2768a084e') { console.log('REFUSED: HEAD moved'); process.exit(2); }
const dirty = spawnSync('git', ['status', '--porcelain'], { cwd: WT, encoding: 'utf8' }).stdout.split('\n').filter(Boolean).map((l) => l.slice(3));
const extra = dirty.filter((f) => !FILES.includes(f)); if (extra.length) { console.log('REFUSED: other dirty files', extra); process.exit(2); }
console.log(g('diff', '--stat'));
g('add', '--', ...FILES);
g('commit', '-m', [
  'fix(cues): the header and its streaming hold agree on blanks; a single underscore is not held',
  '',
  'Opus review notes on 40c20b11: a tab inside a header-shaped line made the stream show what',
  'extractCues dropped, and "_x" lines were held though they can never become a header. Both',
  'regexes take plain spaces only; two calibrated tests (fail on 40c20b11, pass now).',
  '',
  'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>',
  ''].join('\n'));
console.log('committed', g('rev-parse', 'HEAD'));
