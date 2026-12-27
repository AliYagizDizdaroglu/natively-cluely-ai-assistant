# S5 answer-first / less wordy: RESULT (2026-10-20 23:45; plan rev 2a, sha 5e149d73…)

Grader: claude-opus-5-5, --setting-sources project,local; 6 sessions, all exit 0, PINNED, memory ABSENT
(launch records + check-grader-memory.mjs). Scorer: af/bench/score-af.mjs (score-bench integrity/join + bars-af).

## Pipeline C vs P1 (delete "3-5 spoken sentences. Cover the what, how, and why.") — FAIL
| Bar | C | P1 | Need | |
|---|---|---|---|---|
| B1 wrong | 1 | 0 (0 new) | 0 new, P1 <= C | PASS |
| B2 acceptable (of 42, reps) | 39/36/38 (37.67) | 41/41/39 (40.33) | >= C - 2 | PASS |
| B3 words p50 (pooled) | 55 | 54 | <= 46.75 | FAIL |
| B4 TTFT p50 | 28034 ms | 28400 ms | <= C + 300 | FAIL (+366) |
| G-L1b MP words | 66 | 60 (RH11 < 0.75x) | >= 59.4 pooled, each >= 0.75x | FAIL (RH11) |
| G-Q3 | | [] | <= 1 | PASS |
| G-C2 cue on no-cue ids | RH16 every rep | RH16 every rep | 0 in P1 | FAIL (baseline behaviour, same id in C) |
| G-ORD | | [] | none | PASS |

Reading (not a bar): the deleted line is not what makes answers long (55 -> 54 words). Quality moved up
(+2.67 acceptable, wrong 1 -> 0) but the noise floor is about +/-4. TTFT p50 ~28 s in BOTH arms vs ~2.7 s in the
spike: the Gemini API was degraded during the runs (17:50-20:10), so B4 measures noise; the registered rule still FAILs it.
RL (restating opener): UNCALIBRATED (cal-rl mutant recall 88.1% < 95%), not reported (ruling 23:10, before data).

## Live B0 vs L1 — VOID
af-L1 chain C18, RH14: Live ended its turn before the clip ended, 0 output -> incomplete chain -> scorer refuses
(plan 5). Not graded. B0 complete.

## Next (user's choice)
- Pipeline: the length driver is elsewhere (knowledge injection / prior turns, +55%; delivery examples). No second
  wording on this data (plan 5).
- Live: accept VOID, or a registered re-run of B0+L1 (~1 h Live + 2 grader sessions).
