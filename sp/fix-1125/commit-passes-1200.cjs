// fix-1125: commit ONLY the 2026-11-25 12:00 QF flight pass record (+ hand-written addendum) and INDEX.md (HEAD's INDEX + one hand-filled row)
// on MAIN's branch via a temp GIT_INDEX_FILE + commit-tree + update-ref CAS (from commit-passes-0625.cjs). node commit-passes-1200.cjs [--dry]
const { spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const BR = 'refs/heads/fix/coding-style-suffix-all-gemini', EXPECT = '2c7cfe453c375fa7fbb4ef284c43ef5e21b4d743';
const RUN = '2026-11-25T09-24-10-b1-final';
const IDX = 'electron/test/golden/passes/INDEX.md', REC = `electron/test/golden/passes/${RUN}.md`;
const tmpIndex = path.join(os.tmpdir(), `natively-idx-${process.pid}`);
const g = (args, env, input) => { const r = spawnSync('git', args, { cwd: MAIN, encoding: 'utf8', env: { ...process.env, ...(env || {}) }, input }); if (r.status !== 0) { console.log(`git ${args.join(' ')} FAILED`, r.stderr); process.exit(1); } return r.stdout.trim(); };
const head = g(['rev-parse', BR]);
if (head !== EXPECT) { console.log('REFUSED: branch head', head, '!=', EXPECT); process.exit(2); }
const MARK = '## Arms and comparison (hand-written, 2026-11-25 QF flight)';
const ADD = `
${MARK}

FIRST FLIGHT WITH THE LOCAL QWEN FALLBACK ON (NATIVELY_QWEN_FALLBACK=1, shipped defaults: stall 10 s, first-token deadline 8333 ms, breaker 3 failures / 10 min; shadow off; no drill) at 2c7cfe45, against the 06:15 flight the same morning (f6ebf1c4, fallback absent). Five Opus 5.5 graders, one at a time, memory ABSENT, frozen prompt; graders blind to the answering model (answeredBy sidecar merged after grading).

- In-app: g1 42/4/1, g2 43/3/1 (06:15: 45/2/0 both). Misses: EF03 WRONG and RH05 weak (both Gemini 3.8 Live router answers), RH11 weak (3.5-lite, g1 only), RE14#2 weak (3.5-lite), RH19 weak (Qwen; RH19 is weak in the bare arms on most days).
- By writer (both graders): gemini-3.5-flash-lite n19 17-18 acceptable, gemini-3.1-flash-lite n3 3/0/0, gemini-3.8-live n18 16/1/1, qwen-local n7 6/1/0.
- Arms: bare 3.5-lite HIGH 30/0/0 of 30, bare 3.1-lite LOW 30/1/0 of 31, captured-high 43/1/0 of 44.
- Fallback activity: hedge won by 3.5-lite 30 (TTFT p50 3.3 s / p90 5.9 s), 3.1-lite 5 (p50 7.5 s), qwen-local 14 (p50 5.5 s / p90 13.5 s / max 16.7 s). Breaker OPEN once for 10 min (24 answers in the window, qwen-local 10 / gemini 14), then HALF-OPEN and CLOSED. 0 failed answers.
- Conditions: Gemini slow at midday (health probe 3.5-lite 3-5 s, 3.1-lite up to 13.8 s); TTFT p90 12.4 s overall; 1 lost STT utterance (not related to the fallback).
- Same-morning QF drill smoke (2026-11-25T08-36-41-b1-smoke): 15 PASS / 0 FAIL (forced both-failed and stall answers rescued by Qwen, Qwen TTFT p50 3.7 s). The first drill smoke (07-51-55) failed 4 rows: the warm-up loaded Qwen with default runner options, every leg forced an Ollama reload and its abort cancelled it; fixed in 2c7cfe45.
`;
let rec = fs.readFileSync(path.join(MAIN, REC), 'utf8');
if (!rec.includes(MARK)) rec = rec.replace(/\s*$/, '\n') + ADD;
const regenerated = fs.readFileSync(path.join(MAIN, IDX), 'utf8');
const row = regenerated.split('\n').find((l) => l.startsWith(`| ${RUN} |`));
if (!row) { console.log('REFUSED: no row in the regenerated INDEX'); process.exit(2); }
const cells = row.split(' | ');
const inapp = cells.findIndex((c) => c.startsWith('29/31 (2 weak'));
const arms = cells.findIndex((c) => c.startsWith('gemini-3.1-flash-lite_low not graded'));
if (inapp < 0 || arms < 0) { console.log('REFUSED: in-app or arms cell not found'); process.exit(2); }
cells[inapp] = '42/47 (4 weak, 1 wrong EF03 on a Live-router answer; 2nd grader 43/3/1) — QWEN FALLBACK ON: qwen-local wrote 7 answers 6/1/0, won 14 hedges, breaker opened once 10 min; descriptive';
cells[arms] = 'gemini-3.1-flash-lite_low 30/31 · gemini-3.5-flash-lite_captured-high 43/44 · gemini-3.5-flash-lite_high 30/30';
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
    const msg = 'docs(passes): the 2026-11-25 QF flight record (local Qwen fallback ON @2c7cfe45; in-app 42/47 + 43/47, qwen-local 6/7) + its INDEX row\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n';
    const commit = g(['commit-tree', tree, '-p', head], {}, msg);
    g(['update-ref', BR, commit, head]);
    console.log('committed', commit);
    g(['update-index', '--add', IDX, REC]);
    console.log(g(['status', '--short', '--', 'electron/test/golden/passes']));
} finally { try { fs.unlinkSync(tmpIndex); } catch {} }
