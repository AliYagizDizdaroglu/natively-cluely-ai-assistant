# REVIEW-CODE: night/n5-1216 (9fe9709f..686cead5), with the Amendment A1 re-check (round 2)

Reviewer: fresh Opus, read-only, 2026-12-16. Tree `.claude/wt-n5` @ 686cead5. Line refs are from that tree.

**Verdict: APPROVE WITH FIXES.** There are no blockers. Two should-fixes (SF1, SF2) are each about 1-3 lines. Fix them before the flight, or record them as residuals.

## A1 re-check: each item implemented AND tested
| Item | Code | Test | Status |
|---|---|---|---|
| B1 null-first endDrain, no close on `closed`, one end line | GeminiLiveRouter.ts `endDrain` | "the drain ends at timeLeft: one close, one end line" (sync-close harness), S4 rewrite `stale=yes` | OK |
| B2 cut counts only at >= QWEN_START_MS | LLMHelper.ts abortLeg `cutAt`, markTimer condition | early 3801 no count, 6000 counts once, 5999 no, 3 early wins keep breaker closed | OK |
| S1 min(timeLeft, 30 s), reason `cap` | goAway handler | 60 s -> 30 s, 12 s -> 12 s | OK |
| S2 tee stops at first report or 10 s; same Q from both sessions once; `src=drain` | `teeToDrain`, handleToolCalls :639-641, main.ts listener | tee-stop tests, both-sessions test, src tag test | OK (see SF1) |
| S3 four state tests | - | watchdog during drain, reconnect fails, quota close, goAway before assignment (+ supersede) | OK |
| S4 filler strip, dead entries, coding calibration | questionShape.ts | filler cases in both tables; GROQDOWN-CALIB coding section | OK (see SF2) |

Targeted run: `GeminiLiveRouter`, `QuestionDetector`, `questionShape`, `qwenFallback.hedge`, `qwenFallback`, `main.answerQueueWiring`: 6 files, 265 passed, 0 failed.

## Should-fix

### SF1. A filtered drain report stops the tee, so the drain can lose the very question it exists to rescue
- **Where:** GeminiLiveRouter.ts:639-641. `teeStopped = true` is set before the fragment and follow-up filters (:662-673) and before `isDuplicate` (:674).
- **Problem:** Live sometimes sends a partial report first ("ignored fragment": 46 of about 3,600 Live reports in interview60.runs, about 1.3%).
  - If the old session does that mid-question, it never hears the rest of the question.
  - The new session hears only the audio after the goAway. That is the silent-miss shape item 1 is meant to fix. The detector is then the only path left.
- **Proof:** a scratch script on a fresh bundle of the tree (scratchpad `tee-frag.cjs`): goAway, then a drain report the router ignores as a fragment, then a write. Result: `emitted=0`, and tee sends stay at 1 (the tee stopped).
- **Smallest fix:** move `this.drain.teeStopped = true` to just before `this.emit('question', event)` (:682). Optionally also set it on the `isDuplicate` hit: a full duplicate is proof enough.
- **Test:** a drain fragment report, then a write → `s0.sent` goes up by 1.

### SF2. Coding-opener intent is lost when the opener is not at the start of the joined text
- **Where:** QuestionDetector.ts:409. `looksLikeCodingRequest(text)` runs on the joined text: prev + cur on the debounce path (:405), or the whole turn on the classify path.
- **Measured** (same 75 logs, my replay with the 6 s debounce join):
  - Of the 115 coding-opener finals, only 35 still open the joined text. The other 80 follow a context final within 6 s.
  - Those 80 stay verbal if they end in "?", or get no chip at all. That matches today, so there is no regression.
  - But "the degraded path never sends a coding question as verbal" holds for about 30% of the roster's coding prompts.
- **Smallest fix:** test the opener at any sentence start: `text.split(/(?<=[.?!])\s+/).some(looksLikeCodingRequest)` on the pre-normalization join. `normalizeQuestionText` strips periods, so split before you normalize.
  - In my replay this recovers 95 of 115.
  - It adds 63 admissions. 46 of them sit inside roster questions. The other 17 are most likely the known PostgreSQL STT variant; I did not check each one.
- **Otherwise:** record it as residual R2-5b.

