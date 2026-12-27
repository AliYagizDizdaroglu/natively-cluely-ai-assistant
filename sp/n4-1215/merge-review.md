# n4-1215 merge review: integrate/n4-1215 (bb59d79f) over dc2dd09d

**Verdict: CHANGES_NEEDED.** The code merges are correct. The one change needed is in a record file: passes/INDEX.md has lost all 50 rows that were on the MAIN line. Restore them before MAIN is fast-forwarded.

Reviewer: Opus, read-only. Inputs: merge-review-package.diff, `git diff` on each merge (base to tip, and A tip to merged tip), MERGE-PLAN.md (q4-1212), D7-trial-merge.md (q4-1214), integrate.vitest.txt.

## Findings

| # | severity | where | finding |
|---|---|---|---|
| R1 | **should-fix** | electron/test/golden/passes/INDEX.md:5-12 | **50 historical rows are gone.** dc2dd09d had 50 rows (2026-09-02-before … 2026-12-04T03-22-53-b1-final); the tip has 6. The merge did not cause this. Both branches had already truncated the file: A at 5dae6cca (−50 rows, +1) and B at 1e3129aa. Both sides removed the same rows, so git applied the removal without a conflict. "Union of the rows" was then taken over two truncated sides. Cause: `writePassIndex` (interview60.pass-record.mjs:257-278) rebuilds INDEX from `interview60.runs/` in the tree it runs in. The branch flights ran in worktrees that only had their own runs. The pass-record .md files are all still in the tree (`git diff --diff-filter=D` is empty), so only the index rows are lost. Fix: put dc2dd09d's 50 rows back above the 6 new ones, oldest first. |
| R2 | **should-fix** (before the flights) | interview60.pass-record.mjs:22, :274-278; LEDGER decision "fly from wt-integrate" | **The next flights will truncate INDEX again.** wt-integrate has no `electron/test/golden/interview60.runs/` (MAIN has 162 run folders). A smoke or flight record written from wt-integrate rebuilds INDEX from that one new run, which leaves 1 row. After each record, rebuild the index from MAIN's runs folder, or merge the new row in by hand, and check the row count (expect 56 + new) before committing. |
| N1 | nit | WhatToAnswerLLM.ts:436 | The "Compose:" comment does not name the guard stage (guard ON: sentinel → cue strip → guard → fences → offers → notation → unknown markers). Comments only; the code is right. |
| N2 | nit (watch in flight) | routerWiring.ts:35, turnFeed.ts:115-119 (inPlace), interviewerTurn.ts:120/132 (C) | B×C: C now dispatches connective questions ("… at the edge or?") without the hold and leaves them unsealed. A continuation supersedes in place. The in-place path never calls `routerAnswered`, so the router keeps the decision it made on the short head. This is the parked G1-review M1. C makes the case possible more often, but C's own evidence (0 of 43 such finals were followed by more speech) says it is rare. In the flight, list any `reason=-`/`easy-answer` turn that was later superseded in place. |
| N3 | nit | interview60.report.md | "Ours" (the F5b run, 2026-12-14 09:21-09:40) is correct for a regenerated last-run snapshot. F4's numbers survive in its pass record, 2026-12-13T16-56-38-f2-guard.md. Nothing is lost. |

## Check 1: the WhatToAnswerLLM chain (both modes)
- **Base (dc2dd09d):** `unknown(notation(suggestion(fences(cue(sentinel(raw))))))`.
- **Tip, guard OFF** (:514-515): `outer(stripCueBlock(stripModelSentinel(raw), onCuesOnce))`, where outer (:480-481) = `unknown(notation(suggestion(fences(·))))`. This is identical to the base.
- **Tip, guard ON** (:485-512): `outer(guardAnswerHead(stripCueBlock(stripModelSentinel(raw), onCue)))`. The guard sits right after stripCueBlock. The drill injection (`injectAtGuardInput`) sits between them, and only under NATIVELY_DRILL_GUARD. This is A's order with `filterVerbalLines` removed from `outer`.
- Each stage runs once on every path, none is skipped, and onCuesOnce/onSuggestionsOnce keep their once-guards.
- A tip → merged tip diff in electron/llm: the only code change is the removal of `filterVerbalLines` (import and outer). Everything else in that diff is base's own deletion: tests, the diagLog test and comments.
- Nothing in the tree calls `filterVerbalLines`. Grep finds the name only in historical pass/preregistration docs, in one chains.test assertion that it is absent, and in the descriptive text of report-html.mjs:260 (already on base).

## Check 2: does anything else re-introduce the filter or depend on it?
- **Harness:** A does not touch interview60.answers.mjs, chains.mjs or run.mjs (`git diff --stat 54025643 dd299084`). They are exactly base's post-deletion versions. answers.mjs:201/274 = `notation(suggestion(fences(cue(gen))))`; chains.mjs:89 and run.mjs:207 match base. chains.test.ts:23 asserts the name is absent.
- **The guard does not depend on the line filter.** answerGuard.ts sees text before the fence filter, the same position it had on A, where it also ran before the line filter. Its hold and release depend only on its own triggers, sentence ends, 160 characters and the end of the stream. None of its tests use `Time:`/`Space:`, list markers or preamble openers (grep over the guard, chat-guard, hedgeBaseline.guardOn, qwen llama, faultDrill and typedGuard tests: 0 hits). The typed path (answerGuardChat.ts) never used the line filter.
- base's hedgeCues D/D3 fixtures were already rewritten for the 3-character fence carry. Test G pins numbered lines unchanged through the verbal chain.

## Check 3: B, C, D against A
- **B** (routerArbiter.ts:34, :219-227; routerWiring.ts:34-40; turnFeed.ts:101/124; main.ts routerAnswered): no file overlaps A's code. tsc gives root 0 and electron the 6 known errors. Long questions now reach WhatToAnswerLLM, so they meet the default-on guard and the Qwen4 leg. A guard retry happens before the first token (trips 0, nothing shown) inside withVerbalFallback, so the arbiter sees one pipeline stream. MERGE-PLAN I1/I4 still apply: no flag for G1, and the guard is unflown on top of B.
- **C** (interviewerTurn.ts:120, :132): turn logic only. Through `answerSignal`, a supersede gets a fresh signal, so `qwenTried` lets the Qwen leg run again. No interaction with A. See N2 for the interaction with B.
- **D** (interview60.metrics.mjs:179, :191-192): harness metrics only. `sttClosedAt`/`sttReconnectAt` are defined at :166/:168, before they are used. It changes how the smoke/flight gate reads "lost utterances" (F5b's report.md shows 1 lost, 0 resolved). App code is untouched.

## Check 4: record files
- **Pass records:** all 6 new records are present (q4-1210, f2-guard ×2, f3-drill ×3), and no file was deleted or renamed relative to dc2dd09d.
- **INDEX:** the 4 rows from A and 2 from B are all present and in date order. The 50 base rows are lost (R1).

## Not shown
- I ran nothing: no vitest, tsc or build. The gate numbers are the controller's (207 files, 2816/0/81). That count matches D7's 2808 plus B's tests, but I did not reconcile it test by test.
- No live check. The guard on top of B's moved turns, and C's unsealed dispatch together with the router, have never flown together. The smoke and the flights are the first exercise.
- I did not trace the arbiter's handling of a pipeline stream after it has decided `live`, so N2's impact on what the user sees is inferred, not observed.
