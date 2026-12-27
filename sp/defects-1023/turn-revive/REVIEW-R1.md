# Turn revive: re-review of fix round 1 (a162fb17..8e82d225, fix/turn-revive)

Reviewer: fresh Opus, read-only on wt-d3. I read REVIEW.md, REPORT.md (ROUND 1), round1.diff and the code at 8e82d225.

What I ran:
- The 6 interviewerTurn test files from wt-d3 with MAIN's vitest: 114 passed, 1 skipped (RP3, no runs dir).
- reviveReplay with NATIVELY_RUNS_DIR set to MAIN's runs: 16/16 pass. RH19 and RE14 are the only revived items in all 9 runs.
- Mutations, in a scratchpad copy only (`r1copy`, with a node_modules junction to MAIN; the worktree was not touched). Scripts: `mut.cjs`, `mut2.cjs`.

## Verdict: APPROVED

Every finding is fixed as specified, or the deviation is sound. Each new test fails for the right reason when its fix is removed. With the flag off the behaviour is unchanged, and no new double-dispatch path exists.

## Findings

1. **F1: fixed. Not carrying `lastSpeechAt` is correct.**
   - With the flag off, the fresh turn is opened by `speech(true)`, which leaves `lastSpeechAt = -Infinity`. A later `liveClaim` does not set it, because `vadSeen` is true.
   - With the flag on, the step-aside now produces exactly that state: `speaking=true`, `vadSeen=true`, `lastSpeechAt=-Infinity`. A carried claim does not set `lastSpeechAt` either (the `!t.vadSeen` guard). The fail-safe therefore runs from `detectedAt` in both arms.
   - Carrying the parked turn's `lastSpeechAt` (the statement's stop) would have no off-arm equivalent. The mutant that does it (M1c) passes every test, so it is harmless while `speaking` holds. Still, it is not the off arm's state, and leaving it out is the closer match.
   - Mutation results: no carry (M1) and carrying `vadSeen` only (M1b) both turn RV10 red, at the `speaking: true` assertion. RV10b pins the flag-off baseline, which holds `speaking` at 7100.
   - Residual state, not a defect: the voice came on and went off between the decline and the step-aside (`wasSpeaking` false), so the fresh turn has `vadSeen=false`.
     - A Live step-aside gates from the claim time.
     - A whisper step-aside gates from its first final.
     - The off arm gates from the earlier VAD stop.
     - So the flag-on arm is later here, never earlier.
   - Inverse divergence: `speech(true)` arrives while a classify is in flight, and the verdict is "no".
     - The off arm closes that turn while the voice is on. Its fresh turn starts with `speaking=false`.
     - The on arm carries `speaking=true` and holds.
     - The on arm is the more conservative one. It is untested and not a regression.

2. **F2: fixed as specified.**
   - `detected()` returns `{outcome:'stepped-aside', turn}`, and main prints `[Main] turn: close reason=not-a-question` before `syncTurnIdentity`.
   - Mutation results:
     - removing the outcome (M2) turns RV11 and RV12 red;
     - removing main's line (M5) turns the source pin red.
   - Only the step-aside can reach this print. The classify path at main.ts:1044 prints only `declined`, and a "question" verdict cannot land on a declined turn: there is one classify per turn, and a rejoin clears `declined` before any re-classify.
   - The silent stale close inside `reopenIfStale` is documented in the `DetectedOutcome` comment, which the review allowed.
     - Caveat: the off arm logged a close for that statement at its verdict.
     - So log counts can differ in that one race: a positive or final arrives after the expiry but before the timer's tick (RV17).
     - The tick timer normally closes the turn first, with its own line.

3. **F3: fixed.**
   - RV12 pins three cases: 2 shared words of 6 steps aside; exactly 0.5 with 2 shared revives; a long superset claim steps aside.
   - Mutation results:
     - `REVIVE_FIT=0` (M3) and `0.51` (M3b) each turn RV12 red;
     - `FIT=0` with `MIN_SHARED=0` (M3c) turns 6 tests red.

4. **F4: fixed.**
   - RP3 now asserts `statementGains == []` and prints the revived ids per run.
   - Under an always-revive mutant, RP3 goes red on all 3 st25 runs:

     | st25 run | ST items that gain a dispatch |
     |---|---|
     | 06-19 | ST01, ST09, ST10, ST12, ST13, ST14 |
     | 17-38 | ST01, ST09, ST10, ST12, ST13 |
     | 21-26 | ST12 |

   - The statement assertion fires first. The b1 runs are unchanged.
   - Closes are still not compared between the two arms. That is now covered for the step-aside by the F2 line, but only by a source pin.

5. **F8: fixed.**
   - `claim.trim()` is used in the carried-claim match.
   - Removing the trim (M4) turns RV18 red: the fresh turn ends up with `live: 0`.

6. **F7: covered.**
   - RV13 to RV17 cover the five listed states, and all pass.
   - I did not mutate them one by one. They pin existing behaviour, not new code.

7. **Flag off: identical.**
   - Every changed line is either inside `if (t.declined)` (the declined state is set only when `revive` is on) or in main's print, which is gated on an outcome that only that branch returns.
   - Tests:
     - the 51 core tests pass;
     - RV0 and RV10b pass with the flag off;
     - in RP3 the off arm matches the earlier review's counts in every run.

8. **No new double-dispatch path.**
   - The round changes only the fresh turn's VAD fields, the carried-claim comparison, and a return value plus its log line.
   - Dispatch still requires `!declined` and sets `dispatched` once per turn.
   - RP3 shows new doubles = 0 and revive-twice = 0 in all 9 runs.

## Still open (unchanged from round 0, not blocking)
- RP2 is unbuilt.
- No live run has been made.
- The VAD stand-in decides RH19's timing.
- C3 is unmeasured.
- The first smoke must grep for `turn revive: on`, `turn: declined`, `turn: revived` and the new step-aside `close reason=not-a-question` line.

## Not shown
- I did not run the full suite or tsc for this round. REPORT says 1894 passed, tsc 6=6/0; I did not reproduce that.
- The two divergences in item 1 (a voice that went on and off before the step-aside, and a voice that came on during the classify) are argued from the code, not tested.
