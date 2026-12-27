# n4-1215: merged tree, smoke and two flights (interim report, 2026-12-15 14:25)

**Verdict: the merge holds up.**
- **Normal flight:** no regression and 0 wrong answers in the app, during a full hour of Gemini 3.5-lite overload. The backups (3.1-lite and Qwen4) answered every question the front model dropped.
- **Drill flight:** 2 wrong answers. Neither traces to the merged code: one is Qwen4's own knowledge, the other comes from the question detector's free daily quota running out mid-drill.
- **MAIN:** not merged. Your rule asked for 0 wrong answers in the flights, so I left the decision to you. Merging is one fast-forward (dc2dd09d -> 70676573).
- **Qwen4 thinking test:** not run yet. It stopped at its first safety check, which turned out to be miscalibrated. It resumes after the usage reset at 17:30.

## What ran
| Step | Result |
|---|---|
| Merge | 4 branches into integrate/n4-1215: Qwen4 backup + answer guard + cache fix, router length guard, connective gate, STT gate onset. 2,816 tests pass, 0 fail; type check shows the 6 known errors. An Opus review approved the code merges and found that 50 index rows had been lost; restored. |
| Smoke (09:52-10:05) | 7/8, the same as every Qwen4 smoke since 12-11. Qwen4 first word 6.1 s, against the 8.3 s limit. The guard passed 5 Gemini answers unchanged and caught 1 meta-talk answer, which it retried. Check 6 (release on a normal quit) still needs a human click. |
| Normal flight (12:36-13:25) | Graded below. |
| Drill flight (13:31-14:07) | Graded below; Gemini is forced to fail so that Qwen4 answers. |

## Before and after (good / weak / wrong, Opus graders, frozen prompt; noise about ±7)
| Answers | 12-04 baseline | 12-13 F2 (guard) | Today, normal flight | 12-14 F5b drill | Today, drill |
|---|---|---|---|---|---|
| App, grader 1 | 42/5/0 | 43/4/0 | **44/3/0** | 42/5/0 | 40/3/2 (of 45) |
| App, grader 2 | 41/6/0 | 45/2/0 | **46/1/0** | 40/7/0 | 38/5/2 (of 45) |
| Bare 3.5-lite HIGH (no app pipeline) | - | 30/1/0 of 31 | 25/2/1 of 28 (under overload) | - | not graded |
| Bare 3.1-lite LOW (no app pipeline) | - | 30/1/0 of 31 | 29/2/0 of 31 | - | not graded |
| Captured-prompt arm | - | 40/4/0 of 44 | 41/2/0 of 43 | - | not graded |
| **Qwen4's own answers** | - | - | 3 answered, all during the outage | 9/3/0 and 8/4/0 of 12 | **13/1/1 and 12/2/1 of 15** |

## Speed and pipeline
| | F2 12-13 | Today, normal | Today, drill |
|---|---|---|---|
| Answer first-token p90 | 3.8 / 4.3 s | 8.2 s (Gemini 503s) | 8.5 s (drill) |
| Heard / dispatched | 47/47 | 47/47 | **44/47** |
| Doubles / lost speech | 0 / 0 | 0 / 0 | 1 / 0 |
| Words p50 / p90 / max | - | 68 / 78 / 122 | 72 / 98 / 168 |
| Guard cuts | 0 | 0 | 0 |

## Problems I hit and what I did
1. **The first flight attempt never flew (lost about 1.5 h).** The smoke's app run had written to a log file that git tracks, and the launcher refuses to start when a tracked file has changed. I saved the log with the evidence, restored the file and re-registered the flight. Every run since is followed by the same save-and-restore.
2. **Gemini 3.5-lite overloaded for the whole normal flight** (23 answers failed with 503 before the first word). Your retry rule only covers an hour that never got spent, and this one ran to the end, so I graded the flight as it was. It turned into a real resilience test: nothing went unanswered and quality held. The speed comparison is confounded, so I'm not drawing a speed conclusion from it.
3. **Drill: 3 questions unheard and 1 wrong.**
   - Root cause: the Groq question detector's free daily quota ran out at 10:37 UTC (429 errors), after the smoke, two flights and the bare-model answer sets in one day.
   - With the detector out, its fallback drops anything under 4 words as a fragment (questionShape.ts:18-20). The three unheard questions ("What is overfitting?", "Why that one?", "What's the downside?") are all 3 words.
   - Live's own fragment filter also drops "What is overfitting?" (GeminiLiveRouter.ts:515-521). It did the same in the normal flight, where Groq still caught the question.
   - EF04 got a fallback detection, a guess without the parent question for context, and Live answered it off topic. That is the known "follow-ups lose their parent" class.
   - Neither file changed in this merge, so these are older defects that the quota outage exposed.
4. **No clean re-fly today:** Groq stays quota-exhausted until its daily reset, so a third flight would be confounded the same way.
5. **Claude usage limit at 11:20-12:30.** It cut off an Opus review mid-way; I resumed it afterwards.

## Defects found (not fixed tonight)
- **D1:** the detector's fallback treats any question under 4 words as a fragment. Short questions are common ("Why that one?").
- **D2:** Live's fragment filter drops "What is overfitting?" in both flights.
- **D3:** with the detector down, a follow-up loses its parent question (EF04).
- **D4:** Qwen4 gave one factually wrong answer (RH13, a time-complexity question), 1 of 15. That's consistent with its lab wrong-answer rate of 2.9%; with n this small it can't be separated from noise.
- **Bottleneck:** one Groq free-tier day covers about a smoke and two flights, plus bare arms. A third flight in one day starves the detector.

## Qwen4 as the default backup
- It answered 15 drilled turns: 13 and 12 acceptable, 1 wrong. That's in line with its earlier drills (F3 12/0/0, F5b 9/3/0).
- In the normal flight it answered 3 real outage turns.
- First word: 6.1 s in the smoke, under the 8.3 s limit.
- No llama-server was left behind after the forced-quit test.
- Verdict: a usable backup with one knowledge slip. It doesn't replace a healthy Gemini.

## Not shown
- A clean speed comparison (Gemini was overloaded during the normal flight).
- Bare-model grades for the drill flight; skipped to save Claude usage.
- Check 6 of the smoke (release on a normal quit), which needs a human.
- Qwen4's memory low point during an hour of use.
- The thinking test (in progress).
