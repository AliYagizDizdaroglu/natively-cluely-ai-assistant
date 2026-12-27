// Commit the two fix-1122 files on fix/b1-1122 in its worktree (named paths only; refuses if anything else is dirty).
const { spawnSync } = require('child_process');
const WT = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/agent-a8567cdd42e245818';
const g = (...a) => { const r = spawnSync('git', a, { cwd: WT, encoding: 'utf8' }); if (r.status !== 0) { console.log('git', a.join(' '), 'FAILED', r.stderr); process.exit(1); } return r.stdout.trim(); };
const FILES = ['electron/llm/verbalStreamFilter.ts', 'electron/llm/verbalStreamFilter.test.ts'];
if (g('rev-parse', '--abbrev-ref', 'HEAD') !== 'fix/b1-1122') { console.log('REFUSED: branch'); process.exit(2); }
const dirty = spawnSync('git', ['status', '--porcelain'], { cwd: WT, encoding: 'utf8' }).stdout.split('\n').filter(Boolean).map((l) => l.slice(3));
const extra = dirty.filter((f) => !FILES.includes(f)); if (extra.length) { console.log('REFUSED: other dirty files', extra); process.exit(2); }
console.log(g('diff', '--stat'));
g('add', '--', ...FILES);
g('commit', '-m', 'fix(cues): an invented header line after the cue block is no longer spoken\n\nThe model sometimes writes a section header such as "__SPOKEN ANSWER__" or "__spoken answer__"\nbetween the __CUES__ block and the answer. stripCueBlock passed it on as prose and the\nunknown-marker stripper only matches __UPPERCASE_NO_SPACES__, so it reached the screen and the\nreader (2026-11-22 flight: RH06, RH08, RH09, delivery 0). extractCues and stripCueBlock now drop\none whole-line __words__ header (not __MORE__/__CUES__) directly after the block; a partial line\nthat can still become one is held to its newline. Replay of 864 stored raw answers: 7 headers\ndropped, 0 other differences.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n');
console.log('committed', g('rev-parse', 'HEAD'));
