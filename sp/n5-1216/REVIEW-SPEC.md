# REVIEW-SPEC: n5-1216 SPEC (items 1, 2, 3, 6)

Reviewer: fresh Opus, read-only, 2026-12-16. Tree: `.claude/wt-n5` @ fa298ab3.
Line refs below are from that tree. The spec's own refs check out, apart from the nits marked.

**Verdict: APPROVE WITH FIXES.** Two blockers (B1, B2) and six should-fixes (S1-S6). Each is small, but B2 turns item 6 from "no production change" into a ruling the controller has to make.

## Blockers

### B1. Item 1: `endDrain` recurses (or double-ends) through a synchronous `onclose`
- **Where:** SPEC item 1 step 5 ("clear the timer, `try close()`, log L1-4, `this.drain = null`") and step 2 (the `onclose` drain branch calls `endDrain('closed')`).
- **Problem:** in the test harness the spec names, `close()` calls `onclose` synchronously (`GeminiLiveRouter.test.ts:595`, also S4 at :709).
  - `endDrain` → `close()` → `handleClose(gen=G)` → `this.drain` is still set → `endDrain('closed')` → `close()` → … This is unbounded recursion.
  - If one level is guarded, L1-4 is still logged twice. The outer call then reads `this.drain.*` after the inner call has nulled it: a TypeError inside a timer callback in the Electron main process.
  - The real SDK closes asynchronously, so production might escape. But the spec's tests 3 and 5 and the S4 update cannot pass as written.
- **Smallest fix:** in `endDrain`, take a local `const d = this.drain; if (!d) return; this.drain = null; clearTimeout(d.timer);`, then close and log from `d`. Skip `close()` when the reason is `closed`.
- **Knock-on:** the self-close at the drain's end then logs `stale=yes`, not `stale=drain`. Rewrite the S4 update (`GeminiLiveRouter.test.ts:705-717`) to say:
  - `stale=drain` only for a server close **during** the drain;
  - `stale=yes` for our own close at its end.
- **New test:** with the synchronous-close harness, the drain timer fires → `closed === 1`, exactly one L1-4 line, no throw.

### B2. Item 6: at `NATIVELY_QWEN_START_MS=2500`, every Qwen win counts a false 3.1-lite breaker failure
- **Where:** `LLMHelper.ts:3699`, `:3818`, `:3859-3861`, `:3867-3870`; `qwenFallback.ts:131-145`.
- **How it happens:**
  - A Qwen win aborts the 3.1-lite back with `settled === null`, which sets `cut = true` (:3699).
  - `keepMark` keeps the 10 s mark timer alive (:3867-3870).
  - At 10 s the mark counts every cut 3.1 leg as `qwenBreakerFailure('stall')` (:3861).
