VERDICT: APPROVE WITH FIXES

Review of `fix/rescue-before-verdict` (8cfb1f9a fix, 1d7e6e2b tests) against 31d76f3d. Reviewer: Opus, read-only.
Evidence: `npx vitest run electron/services/interviewerTurn` in the rescue-before-verdict worktree -> 11 files passed, 212 tests passed, 66 skipped
(bundle2Replay.test.ts 49/49 and paraphraseReplay.test.ts 15/15 skipped: they need run logs). I also ran a scratch probe that bundles
the base (31d76f3d) and branch `interviewerTurn.ts` side by side (kept at `review-rescue-early.probe.ts` in this folder; run it with esbuild
`--alias:BR=<worktree>/electron/services`). All line numbers below are `electron/services/interviewerTurn.ts` on the branch unless named.

The fix does what it claims for RH19: flags off -> identical, early-return -> identical return values, no double answer after a revive.
The weak point is the evidence it acts on, which the branch inherits from R10 but now applies to twice as many orderings.

## Findings, by severity

### 1. MEDIUM-HIGH: the "evidence" is topic overlap with the PREVIOUS question, not anything about this turn. Verified (traced + ran).
- Where the text comes from: `main.ts:2276` calls `staleDrop` -> `rescue(now, d.question)` only when `ChipDeduper.answeredDuplicate` returns
  `stale-mark` (ChipDeduper.ts:241-251), i.e. the whisper chip text is similar to the LATEST ANSWERED question. So `rescueShared(t.finals, sp.text)`
  (l. 202-208, used at l. 434) measures how many topic words the current turn shares with the question just answered.
- RH19 fixture (`turn-rescue-RH19-early.json`): the stale drop at ...339265 has text "When would you choose a real time endpoint over batch
  transform?" = RE09 verbatim. It passes because RE09 (topic C14) and RH19 (C15) share real/time/batch/transform. The whisper detector never
  recognised RH19 at all. RH19 is rescued for an accidental reason: had RH19 followed a different-topic question it would still be lost.
  The actual defect (classifier calls "Real time, serverless or batch transform ... SLA," not a question; STT lost the "?") is untouched.
