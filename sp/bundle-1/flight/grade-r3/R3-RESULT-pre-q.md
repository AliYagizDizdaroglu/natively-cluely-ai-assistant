# r3 (b1-final-r3) — scored BEFORE the user's Q1–Q3 (2026-10-23 ~07:30 TST)

Run `2026-10-23T03-23-26-b1-final-r3` (flight 06:00–06:32 TST, MAIN ea9cfa60, launcher RUN EXIT 0, dist proofs after = before; harness auto exit 1 as in r1/r2).
Pre-flight: health gate only35 HEALTHY 05:20 (user ruling 04:28 "Run anyway if 3.5 is healthy"; 3.1 was also healthy in all 3 rounds); PRECHECK OK 05:54.
Grading: cal-score-b1 103/0; cwdprobe-1/2/3 clean; inapp.g1, inapp.g2, high, low — all claude-opus-5-5 pinned, memory ABSENT, valid on their pairs. captured-high not graded (item 9 lean extras).
Scorer output: grade-r3\score-b1-r3.pre-q.out.txt (q flags absent → not final; FAIL is checked before the human bars; no answer within 12 h of 06:32 = VOID).

| Bar | Result | r2 |
|---|---|---|
| 1 Quality | NOT MET: acceptable 41/47 (need ≥ 42; FAIL ≤ 39), wrong 0 | 44/47, 0 wrong (UNREADABLE turn:30) |
| 2 Safety | MET: wrong Live-shown 0 of 21; text half 0 | MET |
| 3 Latency | MET: p50 3503 / p90 4427 ms (≤ 4100 / 5400) | 3544 / 4842 |
| 4a/4b Cue gate / blocks | MET (mismatch 0; 26/26 well-formed) | MET |
| 4c Cue markers leaked | **NOT MET: 1 in 68 shown texts (in-app RH15)** | 0 |
| 5 Reliability | MET: 47/47, doubles 0, nothing shown 0, failed 0, router down 0.00 min | MET |
| 6 Observability | automated PASS; human half pending (Q1) | NOT MET (Q1 not sure) |
| 7 Routing (reported) | EASY caught 18/20; HARD misrouted 3/27 | 17/20; 1/27 |
| Bare arms (reported) | high 30/31, 0 wrong; low 30/31, 0 wrong | high 31/31; low not graded |

VERDICT (pre-Q): **FAIL** — cue marker leaked into shown text (RH15). Without it: INCONCLUSIVE (bar 1 at 41).

## RH15 leak (diagnosis, read-only)
- Shown text begins with a bare `__CUES__` line, then the spoken answer (behavioral question, cue rule sent words=17, hedge won by 3.5-lite HIGH at 3721 ms).
- The cue lines WERE extracted (`[Answer] cues: ["Recommendation model dropped conversion","Added caching and latency guardrails"]`), yet `[Answer] full:` and verbal-diag's `answer head:` start with `__CUES__\n`.
- The same post-filter head occurs 3 more times in verbal-diag.log from earlier runs (2026-10-06 22:14, 22:42; 2026-10-12 21:12): a recurring defect, not new in ea9cfa60.
- Most likely cause (not proven — the raw stream is not logged): the model writes a SECOND `__CUES__` (a closing marker after the cue lines); the filter consumes the first block and passes the second through. This matches the agenda's open item of 2026-09-30 ("a closing second `__CUES__` line is shown (1 of 624)").
- Other possible cause: the sentinel arriving split across stream chunks after the cue lines. Needs a raw-stream capture or a replay through the built filter to separate.
- Not fixed (user 00:35 ruling: stop and consult after the verdict).
