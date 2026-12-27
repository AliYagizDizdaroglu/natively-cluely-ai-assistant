# Fix day 2026-11-20: report

**Verdict: both defects are fixed and landed on MAIN as `0bc03025`, which is not pushed.**
- **The export fix is verified on the real data.** The grading export now pairs 11-19's late RH20 answer correctly on its own, with no hand correction.
- **The lost-question fix is proven only by tests.** No live run has exercised it yet. The next smoke is its first live chance, and a new log line will show whether it fired.

The next flight is planned (agenda section "Fri 20 Nov 2026: NEXT FLIGHT PLAN"). It needs your go and a time.

## 1. The grading export gave a late answer to the next question (E)

**Cause.** The export pairs each question with the first answer line logged after it, up to the next question.
- Since the answer queue landed (bundle-2), a question asked while the previous answer is still running waits in the queue.
- On 11-19, RH20's answer was late: both hedge models returned 503 and the fallback had to run. Its answer line came 1.7 s after RE19 was dispatched.
- So the export gave RH20's answer to RE19, and marked RH20 as "no answer".

**Fix** (in `interview60.judge.mjs`, so it changes grading only, not the app).
- A queued question's answer window now starts when the queue releases it (the `answer queue: start turn=N` log line), not when it was dispatched.
- Windows are bounded by log position, not timestamps, so lines logged in the same millisecond cannot swap.
- The 60 s cap counts from the queue start.
- Built test-first: the new tests failed before the change and pass after it.
- Opus review found two problems: a same-millisecond tie, and the cap counting from dispatch. Both were fixed in one round, and the re-review approved.

**Verification on the original symptom**, using the real export command on a temp copy of the 11-19 run:

| | RH20 | RE19 | Equal to the hand-corrected pairs |
|---|---|---|---|
| Before (committed export) | no answer (missing from the export) | RH20's answer | 45 of 47 |
| After (fresh export) | its own answer | its own answer | **47 of 47** |

- Across all 60 recorded runs, only 2 change. The 56 runs without queue waits are unchanged (the other 2 had no pairs to compare).
- The second changed run is the **11-11 smoke** (EF07 and EF06), with the same late-answer shape. Its EF06/EF07 pairs were wrong before. As far as I know, that smoke was read but never graded.
- Calibration slip, caught: the implementer reported that its check "matched the corrected file", but its script read the wrong JSON shape and compared nothing. I rewrote the check. Under the same broken shape it reads 0 of 47, so it does tell the cases apart. With the right shape it reads 47 of 47.

## 2. A short question was lost (G, smoke EF06 "What's the downside?")

**Yesterday's guess was wrong.** The detector arriving late was not the cause.
- **Cause:** the turn waits for the interviewer to stop, then sends its text (the Deepgram transcript, 3 words) to the answer step.
  - That step drops any Live-ear claim under 4 words, because Live sometimes invents short fragments.
  - The text was not a Live claim. It was labelled "live" only because the Live ear had marked the turn first.
  - The turn counted itself as answered, waited out its window and closed with nothing said.
- **Why it seemed random:** when the speech detector marks first, as on 11-10, the same 3 words are answered. The detector's 3.5 s delay on 11-19 only decided which ear won the race.

**Fix.**
- The short-Live-claim drop no longer applies when the turn's text comes from the interviewer's own transcript and the Live claim was checked against that transcript.
- Every other case keeps the drop: a mark, a hold, Live-only text, and a Live claim never checked against the transcript. The unchecked case was tightened after review, because it is where Live fabrications live.
- One new log line shows when the exception is used: `dispatch: fragment exempt source=live reason=turn-finals words=N`.
- Built test-first: 10 new tests went from failing to passing. A source pin fails if the old check is put back.
- Opus review counted the effect over all recorded runs: it changes exactly **1 of 2,056** turn dispatches, the lost EF06.

**Not shown:** the change has not run live, because reproducing it needs the Live ear to win the race on a 3-word question. The smoke before the next flight is its first chance, and the log line above will show whether it fired.

## Gates on MAIN at 0bc03025
- Full vitest suite: 184 files, **2,400 passed, 0 failed**.
- tsc: root 0 errors; electron 6, the same 6 pre-existing ones.
- `build:electron` succeeded at 09:23Z. The markers for G are in `dist-electron/electron/main.js`.
- Landed by fast-forward from `b164843a`: 4 commits, 8 files, no overlap with the 9 files already modified in MAIN.

## Next flight (plan in AGENDA.md; your go needed)
- **What flies:** G, plus D (the "say commands in words" prompt rule) only if its bench passes first. E only changes grading.
- **Everything else stays as on 11-19:** Qwen shadow on, Haiku off, revive on, the same hedge models and the same 47 questions.
- **Order:**
  1. D bench on a quiet Gemini day (rule drafted and reviewed by Opus, pass bar frozen before it runs);
  2. land;
  3. smoke, which must show S-H/EF06 answered;
  4. flight;
  5. grading with 7 Opus graders, one at a time.
- **Proposed time:** a weekday morning. The 503s so far (11-01, 11-17, 11-19) all came in TR afternoons or evenings.
- **Three decisions for you:**
  - the flight time;
  - whether to bound the double-503 delay (RH20 lost about 26 s because the fallback reran the whole hedge). That is a behaviour change, so it would need a short design talk first;
  - the paid Gemini tier question.

## Not done / residual risks
- **G has not run live.**
- **E's minor parked findings:**
  - the two-waits test also passes on the old code;
  - a `start failed` queue line leaves a window open (cannot happen in the tests);
  - a same-millisecond tie in pre-queue logs now goes to the earlier question. This is more correct, and no recorded run is affected.
- **Fix A** (re-ask when an answer stream dies mid-answer) still has never fired live.
- **Process slip:** one log read printed the first words of two 11-19 answers, through log lines I had not filtered. The filters were extended afterwards. Nothing left this machine.
- **Usage:** 5-hour window low; weekly 36% at 12:00. No Gemini calls were made today.
