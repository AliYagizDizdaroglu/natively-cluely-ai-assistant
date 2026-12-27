# Can 3.8 Live answer medium and hard questions? (lv-1205, 2026-12-05)

**Verdict (frozen rules): NOT ACCEPTABLE, against both the app's Gemini and Qwen.** Live is very fast and now reliable,
but it answers only about a third of medium/hard questions acceptably. Keep it on easy questions only, as the router does today.

## Quality (126 real app questions, one blind Opus grading batch; acceptable rate, a hole counts as not acceptable)
| | Live 3.8 (2 reps) | Qwen (2 reps) | App's Gemini (3.5-lite HIGH, recorded) |
|---|---|---|---|
| **Medium/hard (106)** | **32%** | 66% | **85%** |
| Hard main questions (60) | **18%** | 68% | 85% |
| Follow-ups (46) | 50% | 63% | 85% |
| Easy (20) | 60% | 95% | 100% |
| All (126) | 37% | 71% | 87% |
| Wrong answers (per sample) | 3 | 7.5 | 0 |

- Live's misses are mostly **weak, not wrong** (66 of 106 weak): it answers the topic but leaves out asked parts.
  Answers are not cut off: median 62 words (same as September's 63–67); nothing truncated by the filter or the time cap.
- By roster (acceptable of all items): interview 19 and 23 of 43 (Qwen 35/38, Gemini 41); **holdout 8 and 6 of 44** (Qwen 31/27,
  Gemini 40); scenario 18 of 39 both reps (Qwen 23/24, Gemini 29). Live is weakest on the long design questions.
- The grading is steady: Qwen's two runs differ by 0.019 (allowed 0.21); a duplicate grader agreed on 44 of 45.

## Reliability and speed
| | Live r1 | Live r2 |
|---|---|---|
| Answered | 124/126 | 123/126 |
| Google 1011 errors / apologies / holding lines | 0 / 0 / 0 | 0 / 0 / 0 |
| Premature starts / silences | 7 / 0 | 8 / 2 |
| First word after the question ends, p50 / p90 | **0.86 / 1.60 s** | 0.93 / 1.70 s |

Qwen first token 2.8 / 3.5 s and Gemini 4.1 s p50 are on different clocks (report only).

## Compared with earlier tests
- September (L20c, same app prompt): Live 62% vs app 75%. Today: 37% vs 87% overall. Reliability is much better (no 1011 errors
  vs September's bad hours), quality is not. Cross-day rates are not strictly comparable (grader drift), but the gap to the app
  widened inside today's single batch.

## What it means
- Live stays where it is: the easy-question router (first word under 1 s). Even there, 60% on our 20 easy items is below the
  text models; the pipeline's fuller answer replacing Live's line remains important.
- No case for Live answering medium/hard questions.

## Not shown
- In-app behaviour (STT, turn hold, router, fallback); real voices (clips are the flights' SAPI voice); one day of Live.
- The Gemini arm is the hedge's front model alone on recorded prompts (older app versions for holdout/scenario).
- Differences under ~9 of 106 items.
