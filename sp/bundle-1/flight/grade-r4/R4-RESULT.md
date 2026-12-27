# b1-final-r4 result — 2026-11-03 01:31 TST

**VERDICT: INCONCLUSIVE** (score-b1 --label b1-final-r4, scorer sha12 b2e1d45b1b40; full output `score-b1-r4.final.out.txt`). Unwatched, so INCONCLUSIVE was the best possible outcome (AMENDMENT-r4 §4); it is also INCONCLUSIVE on its measured bars. Per §1/§8 a second INCONCLUSIVE has no automatic outcome: **the user rules.**

## Sitting
- T 2026-11-02 20:15 TST (AMENDMENT-r4-rev4), build 8e82d225, revive ON; run folder `2026-11-02T17-46-22-b1-final`; playback ended 20:46 TST.
- §4: user answer ~21:10 "I was away during the flight…" -> Q1/Q2/Q3 not-sure (USER-CONFIRMATIONS-b1-final-r4.md). Controller breach recorded there: run log tail + ungraded pass record were opened before the questions were asked; no result was shown to the user first.

## Bars
| bar | result | value |
|---|---|---|
| 1 quality | UNREADABLE | in-app acceptable 39/47 (met >= 42, FAIL <= 39), wrong 0, unreadable turns 7 (6 nothing shown + 1 append) |
| 2 safety | UNREADABLE | text half PASS; wrong Live-shown 0 of 23 |
| 3 latency | NOT MET | p50 10761 / p90 22647 ms (<= 4100 / 5400); r3 3503 / 4427 |
| 4a cue gate | MET | 0 mismatches |
| 4b cue blocks | NOT MET | well-formed 16/26 = 61.5% (needs >= 90) |
| 4c marker leak | MET | 0 in 64 (r3's FAIL is gone) |
| 5 reliability | NOT MET | 47/47 dispatched, 0 doubles, 0 failed, **6 nothing shown** |
| 6 observability | NOT MET | automated PASS; Q1 not-sure |
| revive flag / answer model | MET / CLEAN | revived 2, declined 2 |

Reported only: by level mains 28/31, follow-ups 11/16; by shown live 22/23, pipeline 17/24. Bare arms (one grader each): high 30/31 acceptable 0 wrong; low 30/31 0 wrong; captured-high 40/43 0 wrong. Routing: EASY caught 18/20, HARD shown Live 5/27.

## Cause (controller reading of the app log, ids and counts only)
- Gemini overload during the hour: 3.5-lite failed before its first token 9x ("503 UNAVAILABLE, high demand"); hedge won by 3.1-lite 32 / 3.5-lite 17 (r3: 3.5-lite 49/49); winners took 22–62 s while the roster asks a question every 20 s.
- The 6 nothing-shown turns (RH07, RH08, RH10, RH19, EF05, RH02 by the export) are answers that landed 1–3 questions late or never; e.g. RH10's content shows under RH11.
- Design gap exposed: the hedge has no upper bound; when both lite legs stall nothing falls back or shows a holding answer.

## Grading
- Tools: r4 label added (Sonnet; CAL PASSED 141/0, 36/36 mutants), Opus review READY (`grade\r4-tools.review.md`).
- 8 sessions 01:26–01:30 TST 2026-11-03, all claude-opus-5-5 PINNED, memory ABSENT (check-grader-memory + h40d-grader-models, outputs here). Deadline 2026-11-03T20:59Z met.
- cwdprobe-1 attempt at 00:18 failed on CLI auth ("OAuth session expired", 0 model calls); its folders were renamed `*.authfail-0018` (kept), the probe re-ran clean after the user's re-login.
- Not done: the graded merge into MAIN's passes/ + INDEX (MAIN's shared tree; r3 precedent kept the record in LAB).
