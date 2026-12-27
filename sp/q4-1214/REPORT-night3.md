# Night 3 (q4-1214) report: Qwen4 prompt reuse

**Verdict: the cause of Qwen4's slow start is found and the fix is built (commit c3da9218 on `feat/local-llama-answer-guard`), but it does not pass its pre-registered rules yet.** It speeds up the stall case by ~1.1 s in the app. Two things remain: the redirect round still misses the cache, and a small quality question is open (the 3-vs-1 wrong count). Nothing has been merged or pushed.

## What I found
- **The checkpoint idea was wrong.** `--checkpoint-min-step` 512 or 1024 gave the same numbers as the default (median 2.14 / 2.20 / 2.18 s; cache hits identical row by row).
- **The real cause:** the cue rule (972 characters) sits in the system message for some questions only. The hybrid model can resume its cache only from the end of the system message, so whenever the rule toggles, the whole ~5,000-token prompt is read again. This explains 6 of 6 misses in the lab and 23 of 23 legs in the flight.

## BEFORE → AFTER
| Measure | Before | After | Rule | Result |
|---|---|---|---|---|
| Lab: median prompt read (12 F3 pairs) | 2,135 ms | **883 ms** | ≥1 s saved | PASS |
| Lab: cache hits | 6/12 | **12/12** | — | — |
| Lab: cue format (46 answers each) | block first 46, 0 leaks | 46, 0 leaks | unchanged | PASS |
| Flight: Qwen first word, stall (21 legs) | 8,532 ms | **7,396 ms** | ≥1 s faster | PASS |
| Flight: Qwen first word, instant failure (3 legs) | 2,459 ms | 2,366 ms | ≥1 s faster | FAIL (redirect round, below) |
| Flight: tokens read per answer (median) | 5,033 | **1,856** | ≤ half | PASS |
| Flight: Qwen answers graded acceptable (2 graders) | 12/0/0 · 11/1/0 | 9/3/0 · 8/4/0 | within ±2 | FAIL |
| Lab A8: paired quality, 23 items × 3 samples, blind Opus | 57/11/1 | 59/7/3 | acceptable within noise and 0 more wrong | NOT A PASS (wrong 3 vs 1) |
| Flight: empty answers / leaks / in-app totals | 0 / 0 / 42/5/0 · 40/7/0 | 0 / 0 / 42/5/0 · 40/7/0 | — | same |

**My reading:** the flight's 3-answer drop is not confirmed by the lab (acceptable answers went 57 → 59). The extra wrongs, 3 against 1, are too few to call. One of them (RH05) is the known pattern where offers placed before the answer swallow it.

## Open (your decisions)
1. **c3da9218:** keep it for now, or test further. My proposal: a second paired lab run with fresh samples (~30 min, no flight) to settle the wrong count before any merge.
2. **I1, the redirect round:** the technical route's system message carries a ~110-character identity header that the redirect and behavioral routes lack. In the simulation, moving it too cuts misses from 8 to 1 of 23. It is not built, because it waits on point 1 (analysis in I1-analysis.md).
3. **Early read:** the ceiling is a 0.2 s prompt read. This is a separate behaviour change.
4. **Stall timer** (D6): keep 6 s, or 5 s (−1 s on real stalls, +6 Qwen requests per hour).
5. **Merges** (D7): the guard, the connective-question gate and the scoring-check fix merge cleanly (2,808 tests pass). The router length guard conflicts only in 2 record files.

## Incidents
- **F5 void:** claude-mem's worker held 14 GB of commit, so the app refused to start Qwen. claude-mem was disabled on your word; commit went from 42.6 to 28.7 GB. A commit check is now in my pre-flight list.
- **Re-fly refused once:** the first flight's records weren't committed (launcher exit 13). Fixed by committing them; "commit records after every flight" is now on the checklist.
- **Gemini quota:** 3.5-lite resets at 11:00 TR in winter, not 10:00.
- **Flights used today:** 2 of 3 (F5 void, F5b).

## Not shown
- Each answer was graded once, so grader noise wasn't measured.
- A8 ran in the lab, outside the in-app pipeline (speech-to-text, routing, hedging).
- I1 is a simulation only.
- RAM and VRAM during F5b weren't sampled by mem-sampler; the app's own probe passed.
- claude-mem's growth over time is unmeasured (agenda item added).

Files: LEDGER.md (every decision with its reason), phaseA/out, A8/, grade-f5b/, I1-analysis.md, D6-stall-timer.md, D7-trial-merge.md.
