# D7 trial merge (dry run in wt-trial, branch trial/merge-1214)

**Verdict:** A, C and D merge cleanly with no regression. B (feat/router-length-guard) CONFLICTS after A, in two generated record files only (no code). tsc is unchanged and there are 0 test failures at every step.

Base 54025643. Final state of trial/merge-1214: ed2ccce3 (A, C, D merged with --no-ff; B aborted and not merged). Nothing pushed.

## Results
| step | conflicts | tsc electron | tsc root | vitest pass / fail / skip (tests) | new failures |
|---|---|---|---|---|---|
| 0 before (54025643) | - | 6 | 0 | 2538 / 0 / 80 (2618) | - |
| a feat/local-llama-answer-guard | none | 6 (same 6) | 0 | 2795 / 0 / 81 (2876) | none |
| b feat/router-length-guard | **2 files** (aborted, not merged) | not run | not run | not run | - |
| c fix/gate-connective-question | none | 6 (same 6) | 0 | 2801 / 0 / 81 (2882) | none |
| d fix/stt-gate-onset (b163aa6b) | none | 6 (same 6) | 0 | 2808 / 0 / 81 (2889) | none |

The 6 baseline electron errors (identical after every merge, compared by file and message):
- electron/audio/GeminiLiveRouter.ts(127,44) TS2339 'length' on never
- electron/ipcHandlers.ts(3491,18), (3491,38), (3494,31) TS2339 canceled / filePaths on string[]
- electron/knowledge/KnowledgeOrchestrator.ts(349,35), (351,25) TS2322 CompanyDossier to null

One suite fails to load at every step, including before: electron/test/golden/interview60.prompts.test.ts ("Failed to resolve import ../../../dist-electron/electron/llm/promptCapture.js"). wt-trial has no built dist-electron. It is counted in "failedSuites 1", not in the test counts, and is identical before and after.

## Branch geometry vs 54025643
| branch | merge-base | commits ahead |
|---|---|---|
| feat/local-llama-answer-guard | 54025643 | 22 |
| feat/router-length-guard | 54025643 | 24 |
| fix/gate-connective-question | 54025643 | 21 |
| fix/stt-gate-onset (b163aa6b) | 54025643 | 24 |

The plan said A was 19 commits and B = A + 2. Today A is 22 and B is 24 ahead of 54025643; B has 5 commits not in A (`rev-list A..B`), with merge-base(A, B) = 9c0c6da0 (A's old tip). B was branched from A before A gained its newer pass files, so the two have diverged.

## Conflict in b (feat/router-length-guard, merged after A)
Both are text conflicts in generated records, not code:
- electron/test/golden/interview60.report.md: A's side holds the 13:40-13:59 run (f3-drill: TTFT p90 9.5 s, words p90 99, 3 fallback redirects); B's side holds its 16:37-16:56 f2-guard run (TTFT p90 4.3 s, words p90 76, 0 redirects). 4 hunks (timestamps, 5 gate lines, fallback redirects).
- electron/test/golden/passes/INDEX.md: A adds rows q4-1210 and f3-drill; B adds rows 11-54-23-f2-guard and 16-56-38-f2-guard. 1 hunk (adjacent added rows).
- Also visible but not conflicting: B deletes A's two pass records (q4-1210, f3-drill) in a plain A..B diff, because B never had them. The 3-way merge keeps them (A added them since the base), so the tree merge is fine; only the two files above need a human choice.
- All code files of B (routerArbiter.ts, routerWiring.ts, turnFeed.ts, main.ts, 2 router tests, router-hour-read.mjs) auto-merged on top of A without conflict, but were not built, type-checked or tested here because the merge was aborted.

## Step 3
No test failed after any merge that passed before, so no rerun was needed.

## Not shown
- B's code was never type-checked or tested on top of A (aborted). To trial it, resolve the two files (keep both sets of rows in INDEX.md; the report is a regenerated file, so pick one side), then run gates. Per instructions I did not resolve.
- Order dependence: C and D were merged without B. Their interaction with B is untested (they touch interviewerTurn.ts and interview60.metrics.mjs/test, B touches routerArbiter/routerWiring/turnFeed, so overlap is unlikely, not proven).
- The suite is 2889 tests in this worktree, not the 2,807 / 2,799 figures in MERGE-PLAN.md; those were counted on other trees. Baseline here is 2618.
- Vitest was run with a plain-object config outside the repo (D7/vitest.trial.config.mjs), because the repo config excludes `.claude` and the worktree path contains `.claude`, which made a stock `--root` run find only 3 tests. A node_modules junction to wt-trial's junction target was created in D7 (cwd needs it for jsdom); nothing was written into wt-trial. No test timed out.
- Skipped / todo tests: 80 at baseline, 81 after A (one new skip from A's tests); not inspected by name.
- No live or app check: nothing was built, run or flown.

Artifacts: D7/before|a|c|d .tsc-electron.txt, .tsc-root.txt, .vitest.json, .vitest.txt; scripts gates.sh, vt.sh, sum.mjs.
