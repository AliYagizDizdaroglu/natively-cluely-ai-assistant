# Task 7b fix round (review findings m1, m3)

WT = eq-build, branch build/earlier-question, from 7fb3d04 to **a32db47**. Two files, +4/-1. No model call, no app, no captured prompt read.

## m1: two refusal cases in earlierQuestionArm.test.ts (inside the existing refusal `it`, lines 41-43)
- `${BLOCK}\nINTERVIEWER JUST SAID:\n${TRANSCRIPT}` -> null (pins the `endsWith('\n\n')` clause)
- `${LABEL}\n${PARENT}\n\nINTERVIEWER JUST SAID:\n${TRANSCRIPT}` -> null (pins the `startsWith(head, first)` clause)
- Both lines are the review's, verbatim.

## Mutants (earlierQuestionArm.mjs, fixture dir unset; output in task-7b-fix-mutants.txt)
| Mutant | Result |
|---|---|
| M5: drop `!user.startsWith(head, first) \|\|` | FAIL: 1 test failed (refusal test), assertion at test.ts:43 (the new label case) |
| M4: drop `if (!removed.endsWith('\n\n')) return null;` | FAIL: 1 test failed (refusal test), assertion at test.ts:42 (the new single-newline case) |

Each mutant was restored; sha256 4d0adc4c71359df68dae57b97a6782cbee453434e235714073eec94a10ccdb57 before, after each restore and at the end (identical; the file is unchanged by this commit).

## m3: refusal text (interview60.answers.mjs:324)
"carries no EARLIER QUESTION block immediately before ..." became "carries no single well-formed EARLIER QUESTION block immediately before ...". Rest of the sentence, ids-only output and exit 2 unchanged. `git grep "carries no EARLIER QUESTION"` over the whole WT found only that line (no test, no doc pinned it).

## Gates
- earlierQuestionArm.test.ts, no NATIVELY_EQ_PARITY_DIR: 3 passed (3).
- Same, with NATIVELY_EQ_PARITY_DIR=SP\followup-turn\R: 6 passed (6).
- Root tsc: 0 errors.
- Electron tsc: 6 errors, the exact six of tsc-electron-baseline.txt (GeminiLiveRouter 125,44; ipcHandlers 3436,18 / 3436,38 / 3439,31; KnowledgeOrchestrator 349,35 / 351,25).
- WT\node_modules\.vite deleted (the then-empty node_modules dir removed too); `git -C WT status --short` clean after the commit.

## Not shown
- m2, m4, m5 untouched, as instructed.
- The CLI refusal line itself was not re-run (no captured file in this round); the change is a string edit in one template literal.
