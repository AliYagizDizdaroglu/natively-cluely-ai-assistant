# Brief E: judge export pairs a queued late answer to the NEXT item

Read this first: it is your requirements, with exact values to use verbatim.

## Where you work
- Your own git worktree. First: `git checkout -b fix/b1-1120 b164843ae711591697a67d5d7bdc6c8df4db3381` (MAIN's branch head `fix/coding-style-suffix-all-gemini`). Commit only on `fix/b1-1120`. Never touch MAIN's checkout (`C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant`) except to READ run data under `electron/test/golden/interview60.runs/` (untracked there, absent in your worktree). Never write into that runs folder (do not run `interview60.judge.mjs --export` on a real run: it overwrites files).
- File: `electron/test/golden/interview60.judge.mjs`, function `pairAnswers` (line ~91). Tests: `electron/test/golden/interview60.judge.test.ts`.
- Scratch scripts go in `C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/fix-1120/` (not the repo).

## The defect (root cause, confirmed on run 2026-11-19T13-08-08-b1-final)
`pairAnswers` pairs each `dispatch: answer` with the first `[Answer] full:` line in `[dispatch.at, next dispatch.at)` (max 60 s). Since the answer queue landed (`NATIVELY_ANSWER_QUEUE`, default on, `electron/services/answerQueue.ts`), a turn dispatched while another turn's answer is still in flight WAITS:
```
13:07:24.179Z [LOG] [Main] turn: sealed turn=48
13:07:24.180Z [LOG] [Main] dispatch: answer source=whisper ...           <- RE19 dispatched
13:07:24.181Z [LOG] [Main] answer queue: wait turn=48 behind=47
13:07:25.861Z [LOG] [Answer] full: "..."                                <- turn 47's (RH20) answer, late (double 503 + fallback)
13:07:25.863Z [LOG] [IntelligenceEngine] answer end turn=47 kind=completed
13:07:25.864Z [LOG] [Main] answer queue: start turn=48 waitedMs=1684
13:07:25.868Z [LOG] [Answer] full: "..."                                <- turn 48's (RE19) answer
```
RH20 (dispatched 13:06:59.925Z) got `answer: null` (its window closed at RE19's dispatch); RE19 got RH20's text.

## The fix (required behaviour)
The queue serializes answers, so a turn's answer can only appear after that turn STARTS. In pairAnswers, for the purpose of choosing the full line only (item claiming by words/time/window stays on the dispatch time, unchanged):
1. A dispatch's effective start = the time of `[Main] answer queue: start turn=N waitedMs=...` when the dispatch was followed by `[Main] answer queue: wait turn=N behind=...` (link: the first `answer queue: wait` line after the dispatch line and before the next `dispatch:` line of any action; take N from it; then the first `answer queue: start turn=N` after it). Otherwise effective start = dispatch time.
2. If the wait never got a `start turn=N` (e.g. `dropped turn=N`, `merged turn=N`), that dispatch takes no full line (answer null) and does NOT bound its predecessor's window.
3. Window for each dispatch = `[effectiveStart, min(next bounding dispatch's effectiveStart, dispatch.at + 60_000))`. "Next bounding dispatch" = the next answer dispatch that does bound (rule 2).
4. Logs with no `answer queue:` lines (every run before bundle-2) must pair exactly as today.
5. Extend/supersede handling: unchanged.
Known, NOT in scope (report counts only): `answer queue: release reason=stall|no-first-token turn=N` lets the next turn start while N may still log a full later. Count these lines across all runs in the report.

## Tests (write first, watch them fail, then implement)
In interview60.judge.test.ts, a synthetic log reproducing the shape above (two items, second dispatch waits behind the first, first's full arrives after the second's dispatch, then `start`, then the second's full): expect item 1 gets full #1, item 2 gets full #2. Plus: a `wait` followed by `dropped` (no start) -> that dispatch's answer null and the previous dispatch still gets its late full; plus the no-queue-lines log is unchanged (existing tests cover this; keep them green).

## Calibration on real data (required, report the outputs)
Write a scratch script in fix-1120/ that imports `pairAnswers` from YOUR worktree's judge.mjs AND from MAIN's (old) judge.mjs, runs both over every run folder in MAIN's `electron/test/golden/interview60.runs/*` that has `natively_debug.log` + `interview60.timeline.json`, and prints per run: number of pairs, and every id whose answer changed old->new as `id: sha8(old)|null -> sha8(new)|null` plus whether a queue wait was involved. NEVER print answer texts, questions or anchors (the data is private; hashes and ids only).
Expected on 2026-11-19T13-08-08-b1-final: exactly RH20 and RE19 change; new RH20 answer = the full line at 13:07:25.861Z and new RE19 = the full line at 13:07:25.868Z; these must equal (by sha) the answers for RH20 and RE19 in that run's `interview60.judge.pairs.inapp-corrected.json`. Any other changed id in any run must be explained in the report (which wait line caused it); an unexplained change = stop and report.

## Gates
- `npx vitest run electron/test/golden/interview60.judge.test.ts` green; then the full suite `npx vitest run` (baseline at b164843a: 1647 passed, 0 failed; report your count). Typecheck not needed for .mjs, but run `npx tsc --noEmit` if you touch .ts beyond the test (baseline root 0 errors).
- Commit on fix/b1-1120 with a message ending `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. No push. No other files.

## Report
Write the full report to `C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/fix-1120/REPORT-E.md` (red->green evidence, calibration table, release-line counts, commit sha). Return only: status, commit sha, one-line test summary, concerns. Do not dispatch subagents.
