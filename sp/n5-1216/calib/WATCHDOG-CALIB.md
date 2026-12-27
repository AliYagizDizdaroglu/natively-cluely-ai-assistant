# Watchdog trigger calibration (item 3), 2026-12-16

Scripts (throwaway, counts only): `watchdog-calib.cjs` (spec condition), `watchdog-calib2.cjs` (with grace).
Inputs: every `natively_debug.log` under `electron/test/golden/interview60.runs/*` (66 runs with turn lines) + n4-1215 `drill` and `flight` logs. 68 logs total.
Replayed: a `[Main] turn: gate=.. live=0` dispatch line (supersede skipped: the next line is `dispatch: supersede`) while the router is connected
(`Live Mode status: connected`, off after `server goAway` until the next `connected`) counts as a detector-only question. Any Live report
(`toolCall names=handle_question`, `ignored fragment`, `kept follow-up`, `[Main] Live question (`) resets the count. 2 in a row fire. 120 s rate limit.
Healthy hours = the 15 `b1-final` runs with 47-49 of 49 Live reports, plus the n4 drill.

## Result 1: the spec condition FAILS the "0 fires in healthy hours" bar
- Known positive: 11-30 `b1-final` fires (3 times: 03:59:26 before the goAway, 04:05:26 and 04:07:28 after the 2nd goAway at 04:04:44). Passes.
- Healthy hours: 15 of 17 healthy runs fire (1-2 each). FAILS.
- Why: the dispatch line is logged at gate (1.2 s of quiet) and Live reports 1.4-2.6 s LATER, so EVERY healthy dispatch reads `live=0` at that moment.
  Measured lag, dispatch(live=0) to the next Live report: n=2400, p50 1744 ms, p90 2631 ms.
  One genuine single miss (an `ignored fragment`, an exact duplicate) followed by the next question's dispatch gives count 2 before that question's own report arrives. Example: 12-02 `b1-final` at 04:04:03.

## Change (within the spec's intent: "captions flow, no tool calls")
A detector-only question is counted only after a grace window with no Live report: `LIVE_WATCHDOG_GRACE_MS = 6000`.
`noteDetectorOnlyQuestion()` starts the window; a Live report inside it cancels all pending questions and resets the count; the question is counted when the window ends (router still connected).

## Result 2: with grace 6 s
| grace | healthy runs with fires (of 16: 15 final + drill) | 11-30 final |
|---|---|---|
| 3 s | 2 (10-13 final-r2, 10-23 final-r3) | 2 fires |
| 4 s | 0 | 2 fires (04:05:30, 04:07:32) |
| 6 s | 0 | 2 fires (04:05:32, 04:07:34), first 48 s after the 2nd goAway |
| 8 s | 0 | 2 fires |

6 s chosen: above p90 lag (2.6 s) with 2x margin over 3 s (which still fires in healthy hours), below the 20+ s question spacing so it never blocks the next question.
Both known answers pass at 6 s. Fire time in the 11-30 tail: 6 s after the 2nd consecutive miss (04:05:26).

## Not healthy hours (reported, not a failure of the bar)
32 of 68 logs fire at 6 s, nearly all `b1-smoke` / st25 / early runs where Live itself missed questions (41-44 of 49 reports; e.g. 12-04 smoke: two consecutive
questions with no report at 02:24:14 and 02:24:37, then Live recovered after a goAway). Those are real consecutive misses; the watchdog would reconnect fresh at most once per 120 s there.
Whether the fresh reconnect helps is unproven (R3-1). Exact-duplicate Live reports log nothing, so the count is an upper bound.
