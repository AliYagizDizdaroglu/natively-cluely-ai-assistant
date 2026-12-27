// fix-1121: commit ONLY the 2026-11-21 flight pass record (+ hand-written addendum) and INDEX.md (HEAD's INDEX + one hand-filled row) on
// MAIN's branch via a temp GIT_INDEX_FILE + commit-tree + update-ref CAS (tooling_commit_shared_index). node commit-passes-1121.cjs [--dry]
const { spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const BR = 'refs/heads/fix/coding-style-suffix-all-gemini', EXPECT = '0bc0302563cd09a6d44941c042d5c895778f4b06';
const RUN = '2026-11-21T17-53-53-b1-final';
const IDX = 'electron/test/golden/passes/INDEX.md', REC = `electron/test/golden/passes/${RUN}.md`;
const tmpIndex = path.join(os.tmpdir(), `natively-idx-${process.pid}`);
const g = (args, env, input) => { const r = spawnSync('git', args, { cwd: MAIN, encoding: 'utf8', env: { ...process.env, ...(env || {}) }, input }); if (r.status !== 0) { console.log(`git ${args.join(' ')} FAILED: ${r.stderr}`); process.exit(1); } return r.stdout.trim(); };
const head = g(['rev-parse', BR]);
if (head !== EXPECT) { console.log('REFUSED: branch head', head, '!=', EXPECT); process.exit(2); }
const MARK = '## Arms and comparison (hand-written, 2026-11-21)';
const ADD = `
${MARK}

Flight of fix G (0bc03025) against the 11-19 reflight (b2808b66, the "before"). Seven Opus 5.5 graders, one at a time, memory ABSENT, frozen prompt.

- In-app: g1 43/4/0 (weak RH10 RH11 RH18 RE18), g2 42/4/1 (adds weak RH05, RH10 wrong). 11-19: 46/1/0 both graders. Mains 29/31 (g1), follow-ups 14/16.
- Misses are answer content, not pipeline: RH10 claims the old model is served from the feature store; RH11 (23 words) and RH18 (32 words) are short; RE18 has 2 backticks in the spoken answer (delivery 0) — the only backtick in any in-app answer across both runs.
- Arms: bare 3.5-lite HIGH 28/3/0 of 31 (11-19 27/3/1); bare 3.1-lite LOW 30/1/0 (27/4/0); captured-high 40/3/0 of 43 (40/3/0). Qwen live shadow 44 of 47 (RE01 RE17 EF07 busy): raw 14/27/3 (13/31/2), after the app's filter chain 35/4/5 (42/3/1).
- Speed: TTFT p90 6.4 s (14.9 s). Hedge wins 49: 3.5-lite 41 / 3.1-lite 8, p50 2935 / p90 5952 ms (11-19, same script: 5115 / 13974). One 3.5-lite 503; 3.1-lite won at 13.6 s.
- Fix G was not exercised: 0 \`fragment exempt\` lines (the smoke had 0 too). Cue block 25/25 (11-19 24/25); fallback redirects 0 (1).
`;
let rec = fs.readFileSync(path.join(MAIN, REC), 'utf8');
if (!rec.includes(MARK)) rec = rec.replace(/\s*$/, '\n') + ADD;
const regenerated = fs.readFileSync(path.join(MAIN, IDX), 'utf8');
const row = regenerated.split('\n').find((l) => l.startsWith(`| ${RUN} |`));
if (!row) { console.log('REFUSED: no 11-21 row in the regenerated INDEX'); process.exit(2); }
const cells = row.split(' | ');
const inapp = cells.findIndex((c) => c.startsWith('29/31'));
const arms = cells.findIndex((c) => c.startsWith('gemini-3.1-flash-lite_low not graded'));
if (inapp < 0 || arms < 0) { console.log('REFUSED: in-app or arms cell not found'); process.exit(2); }
cells[inapp] = '43/47 (4 weak: RH10 RH11 RH18 RE18, 0 wrong; 2nd grader 42/4/1) — mains 29/31, follow-ups 14/16; descriptive; Qwen live shadow 14/27/3 raw, 35/4/5 after the app filters';
cells[arms] = 'gemini-3.1-flash-lite_low 30/31 · gemini-3.5-flash-lite_captured-high 40/43 · gemini-3.5-flash-lite_high 28/31';
const newRow = cells.join(' | ');
let base = g(['show', `${head}:${IDX}`]);
if (!base.endsWith('\n')) base += '\n';
if (base.includes(`| ${RUN} |`)) { console.log('REFUSED: HEAD INDEX already has the 11-21 row'); process.exit(2); }
const content = base + newRow + '\n';
if (process.argv.includes('--dry')) { console.log('row:', newRow); console.log('regenerated rows lost vs HEAD:', base.split('\n').filter((l) => l.startsWith('| 20') && !regenerated.includes(l)).length); process.exit(0); }
fs.writeFileSync(path.join(MAIN, REC), rec);
fs.writeFileSync(path.join(MAIN, IDX), content);
try {
    g(['read-tree', head], { GIT_INDEX_FILE: tmpIndex });
    g(['update-index', '--add', IDX, REC], { GIT_INDEX_FILE: tmpIndex });
    const tree = g(['write-tree'], { GIT_INDEX_FILE: tmpIndex });
    const msg = 'docs(passes): the 2026-11-21 flight record (fix G @0bc03025; in-app 43/47, TTFT p90 6.4 s) + its INDEX row\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n';
    const commit = g(['commit-tree', tree, '-p', head], {}, msg);
    g(['update-ref', BR, commit, head]);
    console.log('committed', commit);
    g(['update-index', '--add', IDX, REC]);
    console.log(g(['status', '--short', '--', 'electron/test/golden/passes']));
} finally { try { fs.unlinkSync(tmpIndex); } catch {} }
