// fix-1119: commit ONLY the 11-17 pass record + INDEX.md (HEAD's INDEX plus one hand-written 11-17 row) on MAIN's branch, through a temp
// GIT_INDEX_FILE (MAIN's shared index untouched; tooling_commit_shared_index), update-ref with CAS. Writes INDEX.md in the working tree
// to the committed content, so the guard's clean-tree check (10b) passes. node commit-passes-1117.cjs [--dry]
const { spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const BR = 'refs/heads/fix/coding-style-suffix-all-gemini', EXPECT = '5313434184f33520ffe17e1fb6f6645febda6aa6';
const IDX = 'electron/test/golden/passes/INDEX.md', REC = 'electron/test/golden/passes/2026-11-17T05-22-59-b1-final.md';
const tmpIndex = path.join(os.tmpdir(), `natively-idx-${process.pid}`);
const g = (args, env, input) => { const r = spawnSync('git', args, { cwd: MAIN, encoding: 'utf8', env: { ...process.env, ...(env || {}) }, input }); if (r.status !== 0) { console.log(`git ${args.join(' ')} FAILED: ${r.stderr}`); process.exit(1); } return r.stdout.trim(); };
const head = g(['rev-parse', BR]);
if (head !== EXPECT) { console.log('REFUSED: branch head', head, '!=', EXPECT); process.exit(2); }
const regenerated = fs.readFileSync(path.join(MAIN, IDX), 'utf8');
const row = regenerated.split('\n').find((l) => l.startsWith('| 2026-11-17T05-22-59-b1-final |'));
if (!row) { console.log('REFUSED: no 11-17 row in the regenerated INDEX'); process.exit(2); }
const cells = row.split(' | ');
const inapp = cells.findIndex((c) => c.startsWith('29/31'));
if (inapp < 0) { console.log('REFUSED: in-app cell not found'); process.exit(2); }
cells[inapp] = '43/47 (3 weak, 1 wrong: EF01 stream died mid-answer) — mains 29/31, follow-ups 14/16; descriptive; Qwen live shadow 15/30/1 raw, 39/7/0 after the app filters (2026-11-19)';
const newRow = cells.join(' | ');
let base = g(['show', `${head}:${IDX}`]);
if (!base.endsWith('\n')) base += '\n';
const content = base + newRow + '\n';
if (process.argv.includes('--dry')) { console.log('row:', newRow.slice(0, 400)); process.exit(0); }
fs.writeFileSync(path.join(MAIN, IDX), content);
try {
    g(['read-tree', head], { GIT_INDEX_FILE: tmpIndex });
    g(['update-index', '--add', IDX, REC], { GIT_INDEX_FILE: tmpIndex });
    const tree = g(['write-tree'], { GIT_INDEX_FILE: tmpIndex });
    const msg = 'docs(passes): the 2026-11-17 b1-final flight record (graded: in-app 43/47, 1 wrong EF01) + its INDEX row\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n';
    const commit = g(['commit-tree', tree, '-p', head], {}, msg);
    g(['update-ref', BR, commit, head]);
    console.log('committed', commit);
    // the shared index still has the old blobs for these two paths: refresh just them so status reads clean
    g(['update-index', '--add', IDX, REC]);
    console.log(g(['status', '--short']));
} finally { try { fs.unlinkSync(tmpIndex); } catch {} }