- Failure scenarios, run through base vs branch (revive+rescue+seal on, previous answered question = RE09's text, stale positive before the verdict):
  - Lead-in: final "So say the real time endpoint and the batch transform both exist," -> verdict no. Base: declined, rejoin, ONE classify ->
    question. Branch: `revived`, dispatch of the lead-in at +5.9 s, then `supersede` with the full question at +11.4 s. A premature answer
    (effectively re-answering RE09) then a replacement: the "mid-pause premature fire" class.
  - Same-topic acknowledgement ending in a comma: "Okay good, real time endpoint for latency and batch transform for the nightly stuff," ->
    base: declined + closed; branch: revived, dispatched (a statement answered).
- Mitigation that holds: the terminated gate (l. 203) blocks any statement STT ends with "."/"!". The exposure is pause-cut fragments ending
  in "," or no punctuation -- exactly what lead-ins look like. The backward path (base) already has this weakness when the stale positive
  arrives after the verdict; this branch adds the before-verdict ordering, so exposure roughly doubles.
- Suggested fix (pick one, test-first): require the stale positive to arrive after this turn's LAST final (so it is plausibly triggered by
  this turn's words), and/or require the turn's own text to carry a question shape (interrogative word or "X or Y" alternation) before
  reviving; longer term, a re-classify with the comma-stripped text + "?" is the root-cause fix.

### 2. MEDIUM: a stored stale positive survives a decline it already failed, and revives the turn after a rejoin. Verified (ran).
- l. 441: the early path declines without clearing `t.stalePositive`; l. 382 (`final()` rejoin) clears `declined`; l. 486 lets a rejoined
  turn keep/store a positive.
- Scenario: final "We use a real time endpoint and batch transform today." (terminated) -> stale positive -> verdict no -> declined (gate
  failed, correct). Interviewer continues "and the team is happy with it," -> rejoin -> re-classify no at +7 s -> branch: `revived` using the
  positive the first verdict already rejected; dispatch of a statement at +8.9 s. Base: declined, closed not-a-question.
- Fix: set `t.stalePositive = null` when the early path declines (l. 441), so a positive is consumed by one applied verdict. The "verdict
  dropped because the turn grew" test (keeps the positive across a DROPPED verdict) stays valid: that verdict never reached l. 429.

### 3. LOW: the comments overstate the state the early path covers. Verified (traced).
- l. 186 and l. 484-485 say "no verdict yet". The condition `!declined && !detected && finals > 0` also matches a REJOINED turn whose
  `verdictAt` is set (l. 382 clears `declined` only). Return values are still identical to base there (Rm2 blocks, see item 6), but the
  stored state is new and is what produces finding 2.

### 4. LOW: the fix only works with revive ON. Verified (ran).
- l. 430: the early path sits inside `if (revive && ...)`. revive=0, rescue=1 on the RH19-early shape: base and branch both close
  not-a-question (RH19 lost). Both flags default on (`switchOn`, turnFeed.ts:47 and interviewerTurn.ts:52), so production is covered, but
  the `NATIVELY_TURN_REVIVE=0` rollback silently reintroduces the loss; RS3 fixture tests revive on only. Document it, or test it as a known gap.

### 5. LOW: storing a positive is invisible in the log. Verified (traced).
- `staleDrop` (turnFeed.ts:83-89) logs only a revive; `rescue()` returning at l. 486 logs nothing. A flight reader sees the `reason=stale-mark`
  drop line and later `revived source=whisper-stale-early`, but cannot tell a stored-and-unused positive from an ignored one, nor which
  positive a revive used (no `at`/age in main.ts:1097's line). Add `age=` (verdict at - positive at) to that line.

### 6. INFO: the early-return in `rescue()` is behaviour-preserving for return values. Verified (ran base vs branch, identical).
| State at `rescue()` | Base | Branch |
|---|---|---|
| no turn, no lastDeclined | undefined | undefined |
| no turn, lastDeclined fresh | revives lastDeclined | same (early return needs `turn`) |
| open, no finals, lastDeclined fresh | revives lastDeclined (S3, shared=5) | same |
| open, finals, undetected, not declined, lastDeclined fresh | undefined (Rm2 l. 497) | undefined + stores positive |
| same, rejoined (verdictAt set) | undefined (Rm2) | undefined + stores positive (finding 2) |
| parked (declined) | revives it (S4) | same (`!turn.declined` excludes it) |
| detected / dispatched | undefined (Rm2) | undefined (`!detected` excludes it, base path unchanged) |
`reopenIfStale` runs before the early return in both. The only behavioural change is the new stored field, consumed at l. 432.

### 7. INFO: no double answer from the early revive. Verified (ran).
- After an early revive + dispatch: a second stale positive -> `rescue()` returns undefined (turn detected, Rm2 blocks); a Live claim and a
  fresh whisper positive with RH19's text only mark the detected turn; exactly 1 dispatch, then `continuation-expired`. The dispatch text
  ends in "," so it is not sealed (`completeQuestion` false); a later final would supersede, not double -- as for any unsealed turn.
- `stalePositive` lives on the turn object; a new turn gets `null` (l. 295), so no leak to N+1 (also tested).
- Not cleared when finals grow: intended and tested (the "grown" pair); see finding 2 for the decline case.

### 8. INFO: `detectedAt = at` (verdict time). Verified (traced).
- Read only by `failSafeAt` (l. 342): max(detectedAt, lastFinal, lastSpeech) + 8 s. The verdict follows the turn going quiet, so the
  unfinished-hold branch (gate + 2.5 s from the last stop) dispatches first (RH19-shaped probe: dispatch 3.7 s after the stop). The backward
  path also uses the rescue moment. main.ts's dispatch uses `turnDetectionOr(d)`, which builds from the decision when no mark was recorded.
  No downstream effect found.

### 9. INFO: tests. Partly verified.
- Present and passing: flags off (fixture rescue off; unit RS1 rescue off), > 20 s (20 001), terminated final, < 2 shared, positive then more
  finals (dropped verdict, within and past 20 s), positive on turn N not reaching N+1, parked turn still uses the backward path.
- Missing: finding 2 (decline then rejoin); revive off + rescue on on the early shape; the 20 000 ms boundary itself (`<=`); a turn closed by
  `candidateSpoke` with a stored positive; a lead-in followed by its question (finding 1). I did not re-run the author's mutations (read-only
  worktree); by reading, removing the store, the window check, or `!turn.declined` each breaks a named test; removing `!turn.detected` is
  equivalent (Rm2 returns the same).
- The RS1 fixture test (rescue.fixture.test.ts:25-31) changed its expected outcome sequence from `['declined','revived']` to `['revived']`
  for revive on: the older RH19 fixture now revives through the early path, so the backward path's own fixture coverage with revive on is gone.

### 10. Scan claim (72 logs: 5 early shapes, 4 RH19 revived, 1 statement declined). Plausible concerns, NOT verified (no scan script or output
found under natively-lab/sp; bundle2Replay.test.ts is skipped without logs).
- 4 of 5 are the same roster item (RH19) replayed from the same synthetic audio: effectively 2 distinct shapes, n=1 negative.
- The shape needs Live to miss the question (muted, fault drill, or a missed claim); in most runs Live detects first and the turn is already
  `detected`, so the scan under-samples exactly the condition the fix targets.
- Synthetic TTS rosters rarely have same-topic, comma-ended lead-ins or acknowledgements; a human interviewer does (finding 1). The one
  declined statement says nothing about lead-ins on the same topic as the previous answer.

## Not covered
No app run, no live smoke (the fix has not been exercised in the running app with Live muted); no re-run of the 72-log scan or of the
author's mutations; probe scenarios in findings 1 and 2 are constructed text, not recorded speech, so how often they occur in real
interviews is unmeasured.
