# F3b review: 999b5152 (parent cabda156), wt-d1

**Verdict: APPROVE.** One non-blocking residual risk (R1) and one test caveat (item 4).

Diff: one guard line in `dispatchDetection` (main.ts ~2173) loses `d.source === 'whisper' &&`; the log line now prints `source=${d.source}`. A new test file, `ChipDeduper.staleMarkLive.test.ts`, has 5 tests. `isAnsweredDuplicate` itself is unchanged: it checks the latest answered entry only, within `answeredWindowMs` = 60 000.

## 1. A legitimate re-ask of the latest question ("sorry, can you repeat?")
- Within 60 s, the interviewer's repeat is now dropped from both ears. Whisper was already dropped under F3; Live is new.
- The answer is already on screen, so dropping the repeat is acceptable and avoids a second answer of the same text.
- **R1 (residual, not blocking):** `markAnswered` runs at dispatch ("mark first so a duplicate arriving during generation is dropped"). So if that answer failed or was empty (the masked-auth "Could you repeat that?" case), a re-ask inside 60 s cannot get through. Before F3b, a Live mark could still rescue it. I did not check whether a failed generation un-marks the entry. Worth one grep before the next smoke.
- A rephrased repeat that adds content is also dropped if `findSimilar` matches it. The extension would be lost until the next mark.

## 2. router-smoke line 3184 (`2026-10-06T22-25-42-router-smoke/natively_debug.log`)
- 22:20:36.779 and 37.064: whisper marks "Why that one?" (F2a follow-up).
- 22:20:38.971 (line 3184): a Live mark with verdict=unverifiable, re-announcing the parent "Why would you choose Parquet or CSV for storing a large training set?". Under F3b this is the stale-mark drop.
- 22:20:39.047: `gate=3704 finals=1 live=1 finished=false`. The answer was dispatched 0.078 s after the Live mark, from source=whisper "Why that one?".
- Without that mark, the turn waits for its own close. Deepgram utterance-end came at 22:20:40.910 (+1.86 s), and the hold is 2500 ms. So the estimated delay is about 1.9–2.5 s. This is not replayed or measured, and I did not read the gate formula.
- Real-interview risk: low. The answer source (the whisper follow-up) is the same and only arrives later. A Live echo of the parent was arguably answering early by accident. The answered text would also be the follow-up, not the Live parent text, so content should not change. A ~2 s TTFT hit on short follow-ups is real, though, and should be watched in the next smoke's follow-up TTFT.

## 3. Ordering against liveHold / fragmentHold
- In auto mode, the guard sits inside `if (liveMode === 'auto' && !d.turnDispatch)`, which returns before the liveHold and fragmentHold blocks. Holds are never offered in auto mode.
- A hold's resolution (`d.resolving`) without `turnDispatch` also passes through the same guard, so a stale Live mark cannot get in through a hold. OK.
- Before the guard come the fragment drop (Live under 4 words, not followUp), small talk, and late-final (whisper only). None of them can turn a stale mark into a mark.
- Not covered by F3b (out of scope): suggest mode. There the guard does not apply. Live unverifiable claims go to liveHold, and their resolution uses `admit()`'s own answered-duplicate drop.
- `turnDispatch` calls skip the guard by design. Their marks were already filtered.

## 4. Do the tests fail without the change?
- Only test 1 (the source scan of main.ts) fails at the parent cabda156, because the guard line contains `source === 'whisper'` there.
- Tests 2–5 exercise `ChipDeduper.isAnsweredDuplicate`, which this commit does not change, so they pass before and after. They pin the F2a, new-question and older-question behaviour, not the fix.
- The main.ts branch itself is pinned only by a text match. Its behaviour is proved only by the next smoke: a `reason=stale-mark source=live` line on ST09, with SF01 still answered. The report already says so (F3b "Not exercised").
- I did not run the tests myself (scoped review). The fail/pass split above is by reading the code.

Not shown: R1's failed-answer path; the actual delay at router-smoke 3184 (estimated, not replayed); the 76 s late-Live-echo double, which is beyond the 60 s window (the report records it as out of scope).
