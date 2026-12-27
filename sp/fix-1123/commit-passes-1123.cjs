// fix-1123: commit ONLY the 2026-11-23 flight pass record (+ hand-written addendum incl. the same-day spoken-commands bench) and INDEX.md
// (HEAD's INDEX + one hand-filled row) on MAIN's branch via a temp GIT_INDEX_FILE + commit-tree + update-ref CAS. node commit-passes-1123.cjs [--dry]
const { spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const BR = 'refs/heads/fix/coding-style-suffix-all-gemini', EXPECT = '199d7a3032eb70ef88b80b6d788f5d74ee2887ad';
const RUN = '2026-11-23T12-08-13-b1-final';
const IDX = 'electron/test/golden/passes/INDEX.md', REC = `electron/test/golden/passes/${RUN}.md`;
const tmpIndex = path.join(os.tmpdir(), `natively-idx-${process.pid}`);
const g = (args, env, input) => { const r = spawnSync('git', args, { cwd: MAIN, encoding: 'utf8', env: { ...process.env, ...(env || {}) }, input }); if (r.status !== 0) { console.log(`git ${args.join(' ')} FAILED`, r.stderr); process.exit(1); } return r.stdout.trim(); };
const head = g(['rev-parse', BR]);
if (head !== EXPECT) { console.log('REFUSED: branch head', head, '!=', EXPECT); process.exit(2); }
const MARK = '## Arms and comparison (hand-written, 2026-11-23)';
const ADD = `
${MARK}

Flight of the header fix (199d7a30) against the 11-22 flight (2105a1cf, the "before"). Seven Opus 5.5 graders, one at a time, memory ABSENT, frozen prompt.

- In-app: g1 40/7/0, g2 41/6/0. 11-22: 41/6/0 both. Every miss is correctness 1 (content): RH03 RH04 RH09 RH12 RH17 RH19 RH20. Delivery 0 on NO answer (11-22: 3, all header leaks).
- Header fix: 0 invented headers in every arm (hdr-count), 0 markers / flags / backticks / over-150 in the in-app answers (census). RE18 acceptable (delivery 1).
- Arms: bare 3.5-lite HIGH 29/2/0 of 31 (11-22 27/4/0); bare 3.1-lite LOW 29/2/0 (25/6/0); captured-high 40/2/0 of 42 (37/7/0). RH19 is weak in both bare arms too (model, not pipeline). Qwen live shadow 46 (RE17 busy): raw 33/12/1, after the app's filter chain 38/6/2 (11-22: 12/34/1, 39/8/0).
- Speed: TTFT p90 6.1 s (7.0 s), detect p50 0.6 s. Hedge wins 49: 3.5-lite 43 / 3.1-lite 6, p50 3370 / p90 5655 ms (11-22: 25/24, 5326 / 6508).
- Gates: all automatic gates PASS (STT 0 lost, length 0 over 150, cue 25/25, pinned 47/47).
- Smoke same day (2026-11-23T11-05-11-b1-smoke): 6 PASS, 1 FAIL - RH19 lost inside the ear-mute drill: the whisper detect returned the previous item (RE09, stale-mark drop, correct) and RH19's own turn closed not-a-question (known class, fix never built).

## Same-day bench: spoken-commands prompt rule (not landed)

Registration natively-lab sp/fix-1123/REGISTRATION-spoken-commands.md Rev 3 (sha 3af6c320e1bd), cut 1, captured 11-22 calls, both hedge legs, 212 answers through the built user-heard chain, 4 Opus 5.5 graders (instrument 8564ba96369a), memory ABSENT.
VERDICT INCONCLUSIVE (P0: control RE18 strict-acceptable 20/20 > 15 - the bench graders do not reproduce the flight graders' RE18 delivery 0). T1 FAIL: flag forms T 19/20 vs C 18/20 (the rule does not stop flags). No harm: non-RE18 acceptable T 84 vs C 79 of 86, total wrong C 0 T 1, words p50 59 -> 62. Rule stays on branch fix/b1-1123-commands (caa4b045), not landed.
Deviation: the bench calls started before the Opus code review of the bench (registration order); the review found the call path correct; ruled to stand (controller ruling C2).
`;
let rec = fs.readFileSync(path.join(MAIN, REC), 'utf8');
if (!rec.includes(MARK)) rec = rec.replace(/\s*$/, '\n') + ADD;
const regenerated = fs.readFileSync(path.join(MAIN, IDX), 'utf8');
const row = regenerated.split('\n').find((l) => l.startsWith(`| ${RUN} |`));
if (!row) { console.log('REFUSED: no 11-23 row in the regenerated INDEX'); process.exit(2); }
const cells = row.split(' | ');
const inapp = cells.findIndex((c) => c.startsWith('24/31 (7 weak'));
const arms = cells.findIndex((c) => c.startsWith('gemini-3.1-flash-lite_low not graded'));
if (inapp < 0 || arms < 0) { console.log('REFUSED: in-app or arms cell not found'); process.exit(2); }
cells[inapp] = '40/47 (7 weak, all content: RH03 RH04 RH09 RH12 RH17 RH19 RH20; 0 wrong; 0 delivery-0; 2nd grader 41/6/0) — mains 24/31, follow-ups 16/16; descriptive; Qwen live shadow 33/12/1 raw, 38/6/2 cleaned (n 46); same-day spoken-commands bench INCONCLUSIVE (not landed)';
cells[arms] = 'gemini-3.1-flash-lite_low 29/31 · gemini-3.5-flash-lite_captured-high 40/42 · gemini-3.5-flash-lite_high 29/31';
const newRow = cells.join(' | ');
let base = g(['show', `${head}:${IDX}`]);
if (!base.endsWith('\n')) base += '\n';
if (base.includes(`| ${RUN} |`)) { console.log('REFUSED: HEAD INDEX already has the 11-23 row'); process.exit(2); }
const content = base + newRow + '\n';
if (process.argv.includes('--dry')) { console.log('row ok, cells', cells.length); console.log('regenerated rows lost vs HEAD:', base.split('\n').filter((l) => l.startsWith('| 20') && !regenerated.includes(l)).length); process.exit(0); }
fs.writeFileSync(path.join(MAIN, REC), rec);
fs.writeFileSync(path.join(MAIN, IDX), content);
try {
    g(['read-tree', head], { GIT_INDEX_FILE: tmpIndex });
    g(['update-index', '--add', IDX, REC], { GIT_INDEX_FILE: tmpIndex });
    const tree = g(['write-tree'], { GIT_INDEX_FILE: tmpIndex });
    const msg = 'docs(passes): the 2026-11-23 flight record (header fix @199d7a30; in-app 40/47 + 41/47, 0 delivery-0, TTFT p90 6.1 s) + its INDEX row\n\nAlso records the same-day spoken-commands prompt-rule bench: INCONCLUSIVE, rule not landed.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n';
    const commit = g(['commit-tree', tree, '-p', head], {}, msg);
    g(['update-ref', BR, commit, head]);
    console.log('committed', commit);
    g(['update-index', '--add', IDX, REC]);
    console.log(g(['status', '--short', '--', 'electron/test/golden/passes']));
} finally { try { fs.unlinkSync(tmpIndex); } catch {} }
