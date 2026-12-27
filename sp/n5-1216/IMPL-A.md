# IMPL-A: item 1 (goAway drain) + item 3 (stuck-Live watchdog)

Worktree `.claude/wt-n5`, branch `night/n5-1216`. Status: DONE_WITH_CONCERNS (concerns at the end).

## Commits
- e7af5191 item 1: drain on goAway (+ main.ts `src=drain` log tag)
- 636eda16 item 3: watchdog (+ main.ts dispatch hook, wiring test)
- 0fd12ad3 types: the `src` field in main's inline listener type, `.mock` casts in two new tests (electron tsc back to its 6)

## Calibration (before the build): `calib/WATCHDOG-CALIB.md`
- The spec's trigger FAILED the healthy-hours bar: it fires in 15 of 17 healthy runs (15 `b1-final` + n4 drill). Known positive (11-30 final) fired.
- Cause: the dispatch line always reads `live=0` because Live reports 1.4-2.6 s after the dispatch (n=2400, p50 1744 ms, p90 2631 ms). One genuine miss plus the next dispatch counted 2 before the next question's report arrived.
- Adjusted within intent: a note counts only after `WATCHDOG_GRACE_MS = 6000` with no Live report. Result at 6 s: 0 fires in 16 healthy runs, 2 fires in the 11-30 stuck tail (first 48 s after the 2nd goAway). 3 s still fires in 2 healthy hours; 4 s, 6 s and 8 s are clean. Chose 6 s.
- 32 of 68 logs fire at 6 s, all smoke/early runs where Live itself missed questions (real consecutive misses, e.g. 12-04 smoke 02:24:14 and 02:24:37). Not "healthy hours"; the 120 s limit bounds them to one fresh reconnect per 2 min.
- Real goAway timeLeft in 14 of 14 logged goAways is 50 s, so the 30 s cap (Q1) binds every time.

## Tests added (GeminiLiveRouter.test.ts +~330 lines, main.answerQueueWiring.test.ts +1)
Item 1 (20 in `goAway drain` + 1 `parseTimeLeftMs`): old-session report emitted once and acked on the old session; src=drain tag; same question from both sessions once, acked on each; ends at timeLeft with exactly one end line and no throw under a synchronous-close harness (B1); cap 60 s -> 30 s, 12 s -> 12 s; no timeLeft -> 15 s; goAway log line; server close before and after the new session opens (`stale=drain`, no reconnect); tee + replay + stops after the drain; tee stops after first report (S2); tee stops at 10 s; drain captions and drain goAway ignored; stop() ends the drain; superseded; throwing tee ends drain and still buffers; S3: reconnect failing during drain, quota close of new session during drain, goAway before session assigned (no drain), same with an existing drain (superseded).
Item 3 (12 in `stuck-Live watchdog`) + 1 wiring: 2 misses fire fresh once (no handle, grace boundary 5999/6000); a report inside the grace window cancels; report between misses resets; fragment report resets; rate limit (suppressed, then fires at +120 s); not counted idle/connecting/goAway gap/gap opening inside grace; drain reports do not reset; watchdog fire during a drain (S3); turnComplete and resumable logged on change, never the handle; goAway line carries resumable and sinceTurnComplete; stop() resets; stop() then start() from zero; main dispatch case calls it only for `live.length === 0`, not in supersede.
Existing tests updated (premise changed): "handles goAway by ..." (0 closes at goAway, 1 at timeLeft); "replays audio spoken during a goAway reconnect gap" (the draining session is tee'd, shared fake session counts it); S4 (our own close at the drain's end logs `stale=yes`; `stale=drain` is a server close during the drain, B1).

## Deliberate-break results (new deciding tests only; every break was caught)
Item 1 (13 breaks): null-after-close order (B1) -> 2 fail; no cap -> 1; no drain routing -> 7; tee not stopped by report -> 1; no tee -> 5; tee not time-limited -> 1; no drain close branch -> 1; ack on current session -> 2; no src tag -> 1; stop does not end drain -> 1; no supersede -> 2; tee throw not caught -> 1; close at goAway -> 19.
Item 3 (12 breaks + 1 after adding a test): grace 0 -> 2; report does not reset -> 2; report does not clear pending -> 1; drain report resets -> 1; no rate limit -> 1; handle kept -> 1; counts while reconnecting -> 1; resumable logged every time -> 1; no turnComplete log -> 1; threshold 3 -> 4; fire does not close -> 3; main hook removed -> wiring test fails.
One break was NOT caught at first: stop() not clearing the count/pending (confirm already refuses while stopping). Added `stop() then start() counts from zero`, re-ran the break, it fails. Source restored after every break.

## Suite and tsc
- Full suite once: 2927 passed, 81 skipped, 1 failed file = `interview60.prompts.test.ts` (dist-electron import, the pre-existing failure). Baseline 2779.
- After the type fix I re-ran only the affected files (348 passed), not the full suite again.
- `npx tsc --noEmit`: 0 errors. `npx tsc --noEmit -p electron/tsconfig.json`: 6 (the known ones; 10 before the fix commit, 4 were mine).

## Deviations from the spec, with reasons
1. Watchdog grace window (above): the spec condition fails its own calibration bar. API changed: `noteDetectorOnlyQuestion()` takes no `now`; confirmation is a 6 s timer; tests use fake timers.
2. Drain timer is `min(timeLeft, 30 s)` with NO +1 s slack (A1 S1 literal: 12 s gives 12 s). Reason `cap` when the cap binds, else `timeLeft`.
3. S2 option (a) chosen: tee stops at the first drain report or 10 s; plus the `src=drain` tag on the event and on the `[Main] Live question` line.
4. N3: item 1 built together with the item 3 log fields, so the goAway line carries `resumable` and `sinceTurnComplete` from the start (in the item 3 commit they get their values; the item 1 commit's line has only timeLeft and drain).
5. L3-1 logs `counted=no reason=` at note time when unwatchable and again at confirm time if the state changed in the grace window; `counted=yes` lines carry `sinceLiveReport`.
6. Parked: S5 (debounce-path join re-creates the parent prefix) and S4 are item 2, not mine. S6 done (calibration script treats fragments and kept follow-ups as reports; exact duplicates are invisible, so counts are an upper bound).

## Concerns / not shown
- Real behaviour is unproven: whether a draining Gemini socket still accepts audio and reports until timeLeft (R1-1), doubles from the tee window (R1-2, flight measurement), and whether a fresh reconnect un-sticks Live (R3-1). Item 1 changed no live seam; nothing was run against the real SDK.
- `lastLiveReportAt` feeds only the log lines. Live reports that are exact duplicates still reset the count (they are tool calls), correct for the router, invisible in the calibration.
- In suggest/off mode the watchdog never fires (Q3, accepted).
- Not exercised: the L3-4 `turnComplete` line frequency in a real hour (one per model turn).
