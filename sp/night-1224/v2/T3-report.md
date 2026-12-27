# T3 report: markSpotted (commit 6d6288a9)
**Changed:** `electron/services/interviewerTurn.ts` (`SpottedMark`, `markSpotted` at :633, interface entry); new `interviewerTurn.spotted.test.ts` (21 tests).
**Failing run first:** 21/21 `TypeError: turn.markSpotted is not a function` (one shared reason: the method did not exist).
**Mutants:** 9, all killed (candidate, notAQuestion, parked-stale, parked-stale while speaking, dispatched, already, declined clear, detectedAt, id check).
**Run:** all interviewerTurn* and turnFeed*: 363 passed, 66 skipped (before T2/T7 changes to turnFeed). tsc electron 6, root 0.
**Not exercised:** live app; main.ts wiring (T6); revive off "no" followed by the call before the closing tick is covered only as `gone`.
**Brief vs code:** revive off does not close at the verdict itself; it sets `notAQuestion` and the next tick closes. The call returns `gone` either way.
**Commit trailer:** Sonnet 5.6 (the model that wrote it), not the Opus line in COMMON.md.
