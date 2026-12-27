# D1 — the "1 lost utterance" in F2 and F4 (2026-12-13)

**Verdict: harness/scoring artifact, not an app defect. Nothing was lost.** The flagged event is item **EF04** in both F2 and F4 (and in F3-drill too). Deepgram's final for EF04 has all 5 of the question's words and matches the roster text exactly; the app answered EF04 in all three flights. The gate's resolver can't match a one-word *misheard* interim to the corrected final, so it counts an empty final as a loss.

## What the gate counts
`interview60.metrics.mjs` L172-195 (wt-guard): a "lost utterance" is a Deepgram `isFinal=true` with empty text, where
1. the last interim before it (within 12 s) had words, and
2. no non-empty final within 5 s contains the interim's first 3 normalized words (words >2 chars), or at least min(3, n) of them.

A one-word interim that the final corrects to a different word always fails test 2.
- If that word is <=2 chars, normWords drops it, the match needs min(3, 0) = 0 words, and it passes trivially.
- A >=3-char misheard word can never match.

## Q1. Which item was lost
| flight | lost | item | EF04 play start (harness clock) | one-word interim | empty final | full final |
|---|---|---|---|---|---|---|
| F2 11-54-23 (wt-guard) | 1 | EF04 (follow-up, 2.32 s clip, 5 words) | 11:41:29.420 | 11:41:29.262 (−158 ms) | 11:41:30.900 (+1480) | 11:41:31.762 (+2342) |
| F4 16-56-38 (wt-guard) | 1 | EF04 | 16:43:44.020 | 16:43:44.179 (+159) | 16:43:45.601 (+1581) | 16:43:46.410 (+2390) |
| F3 13-59-30-f3-drill (wt-llama) | 1 | EF04 | 13:46:35.962 | 13:46:36.087 (+125) | 13:46:37.439 (+1477) | 13:46:38.250 (+2288) |
| q4-1210 09-54-50 (wt-llama) | 0 | — | | | | |

The item is the same every time. Run totals are also identical across F2 and F4: 126 finals, 50 empty finals, 1 empty-after-interim, 0 socket closes.

## Q2. Where in the pipeline: nowhere. Deepgram re-segmented the onset
The Deepgram event sequence for EF04 is the same in all three flights:
1. A **1-word interim** fires at clip onset (−158 to +159 ms from the play start). Its word is 4 chars, is **not one of the question's words**, and has edit distance 4 from the question's first word. It is the **same word in all 3 flights** (sha1 prefix d66eb245).
2. An **empty `is_final`** follows about 1.4 s later.
3. Within 37 ms, a new interim starts with the question's first word (3 or 4 words, all in the question).
4. The app's Finalize fires about 0.6 s later. Then a **5-word final** arrives: 5/5 words in the question, an **exact match** to the roster text. It comes 0.86 s (F2) / 0.81 s (F4) / 0.81 s (F3) after the empty final, well inside the 5 s window.
5. Downstream, the normal chain ran (QuestionDetector, Router, Answer, LLMHelper lines inside the 20 s window). judge.answeredBy shows **EF04 answered by gemini-3.5-flash-lite** in F2, F4 and F3.

It was not merged into a neighbour: the previous non-empty final is 20-21 s earlier, and the only later final within 15 s is EF04's own. It was not attributed to the wrong window: EF04's play window is the only one within ±20 s.

## Q3. Causes
- **A (most likely): the resolver can't handle a corrected one-word onset interim.** Deepgram hears the TTS clip's onset as a wrong word, closes that segment empty, then transcribes the whole question in the next segment. The resolver looks for the interim's words in the later final, finds 0/1, and calls it lost. Evidence:
  - The same deterministic phantom word comes from the same audio, 3 out of 3 times.
  - The final is exact.
  - The item was answered.
- **B: a real Deepgram drop of the clip's opening.** Ruled out, because the final has all 5 question words.
- **C: a socket flap or reconnect losing audio.** Ruled out: 0 closes in F2 and F4, and the generation stayed at gen=2 throughout.
- **D: harness clock skew misattributing the window.** Not a factor. Skew is ±160 ms, and EF04 is the only window anywhere near.

### History: the same signature recurs on other short clips
Every "lost" count since 2026-10-06 on the 47-item roster has this shape (a 1-word interim, then an empty final, then a corrected final within about 3 s), with one exception, 11-11 below:

| flight(s) | item(s) |
|---|---|
| router-smoke 10-06 (×2 runs) | RE14 ×2, RH12 |
| b1-smoke 10-08 | RH07, RE07, RE10, RH12, RE15, EF07 |
| 10-29 | RH07 |
| 11-21 smoke | RH09 |
| 11-22 final | RH07 |
| 11-25 (3 runs) | EF02 ×2, RH07, RE07, RH20 |
| st25 10-12 | SF02 |
| 12-13 (3 flights) | EF04 ×3 |

That is 21 events.
- The only non-matching case is **11-11 00-07 (RE16)**: a 4-word interim during a socket flap (603 empty finals). That one is the real-loss class the gate was built for.
- Most finals from 10-13 to 12-04 counted 0. The phantom-onset interim is intermittent per day and per item; for example, EF04 was clean in q4-1210 at 09:54 the same day.

## Fix direction (not done; read-only task)
In `resolvedBy`, treat an empty final as resolved when the next non-empty final within 5 s lands inside the same play window. Or: when the interim has a single word, accept a non-empty final within 5 s even with no word overlap. Calibrate against 11-11 RE16, which must stay "lost", and against the 21 events above, which must resolve.

**Not shown:**
- I did not listen to the EF04 audio. I didn't check whether the onset sound is a TTS artifact or something real in the clip; the phantom word is identified only by hash.
- I did not check the Gemini Live side for EF04; Deepgram plus answeredBy settle it.
- The judge verdict for EF04 was not read (follow-ups are outside the gradeable count).
- I inferred the "EF04 window was the only one near" rule from the timeline JSON and did not re-run the harness's attribution code.
- Earlier flights are scanned with my re-implementation of the resolver (scratchpad lost.mjs). For F2 and F4 it reproduces the reported count of 1, but it was not cross-checked against each older report.md.
