// fix-1125: commit ONLY the 2026-11-25 06:15 flight pass record (+ hand-written addendum) and INDEX.md (HEAD's INDEX + one hand-filled row)
// on MAIN's branch via a temp GIT_INDEX_FILE + commit-tree + update-ref CAS (from commit-passes-1123.cjs). node commit-passes-0625.cjs [--dry]
const { spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const BR = 'refs/heads/fix/coding-style-suffix-all-gemini', EXPECT = '6a061ddd3dc41c6e8a177d2e5c2dca3ab81c9163';
const RUN = '2026-11-25T03-37-44-b1-final';
const IDX = 'electron/test/golden/passes/INDEX.md', REC = `electron/test/golden/passes/${RUN}.md`;
const tmpIndex = path.join(os.tmpdir(), `natively-idx-${process.pid}`);
const g = (args, env, input) => { const r = spawnSync('git', args, { cwd: MAIN, encoding: 'utf8', env: { ...process.env, ...(env || {}) }, input }); if (r.status !== 0) { console.log(`git ${args.join(' ')} FAILED`, r.stderr); process.exit(1); } return r.stdout.trim(); };
const head = g(['rev-parse', BR]);
if (head !== EXPECT) { console.log('REFUSED: branch head', head, '!=', EXPECT); process.exit(2); }
const MARK = '## Arms and comparison (hand-written, 2026-11-25)';
const ADD = `
${MARK}

Flight at f6ebf1c4 (rescue fix f5179279 + harness gate: 3.5-lite required, 3.1-lite warns), Qwen live shadow ON, no Qwen fallback, against the 11-23 flight (199d7a30). Nine Opus 5.5 graders, one at a time, memory ABSENT, frozen prompt.

- In-app: g1 45/2/0, g2 45/2/0 (11-23: 40/7/0, 41/6/0). Mains 29/31 (24-25/31), follow-ups 16/16. Misses RH04, RH09 (g2: RE12).
- Arms: bare 3.5-lite HIGH 30/1/0 of 31; bare 3.1-lite LOW 28/3/0 of 31; captured-high 37/5/0 of 42.
- Qwen live shadow (qwen3.8-27b ud-q3_k_xl, Ollama, same prompts, 47/47 paired): raw 14/32/1, after the app's filter chain 43/3/1 (only wrong RH16; 11-23: 38/6/2). Shadow TTFT p50 3052 / p90 3460 ms (one cold 20.8 s).
- Inkling 2 Mini (UD-Q3_K_XL) OFFLINE replay of the 42 captured prompts after the flight (raw Ollama prompt: the chat template path returns 0 tokens): raw 19/21/2, cleaned 35/4/3 of 42; TTFT p50 10.6 s / p90 12.2 s, total p50 42.7 s. Not a live candidate.
- Pipeline: 47/47 dispatched, 0 doubles/superseded/hard failures, 0 redirects, TTFT p90 4.1 s, hedge won by 3.5-lite 49/49. Rescue: 7 stale positives stored, 2 revived by the existing path (turns 26, 36); the new early path did not fire.
- Smoke same night (2026-11-25T01-46-53-b1-smoke): 5 PASS, 2 FAIL (S-CUE, D1) from one provider-side pattern: 7 Live turns hit the 10 s Live cap (incomplete-after-show; 0 in all 14 earlier runs), the D1 drop landed inside one. App code unchanged since the passing 11-24 smoke. The flight 1 h later had 0 such caps.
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
cells[inapp] = '45/47 (2 weak: RH04 RH09; 0 wrong; 2nd grader 45/2/0) — mains 29/31, follow-ups 16/16; descriptive; Qwen live shadow 14/32/1 raw, 43/3/1 cleaned (n 47); Inkling offline 35/4/3 cleaned (n 42, TTFT p50 10.6 s)';
cells[arms] = 'gemini-3.1-flash-lite_low 28/31 · gemini-3.5-flash-lite_captured-high 37/42 · gemini-3.5-flash-lite_high 30/31';
const newRow = cells.join(' | ');
let base = g(['show', `${head}:${IDX}`]);
if (!base.endsWith('\n')) base += '\n';
if (base.includes(`| ${RUN} |`)) { console.log('REFUSED: HEAD INDEX already has the row'); process.exit(2); }
const content = base + newRow + '\n';
if (process.argv.includes('--dry')) { console.log('row ok, cells', cells.length); console.log('regenerated rows lost vs HEAD:', base.split('\n').filter((l) => l.startsWith('| 20') && !regenerated.includes(l)).length); process.exit(0); }
fs.writeFileSync(path.join(MAIN, REC), rec);
fs.writeFileSync(path.join(MAIN, IDX), content);
try {
    g(['read-tree', head], { GIT_INDEX_FILE: tmpIndex });
    g(['update-index', '--add', IDX, REC], { GIT_INDEX_FILE: tmpIndex });
    const tree = g(['write-tree'], { GIT_INDEX_FILE: tmpIndex });
    const msg = 'docs(passes): the 2026-11-25 flight record (rescue fix + harness gate @f6ebf1c4; in-app 45/47 twice, Qwen shadow cleaned 43/47, Inkling offline 35/42) + its INDEX row\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n';
    const commit = g(['commit-tree', tree, '-p', head], {}, msg);
    g(['update-ref', BR, commit, head]);
    console.log('committed', commit);
    g(['update-index', '--add', IDX, REC]);
    console.log(g(['status', '--short', '--', 'electron/test/golden/passes']));
} finally { try { fs.unlinkSync(tmpIndex); } catch {} }