- **Why this is new:** at start=6000 the back had already run ≥3.5 s without a token before Qwen even started, so the comment at :3818 ("the 3.1-lite stall it hides") was sound. At 2500 the back has run about 0 s when Qwen starts. A Qwen win at about 3.8 s (the PLAN's own p50 estimate) cuts a back that is roughly 1.3 s old and counts it as a stall.
- **Consequence:**
  - The count resets only on a 3.1-lite token (`qwenBreaker31Token`, :141-145). Front wins do not reset it.
  - So 3 Qwen wins with no 3.1 token in between open the breaker (N=3). For 10 min Qwen then **replaces** 3.1-lite as the back.
  - This changes the model mix inside the very flight that is meant to measure "start Qwen at 2.5 s". The before/after is confounded, and the 3% Qwen-wrong risk grows.
- **The spec gets this backwards:** test 5 ("the breaker mark stays at 10 s … counted once even though Qwen won at 2.5 s") pins this behaviour as desired. So "no production change" (C4, item 6 "New") is false in effect.
- **Smallest fix:** this needs a ruling, so put it to the controller.
  - **(a) Preferred:** count a cut leg at the mark only if it was cut at or after `QWEN_START_MS` (6000) from t0, the point today's design treats as stall evidence. Record a `cutAt` on the leg. This is about 3 lines plus 2 tests:
    - a Qwen win at 3.8 s → no breaker count;
    - a Qwen win at 7 s → counted, as today.
  - **(b)** Keep the code. Change test 5 to say the breaker will open on Qwen-win streaks, and make "breaker OPEN count" a pass-bar item in the item-6 flight.
  - Either way, rewrite test 5.

## Should-fix

### S1. Item 1: the 30 s cap ruling is not carried into the body or the tests
- **Where:** SPEC "Constants" (`DRAIN_SLACK_MS`), test 3, and Rulings Q1.
- **Problem:** the body says the timer is timeLeft + 1 s. The ruling says min(timeLeft, 30 s). Neither says whether the slack applies on top of the cap.
- **Fix:**
  - State the formula: `min(parseTimeLeftMs + DRAIN_SLACK_MS, DRAIN_MAX_MS = 30_000)`, or whichever is intended.
  - Add test 3b: `timeLeft:'50s'` → closed at 30 000, not at 29 999.
  - Log reason `cap` (distinct from `timeLeft`) so the flight shows how often the cap cut a drain.

### S2. Item 1: the tee makes BOTH sessions hear every NEW question for up to 30 s after each goAway
- **Problem:** R1-2 discusses only the replayed tail. With the tee, any question asked during the drain is heard in full by both sessions. Two model paraphrases can then miss `isDuplicate`, which matches exact text only (`GeminiLiveRouter.ts:577-586`).
  - Main's protection is the reconcile anchor (`main.ts:2565-2573`) plus the turn machine and `answeredDuplicate`. `answeredDuplicate` only checks the *latest answered* question (`ChipDeduper.ts:247-250`).
  - That is one doubles opportunity per goAway (about 6 per hour), not a rare tail case.
- **Fix (pick one, both small):**
  - (a) Stop the **tee** (not the drain listener) after the first drain report, or after `DRAIN_TEE_MAX_MS = 10_000`, whichever comes first. Provenance: RH09 had about 7 s of question remaining, and AUDIT 1 recommended stopping audio. The toolCall listener stays until timeLeft/cap. This also bounds R1-3's cost.
  - (b) Keep the tee. Add a turn-machine/dispatch-level unit test: two Live claims, worded differently, with the same STT anchor, 0.5-3 s apart around one dispatch → exactly one dispatch.
  - Either way, add a `src=drain` tag to the `[Main] Live question` line (or carry the source on the event), so the flight attributes doubles without relying on time adjacency.

### S3. Item 1: unhandled-state tests are missing for the states the request names
Add these to the drain describe:
- **Watchdog fires during a drain:** s1 connected, s0 draining, two detector-only notes.
  - s1 closes, connect #3 starts, s0 still drains, and a late s0 toolCall is still emitted.
- **Reconnect fails during a drain:** s1's connect rejects (`connectFn` throws).
  - s0 still drains and its toolCall is emitted. The drain ends on its timer, and reconnect attempts proceed as today.
- **Quota close of s1 during a drain:** the spec claims "does not end the drain" but has no test for it.
- **The new session's goAway arrives before `this.session` is assigned** (onopen first; spec item 1 step 1, third bullet): no drain, and the existing drain (if any) is still superseded.

### S4. Item 2: the deny list misses filler-led and ≥4-word forms, and 2.0 calibrates the wrong population
- **Filler-led forms:** `isDegradedTagQuestion` matches the whole text. So "Okay, makes sense?" or "So, ready?" (3 words; "makes", "sense" and "ready" are content words) slip past the list and are answered hands-free.
  - **Fix:** strip the router's `LEADING_FILLER` (`GeminiLiveRouter.ts:179`) before matching. Add these cases to test 4.
- **Dead entries:** "does that make sense", "is that clear" and "you with me" have ≥3-4 words. The ≥4-word ones go through rule 2 (`looksLikeQuestion`), which the deny list never sees, so they are dead entries.
  - **Fix:** apply the deny list to every length, which also stops today's "Does that make sense?" chip. Otherwise delete the dead entries.
- **Calibration population:** 2.0 runs only over 1-3-word finals from flight logs, which are scripted TTS rosters with almost no natural back-channels. Two problems:
  - The coding opener admits texts of **any** length ≥2 words: "Let's write some tests later.", "Can you write a short summary of your last project?". These become `coding` intent, which reroutes a verbal answer to the coding path. Extend 2.0 to list every final, of any length, that `looksLikeCodingRequest` admits.
  - State in the record that the roster under-samples tag questions (R2-1). Seed the list with the obvious ones the roster cannot show: agreed, correct, fair, understood, done, finished, thoughts, still there.

### S5. Item 2: the debounce-path join re-creates the parent prefix that C1 rejects
- **Where:** `QuestionDetector.ts:398-400` joins the previous interviewer final when it is ≤6 s older.
- **Problem:** "What is overfitting?" followed 3 s later by "Example?" becomes "What is overfitting Example?".
  - That is ≥4 words and ends in '?', so it is admitted by rule 2 (not by the short rule).
  - `findSimilarChip` then turns it into an **update** of the parent chip (containment, :449). This is the C1 failure through another door.
  - `detectNow` (the turn path) is unaffected, because its override has no prev (:271-283).
- **Fix:** add test 11: parent final, then "Example?" at +3 s on the debounce path. Pin the outcome, whichever it is (update vs new chip), and record it as a residual. Or skip the join when `cur` alone passes the short rule.

### S6. Item 3: the watchdog calibration script will over-count fires
- **Problem:** the router resets `detectorOnly` on **any** handle_question toolCall (spec item 3, first bullet). Three kinds of call leave no `[Main] Live question` line:
  - fragments (`[LiveRouter] ignored fragment`, :539);
  - follow-ups kept and then dropped downstream;
  - exact duplicates (`isDuplicate`, which logs nothing).
- **Fix:** have the script also treat `ignored fragment` and `kept follow-up` lines as Live reports, and apply the 120 s rate limit and the not-connected rule.
- State that exact duplicates are invisible, so the count is an upper bound. If healthy hours fire, check that first before reporting.
- The known positive (11-30 after the 2nd goAway) and the known negatives (healthy hours) are good. Keep them.

## Nits
- **N1:** SPEC item 2 "Current" says the helpers can be imported "from `electron/services`". The router lives at `electron/audio/GeminiLiveRouter.ts`, so the import is `../audio/GeminiLiveRouter`. Its top level reads `process.env.NATIVELY_LIVE_MODEL` (:63-64), which is harmless.
- **N2:** C4 says "validated at startup :3836" as if it were in LLMHelper. It is `main.ts:3836`, as item 6 "Current" says correctly. `looksLikeQuestion` is at `questionShape.ts:60-67`, not 59-66.
- **N3:** L1-1 logs `resumable` / `sinceTurnComplete`, but item 3 adds those fields and is built after item 1. Say that item 1 logs `-` until item 3 lands, or build the two fields with item 1.
- **N4:** define `words(text)` as the whitespace split `isFragment` uses (`questionShape.ts:19`), so "What's overfitting?" = 2.
- **N5:** rule 4(a) allows closing quotes, but `isFollowUpQuestion` (`GeminiLiveRouter.ts:183`) requires a bare trailing `?`. `Why?"` passes (a) and then fails (c). Strip `TRAILING_CLOSERS` before calling it.
- **N6:** test 9 (main source shape) can pass while `d.live` is wrongly empty for Live-marked turns (R3-3 admits this). Acceptable, but list it under "what tests cannot cover" for item 3. It already is; keep it.
- **N7:** `endDrain('send-failed')` says "log once". After `endDrain` the drain is null, so "once" holds by construction. No extra state needed.

## Item 6 env claim: traced, holds (apart from B2)
- `qwenStartMs()` (`qwenFallback.ts:84`) reads `NATIVELY_QWEN_START_MS` as a positive int, default 6000. This is its only production read, at `LLMHelper.ts:3855`.
- That read happens synchronously when the back starts, inside the race executor (:3846-3856), with delay `max(0, start - since())`:
  - a trigger back at about 2500 ms → delay 0 → fires on the next macrotask;
  - a front error at 1000 ms → fires at 2500 from t0 (Q4 holds).
- `stallFire` re-checks for a token at fire time (`qwenFallback.ts:51-54`).
- The startup validation (start ≤ stall) and the `start=` field in the startup line are at `qwenFallback.ts:93-101`, called from `main.ts:3836`.
- `qwenGate` (images, no-signal, tried, llama not ready; :3636) still applies, so "Qwen at 2.5 s on every tokenless answer" really means every one that passes the gate.

## What I checked and found sound
- **Generation routing:** the drain gen G is never reused. A goAway bumps it to G+1 and the reconnect to G+2, so `gen === this.drain?.gen` is unambiguous.
- **Watchdog during the goAway gap:** between goAway and the reconnect timer, the state stays `connected` with `session === null`. The watchdog's `!session` check correctly gives `counted=no`.
- **Ear failover and meeting end:** both go through `stopLiveRouter` → `stop()` (`main.ts:2616-2622`), so the spec's `endDrain('stop')` covers them.
- **The degraded turn path:** `detectNow` → `runDegradedDetection` with no prev (`QuestionDetector.ts:271-283`), as C1 and test 9 assume.
- **C1 containment claims:** confirmed (`ChipDeduper.ts:241-251`, `:352-403`). R2-3 is real only within `windowMs` (20 s). Past it, a text with fewer than 4 content words skips containment (:376).

## Required fixes for approval
1. B1: the `endDrain` order (null first, no close on `closed`), the S4 log expectation, and the synchronous-close test.
2. B2: a controller ruling, (a) or (b). Rewrite item 6 test 5 to match.
3. S1: the cap formula, test 3b, and reason `cap`.
4. S2: either (a), stop the tee after the first report or 10 s, or (b), the dispatch-level doubles test. Plus the `src=drain` tag.
5. S3: the four state tests.
6. S4: filler stripping, the deny list at all lengths (or the dead entries removed), and the coding opener in the 2.0 calibration.

S5, S6 and the nits are recommended but do not block.