## Nits
- **N1.** A question the drain claims still counts as a watchdog miss.
  - **Where:** handleToolCalls :635-638 skips `clearPendingMisses()` for drain reports, and main notes nearly every dispatch (calib: `live=0` at the gate is the norm).
  - **Effect:** the EF06 rescue case counts 1. If the new session then misses one question, the watchdog fires (test "drain reports do not reset the count" pins exactly this).
  - **Cost:** at most one fresh reconnect, rate-limited.
  - **Fix:** on a drain report, clear the pending timers but keep `detectorOnly`. The test needs rewording.
- **N2.** The tee stops at 10 s with no `audioStreamEnd`. An old session cut mid-question (a question that began before the goAway and runs more than 10 s past it) may never close its turn. This is rare (RH09 had about 7 s left). Record it as residual.
- **N3.** `groqdown-calib.cjs` has two flaws (exploration-tier, but its numbers went into IMPL-B):
  - It splits the first-word histogram on `/s+/` (the letter s), not `/\s+/`.
  - `lastChip` is not updated on 4+-word admissions, which slightly undercounts follow-ups.
- **N4.** S5 (the debounce join re-creates the parent prefix) is parked with no pinning test. It is acceptable as a residual.

## The five worries, settled
- **(a) Item 2 false positives: acceptable.** The "200 non-roster short finals (~2.7/run)" are an exact-match artefact.
  - With substring-of-roster matching, 196 of 200 are STT tails of roster questions, and 4 are not.
  - All 4 arrive less than 2 s after the previous final, so the debounce join makes them 4+ words, as today.
  - Of the 196 tails, only 3 arrive more than 6 s after the previous final, where they could stand alone. The classify path uses the whole turn's text, so a tail is classified alone only as its own late turn. Net new exposure is about 3 in 75 runs.
  - The 115 coding openers: 97 are substrings of roster questions, and the remaining 18 are 3 STT variants of one roster SQL prompt. So **0 non-roster coding admissions** on these logs.
  - Unproven: natural speech such as "let's write some tests later". The roster has no tag questions or asides.
  - No cheap tightening is needed for false positives. SF2 is a recall fix, not a false-positive fix.
- **(b) Double dispatch.** At router level, exact text is deduped across sessions (tested). The remaining paths, all left to main's turn machine and `answeredDuplicate` (flight-only, R1-2):
  - (i) both sessions hear a new question during the up-to-10 s tee window and paraphrase it;
  - (ii) the replayed gap audio gives the new session a tail of the question the drain reports in full.
  - SF1's fix does not widen (i) for emitted reports.
- **(c) Watchdog: sound.**
  - The confirm step re-checks `unwatchable()`, so the goAway gap (session null) and a reconnect or quota backoff (state not connected) never count.
  - A fire bumps the generation (the stuck session's onclose goes stale), and `scheduleReconnect` is guarded by a pending timer. The 120 s floor bounds a loop to one fresh connect per 2 min.
  - It can fire during a drain (tested; the drain keeps listening). The only false-count path is N1.
- **(d) B2 with the flag OFF: unchanged in effect.**
  - The mark timer is kept only on a Qwen win (`keepMark`). With the flag OFF, a Qwen leg is started by the stall timer (6000 ms or later), `both-failed` (legs already settled, not cut) or `breaker-back` (no mark armed).
  - Every cut therefore happens at the win time, which is 6000 ms or later, so `cutAt >= QWEN_START_MS` equals the old `l.cut`.
  - Only a cut before 6000 changes, and that cannot happen with the flag off.
- **(e) Leaks and teardown.**
  - Drain timer and watchdog timers: `unref`'d, and cleared by `endDrain`, by a fire and by `stop()`.
  - `stop()` ends the drain (its sync onclose finds no drain and stale gen, so no reconnect) and clears pending misses, the count and lastWatchdogAt.
  - No new listeners. Main teardown (`stopLiveRouter` → `stop()`) is unchanged.
  - `lastResumable` and `lastTurnCompleteAt` survive stop/start (log fields only).

## Not verified
- Anything against the real Live SDK. Unknowns: whether a draining socket keeps accepting audio and reporting until the cap (R1-1), real doubles from the tee and replay (R1-2), whether a fresh reconnect un-sticks Live (R3-1).
- Main-level dedup of paraphrased doubles: no main/turn-machine test was added (A1 S2 chose option (a)).
- A real Groq outage. Natural-speech false positives (tags, asides, "write" in passing).
- Full suite and tsc. I took the implementers' figures (2950 passed / 1 known failing file; tsc 0 + 6) and did not re-run them.
- Item 6's GPU, VRAM and quality effects (R6-1, R6-2).
- SF2's 17 extra admissions, one by one.
