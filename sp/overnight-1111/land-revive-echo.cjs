// Land feat/turn-revive-default-on (3a800be5, ff) + feat/late-echo-paraphrase (aedf52f4, merge) on MAIN's branch.
// Refuses unless MAIN is on the branch at b763ef77, the index is empty, and every touched path is clean. node land-revive-echo.cjs [--dry]
const { execFileSync } = require('child_process');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const BRANCH = 'fix/coding-style-suffix-all-gemini', BASE = 'b763ef77', REVIVE = '3a800be5', ECHO = 'aedf52f4';
const git = (...a) => execFileSync('git', ['-C', MAIN, ...a], { encoding: 'utf8' }).trim();
const die = (m) => { console.error('REFUSED: ' + m); process.exit(1); };
if (git('symbolic-ref', '--short', 'HEAD') !== BRANCH) die('not on ' + BRANCH);
if (!git('rev-parse', 'HEAD').startsWith(BASE)) die('HEAD is not ' + BASE + ' (' + git('rev-parse', '--short', 'HEAD') + ')');
if (git('diff', '--cached', '--name-only')) die('the shared index has staged changes');
const paths = [...new Set([...git('diff', '--name-only', BASE, REVIVE).split('\n'), ...git('diff', '--name-only', BASE, ECHO).split('\n')].filter(Boolean))];
const dirty = git('status', '--porcelain', '--', ...paths);
if (dirty) die('touched paths are not clean:\n' + dirty);
const before = git('status', '--porcelain', '--untracked-files=no');
console.log(`preconditions OK: ${BRANCH} @ ${BASE}, ${paths.length} touched paths clean`);
if (process.argv.includes('--dry')) process.exit(0);
git('merge', '--ff-only', REVIVE);
git('merge', '--no-ff', ECHO, '-m', 'Merge feat/late-echo-paraphrase: drop a Live paraphrase echo of a recently answered question\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>');
const after = git('status', '--porcelain', '--untracked-files=no');
console.log(after === before ? 'other status lines unchanged' : 'WARNING other status lines changed');
console.log('LANDED ' + git('log', '--oneline', '-3').replace(/\n/g, ' | '));
