# Review of T11 (Opus): 330c3ebf, parent 85b05310

**Verdict: FIX FIRST.** The idea holds; two small defects are real at measured call timing. All fixes in `spotter.ts`. Patch tried in a scratch copy: `review-T11-sim/spotter.patch` (not applied anywhere).

## Must fix
**F1. The lost answer: a question's call is thrown away as "answered"** (`question()`, the `!t.called` test).
- Sequence (sim "noise", seed 998, calls 0.7-2.0 s): question 1 in quiet, the text rule dispatches at 1.2 s, its call comes 44 ms after the dispatch. That path never sets `called`. Question 2 starts, the detector sticks, its call arrives: turn 1 is dispatched and "never called", so the call is used up. Turn 2 then has no 4 Live mark; lost when the text rule says no and Groq gives nothing.
- The same happens when 4 Live simply missed question 1. Both reproduced in `lost.ts`: second question marked NO / NO; before T11 the call was at least kept.
- A call after a 1.2 s dispatch is normal (calls reach 2.0 s), so this is not an extreme.
- **Fix:** drop `called`. Use up the call only when no words came since the last dispatch, or the first of them came < 1000 ms before the call. After it: YES / YES. (Setting `called` in the "covering" branch repairs only the first case.)

**F2. The answer can go out before the words 4 Live heard** (`ASSUMED_BACK_MS = 1000`).
- Gate 1200 ms minus 1000 = dispatch from 200 ms after the call. Measured Finalize -> final, 113 in 12 logs of 24-25 Dec: p50 195, p90 252, max 365 ms; **47 of 113 are over 200 ms**.
- If the turn already holds an earlier final and is marked (the call marks it), that text is dispatched alone and then corrected.
- Replay (`half.ts`, noise, 400 each): lead-in answered alone **330**, two-part question answered early **352**. Its Finalize lag is 165-365 ms, uniform, so slower than real; the share is a stress rate.
- **Fix:** `ASSUMED_BACK_MS = 600`. Both go to **0**. Dispatch is then max(call + 600, final + 400). Cost on a single question: whole answer p50 2014 -> 2017 ms, p90 2572 -> 2579. Do not go below 600: `BIND_MS` needs the stop at least that old.

## Should fix (same edit)
**F3. Most of the wrong marks.** The user speaks right after the question's final, the turn closes, a new turn opens in the noise, the late call marks the new one (seeds 804, 1006, 2163; kept-placed: 970, 2476).
- **Fix:** on an assumed stop, use the call up when the last thing heard was a final < 3 s ago and the open turn has no final of its own. No words pending = the call belongs to the closed turn.
- The rest (850, 1957) is a call that beats its own final: the mark lands on the turn in front. Harmless there, both were answered.

## Simulation at measured timing (calls 700-2007 ms; before T11 / T11 / T11 + F1-F3)
| Meeting | answered | wrong turn | statements answered | lost vs Version 1 |
|---|---|---|---|---|
| noise | 16898 / 16897 / 16898 | 1 / 2 / 1 | 3 / 7 / 4 | 11 / 12 / 11 |
| noise, Groq dead | 16832 / 16830 / 16831 | 1 / 2 / 1 | 3 / 7 / 4 | 1 / 4 / 3 |
| noise, ear never misses | 16908 / 16907 / 16908 | 1 / 2 / 1 | 3 / 7 / 4 | 1 / 2 / 1 |
| everything bad | 19863 / 20125 / 20089 | 5 / 20 / 6 | 200 / 190 / 192 | 192 / 196 / 197 |

- Author's numbers reproduced (17 -> 24, 13 -> 41). With the fixes, late calls 22, everything 17: what is left there comes from calls up to 3.3 s, which were never measured.
- The 2 extra losses with Groq dead (seeds 739, 1205): 4 Live missed the question and the text rule said no. Before, the stuck detector had glued it to its neighbour by luck. Not a T11 defect.
- 600 ms costs 36 of 20125 answers in "everything bad", where the user talks over 30 % of the gaps.

## The questions
1. **Real?** The lost answer: yes. Wrong marks: doubled in plain noise but tiny (1 -> 2 of 16.9k); they matter only where the user talks right after a question.
2. **Rules suggested in the request:** none is needed on its own. "Speaking for N s" would not touch F1 or F2 (not tried). One stop per utterance is already so.
3. **Half questions:** the second half was never cut off or lost (0 of 3,200 noisy two-part runs, early call or not). Early commits then a correction, of 400: quiet 232-233, noise T11 352 (no early call) and 242 (early call), with the fix 0 and 128. So worse than quiet now, not after.
4. **Later real stop, noise going on, blips:** 0 doubles, 0 supersedes in 1,200 single-question runs. Junk WORDS from noise still count as words, as before.
5. **Version 1:** unchanged by reading. `spotter` is null, `spotVoice` returns true, the two new callbacks are never built; `interviewerTurn.ts` and Deepgram have no diff.

## Gain (replay, noise)
Whole question answered after speech end: 5.1 s with a late detector stop, 10.5 s or never when it stays stuck -> p50 2.0 s, p90 2.6 s.

## For the fixer
- `reset()` must also clear the two new variables (the patch does not); `called` and `lastDispatchAt` become dead, remove them.
- Tests with the patch: 177 of 178 (spotter, wiring, interviewerTurn). The one failure pins F1's rule with a call > 2.5 s after the speech; rewrite it with the next words < 1 s before the call.
- Add: `lost.ts` both cases; a lead-in final, then the question with a Finalize answered after 300 ms; F3's candidate close.

## Not checked
Live app, real noise, a Finalize that returns nothing or sent mid-word, junk words, `main.v2Wiring.test.ts` with the patch, type check. `half.ts` is my model, calibrated only on quiet = 1.2 s and the old behaviour in noise (its +2.45 s final is taken from C01).
