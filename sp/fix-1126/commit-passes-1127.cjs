// fix-1126 (from fix-1125/commit-passes-1200.cjs): commit ONLY the 2026-11-27 00:45 QF flight pass record (+ hand-written addendum) and INDEX.md (HEAD's INDEX + one hand-filled row)
// on MAIN's branch via a temp GIT_INDEX_FILE + commit-tree + update-ref CAS (from commit-passes-0625.cjs). node commit-passes-1200.cjs [--dry]
const { spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const BR = 'refs/heads/fix/coding-style-suffix-all-gemini', EXPECT = 'fba180aa68cd555b7179a7f4213d21e2052a3fb4';
const RUN = '2026-11-26T22-07-53-b1-final';
const IDX = 'electron/test/golden/passes/INDEX.md', REC = `electron/test/golden/passes/${RUN}.md`;
const tmpIndex = path.join(os.tmpdir(), `natively-idx-${process.pid}`);
const g = (args, env, input) => { const r = spawnSync('git', args, { cwd: MAIN, encoding: 'utf8', env: { ...process.env, ...(env || {}) }, input }); if (r.status !== 0) { console.log(`git ${args.join(' ')} FAILED`, r.stderr); process.exit(1); } return r.stdout.trim(); };
const head = g(['rev-parse', BR]);
if (head !== EXPECT) { console.log('REFUSED: branch head', head, '!=', EXPECT); process.exit(2); }
const MARK = '## Arms and comparison (hand-written, 2026-11-27 QF flight)';
const ADD = fs.readFileSync(path.join(__dirname, 'addendum-1127.txt'), 'utf8');
let rec = fs.readFileSync(path.join(MAIN, REC), 'utf8');
if (!rec.includes(MARK)) rec = rec.replace(/\s*$/, '\n') + ADD;
const regenerated = fs.readFileSync(path.join(MAIN, IDX), 'utf8');
const row = regenerated.split('\n').find((l) => l.startsWith(`| ${RUN} |`));
if (!row) { console.log('REFUSED: no row in the regenerated INDEX'); process.exit(2); }
const cells = row.split(' | ');
const inapp = cells.findIndex((c) => c.startsWith('not graded'));
const arms = cells.findIndex((c) => c.startsWith('gemini-3.1-flash-lite_low not graded'));
if (inapp < 0 || arms < 0) { console.log('REFUSED: in-app or arms cell not found'); process.exit(2); }
cells[inapp] = '40/47 (7 weak, 0 wrong; 2nd grader 44/3/0) — QWEN FALLBACK ON (fba180aa follow-ups): qwen-local 0 answers (Gemini healthy), release + warm checks ok; descriptive';
cells[arms] = 'gemini-3.1-flash-lite_low 28/31 · gemini-3.5-flash-lite_captured-high 43/45 · gemini-3.5-flash-lite_high 29/31';
const newRow = cells.join(' | ');
let base = g(['show', `${head}:${IDX}`]);
if (!base.endsWith('\n')) base += '\n';
if (base.includes(`| ${RUN} |`)) { console.log('REFUSED: HEAD INDEX already has the row'); process.exit(2); }
const content = base + newRow + '\n';
if (process.argv.includes('--dry')) { console.log('row ok, cells', cells.length); process.exit(0); }
fs.writeFileSync(path.join(MAIN, REC), rec);
fs.writeFileSync(path.join(MAIN, IDX), content);
try {
    g(['read-tree', head], { GIT_INDEX_FILE: tmpIndex });
    g(['update-index', '--add', IDX, REC], { GIT_INDEX_FILE: tmpIndex });
    const tree = g(['write-tree'], { GIT_INDEX_FILE: tmpIndex });
    const msg = 'docs(passes): the 2026-11-27 QF flight record (Qwen fallback ON @fba180aa; in-app 40/47 + 44/47, 0 wrong; qwen-local idle) + its INDEX row\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n';
    const commit = g(['commit-tree', tree, '-p', head], {}, msg);
    g(['update-ref', BR, commit, head]);
    console.log('committed', commit);
    g(['update-index', '--add', IDX, REC]);
    console.log(g(['status', '--short', '--', 'electron/test/golden/passes']));
} finally { try { fs.unlinkSync(tmpIndex); } catch {} }
