// F14d (AMENDMENT-A8.rev1 A8r.7, rev4): the A8 documents into MAIN passes/ as a passes-only commit, built in a temp index
// (shared-index recipe, whole-file variant). Run with cwd anywhere: node land-a8-docs.cjs [--dry]
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const BRANCH = 'fix/coding-style-suffix-all-gemini', OLD = '2ebbba56';
const SRC = __dirname, DEST = 'electron/test/golden/passes';
const FILES = ['AMENDMENT-A8.md', 'AMENDMENT-A8.rev1.md', 'AMENDMENT-A8.rev2.md', 'AMENDMENT-A8.rev3.md', 'AMENDMENT-A8.rev4.md',
    'A8-RECHECK.md', 'A8-REV1-RECHECK.md', 'A8-REV2-CHECK.md', 'USER-RULING-A8.txt'];
const DRY = process.argv.includes('--dry');
const TMPIDX = path.join(SRC, 'land-a8.index');
const git = (args, env) => execFileSync('git', ['-C', MAIN, ...args], { encoding: 'utf8', env: { ...process.env, ...env } }).trim();
const die = (m) => { console.error('REFUSED: ' + m); process.exit(1); };

const rel = FILES.map((f) => `${DEST}/flight-eq-${f}`);
// Preconditions
if (git(['symbolic-ref', '--short', 'HEAD']) !== BRANCH) die('MAIN is not on ' + BRANCH);
const head = git(['rev-parse', 'HEAD']);
if (!head.startsWith(OLD)) die(`HEAD ${head} is not ${OLD}`);
for (const f of FILES) if (!fs.existsSync(path.join(SRC, f))) die('missing source ' + f);
for (const r of rel) if (fs.existsSync(path.join(MAIN, r))) die('already exists in MAIN: ' + r);
if (git(['ls-files', '--', ...rel])) die('paths already in the shared index');
const statusBefore = git(['status', '--porcelain=v1', '--untracked-files=no']);
console.log(`preconditions OK: ${BRANCH} @ ${head.slice(0, 8)}, ${FILES.length} files new`);
if (DRY) { console.log('DRY: would copy + commit:\n  ' + rel.join('\n  ')); process.exit(0); }

// Copy byte-for-byte (copyFileSync: cpSync fails silently on this path)
for (let i = 0; i < FILES.length; i++) fs.copyFileSync(path.join(SRC, FILES[i]), path.join(MAIN, rel[i]));
// Tree in a temp index
try { fs.unlinkSync(TMPIDX); } catch { }
const env = { GIT_INDEX_FILE: TMPIDX };
git(['read-tree', head], env);
git(['update-index', '--add', '--', ...rel], env);
const tree = git(['write-tree'], env);
const changed = git(['diff-tree', '--name-only', '-r', head, tree]).split('\n').filter(Boolean);
if (changed.sort().join('|') !== [...rel].sort().join('|')) die('tree touches other paths: ' + changed.join(', '));
const msg = 'docs(passes): flight-eq amendment A8 (rev1-rev4), its checks and the user rulings, before the replay sitting\n\nF14d of AMENDMENT-A8.rev1 A8r.7: passes-only commit before any replay call (sitting 2026-11-12 from 10:15).\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n';
const NEW = execFileSync('git', ['-C', MAIN, 'commit-tree', tree, '-p', head, '-F', '-'], { input: msg, encoding: 'utf8' }).trim();
// Re-check, stage our paths in the shared index, then compare-and-swap
if (git(['rev-parse', 'HEAD']) !== head) die('HEAD moved');
git(['update-index', '--add', '--', ...rel]);
git(['update-ref', '-m', 'commit: docs(passes) flight-eq A8', `refs/heads/${BRANCH}`, NEW, head]);
fs.unlinkSync(TMPIDX);
// Postconditions
if (git(['rev-parse', 'HEAD^{tree}']) !== tree) die('HEAD tree != built tree');
const ours = git(['status', '--porcelain=v1', '--', ...rel]);
if (ours) die('our paths not clean: ' + ours);
const statusAfter = git(['status', '--porcelain=v1', '--untracked-files=no']);
console.log(statusAfter === statusBefore ? 'other status lines unchanged' : 'WARNING other status lines changed');
console.log(`LANDED ${NEW.slice(0, 8)} on ${BRANCH} (parent ${head.slice(0, 8)}), ${rel.length} files`);
