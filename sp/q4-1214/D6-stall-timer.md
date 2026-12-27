# D6: Qwen stall-timer simulation (4 / 5 / 6 / 8 s) over recorded flight logs

Proposal only. Changing the timer (`QWEN_START_MS`, shipped 6000, env `NATIVELY_QWEN_START_MS`) is a behaviour change for the user to decide. Nothing was run, edited or launched; logs were read only.

## Verdict

- A shorter timer buys almost nothing on healthy and slow days, and costs many more Qwen requests. On the 223 natural rounds, 4 s starts Qwen on 66 (11.8 per 40-question hour) against 10 at 6 s (1.8). The first-word p50 stays 3.12 s at every setting, and p90 moves from 5.59 s to 5.26 s at 4 s only.
- The gain exists only when Gemini really stalls: each second off the timer is one second off the first word. Forced stalls (n=19): p50 8.5 s at 6 s, 7.5 s at 5 s, 6.5 s at 4 s, 10.5 s at 8 s.
- In every recorded natural start (10 of 10 across the runs), Gemini answered anyway, between 6.0 and 8.4 s. Qwen never won a natural round.
- If the user wants the stall benefit, 5 s is the middle: 7.9 starts per 40q hour, about 5 expected Qwen wins in 223 rounds, 1 s off every real stall. 4 s is not recommended on slow-Gemini days (19.6 to 28.6 starts per 40q hour in the two slowest runs). 8 s is not recommended: a real stall costs 2 s more and saves only 6 starts per 223 rounds.
- Not a quality verdict: a Qwen win replaces a Gemini answer with the Qwen4 backup, and no grading of that tradeoff is in this data.

## Table (natural rounds, n=223, 5 runs; Qwen first-word latency L = measured stall legs, n=19)

| Timer | Starts | Wasted starts (Gemini answered anyway) | Expected Qwen wins | First word p50 / p90 / p95 (s) | Mean first word (s) | Forced-stall first word p50 / p90 (s) | Qwen requests per 40q hour |
|---|---|---|---|---|---|---|---|
| no Qwen (baseline) | 0 | 0 | 0 | 3.12 / 5.59 / 5.95 | 3.587 | n/a | 0 |
| 4 s | 66 | 66 (of which about 16.6 would have won) | 16.6 | 3.12 / 5.26 / 5.64 | 3.519 | 6.5 / 6.7 | 11.8 |
| 5 s | 44 | 44 | 5.4 | 3.12 / 5.59 / 5.95 | 3.563 | 7.5 / 7.7 | 7.9 |
| 6 s (current) | 10 | 10 | 1.7 | 3.12 / 5.59 / 5.95 | 3.579 | 8.5 / 8.7 | 1.8 |
| 8 s | 4 | 4 | 0 | 3.12 / 5.59 / 5.95 | 3.587 | 10.5 / 10.7 | 0.7 |

Definitions:
- Starts: a Qwen leg starts when no Gemini token has arrived by the timer, so a round starts iff Gemini's first token G is later than the timer.
- Wasted start: a start whose round Gemini still answered; every logged start here is one. In the recorded data (timer 6 s) 10 of 10 were wasted.
- First word = min(G, timer + L), pooled over the 19 measured L values per round.
- Qwen wins are when timer + L < G. Expected gain per win is small: of the 16.6 expected wins at 4 s, 15.0 gain under 2 s; total saved 15.2 s over 223 rounds (0.07 s per round). At 5 s: 5.3 s saved; at 6 s: 1.7 s.
- Requests per 40q hour = starts / 223 x 40 (the cost model's hour). The harness runs about 138 answers per hour, 3.5x denser, so per harness hour multiply by 3.5. Both-failed starts (not timer-controlled) are not in these counts.

Per-run starts out of n rounds at 4 / 5 / 6 / 8 s (noise across runs):

| Run (natural rounds) | Gemini G p50 / p90 (s) | 4 s | 5 s | 6 s | 8 s |
|---|---|---|---|---|---|
| q4-1210, 12-13 (49) | 4.00 / 6.22 | 24 | 19 | 7 | 2 |
| b1-final, 12-04 (49) | 4.84 / 5.80 | 35 | 23 | 3 | 2 |
| f2-guard-b, 12-13 (49) | 2.83 / 3.71 | 4 | 1 | 0 | 0 |
| f2-guard-a, 12-13 (49) | 2.77 / 3.32 | 1 | 0 | 0 | 0 |
| f3-drill non-drilled rounds, 12-13 (27) | 2.78 / 3.93 | 2 | 1 | 0 | 0 |

Starts swing 0 to 71 percent of rounds at 4 s depending on how loaded Gemini is that day (the two slow runs are Gemini 503/overload days). The pooled rates above are dominated by those two runs; the three clean-day runs (125 rounds) give 7 starts at 4 s (2.2 per 40q hour) and 0 at 6 s.

## Sample size and noise

- 5 flight logs, 248 rounds, 25 drilled (forced Gemini failures, excluded from the natural table), 223 natural rounds.
- Only 2 runs have a stall count above 3 at 6 s (7 and 3 starts); there are 0 natural Qwen wins and 0 natural rounds with no Gemini token. Everything about "when Qwen would win" at 4/5 s is a simulation from G and L, not an observation.
- L: n=19 stall legs, p50 2.52 s, p90 2.71 s, range 1.02 to 3.80 s (all from one drill flight, one day, warm model). Two instant-failure legs: 2.2 and 2.5 s (the third, 4.64 s, was a cold first start). The 8.5 s "p50 after a stall" matches: 6.0 + 2.5.
- Count noise at 6 s is large (10 starts; Poisson +/- 3). The 4 s versus 6 s start difference (66 vs 10) is far outside that. First-word p50/p90 differences between timers are within the day-to-day spread (Gemini p50 ranges 2.8 to 4.8 s between runs).

## Calibration (timer 6 s versus recorded starts)

The simulation's rule (start iff Gemini's first token is later than the timer) reproduces the recorded stall starts exactly in every run with natural starts:

| Run | Known recorded stall starts | Reproduced at 6 s |
|---|---|---|
| q4-1210 (12-13) | 7 | 7 |
| b1-final (12-04) | 3 | 3 |
| f2-guard-a, f2-guard-b | 0, 0 | 0, 0 |
| f3-drill (natural rounds only) | 0 natural (19 recorded starts are all on drilled rounds, tagged by the Drill lines) | 0 |

Per-round check: in q4-1210 the 7 recorded starts coincide with the rounds where G is 6.02 to 8.39 s; the nearest non-start has G = 5.99 s (a 20 ms boundary, so the rule is sharp there). Starts are recorded at 6002 to 6015 ms (6827 ms in one b1-final round), so the timer itself fires on time.

## Method

- Script: `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\q4-1214\D6\stall-sim.mjs`; output: `...\D6\sim.json`, `sim.stdout.txt`.
- Source lines (natively_debug.log, relative ms from the round's start): `verbal hedge: front=` (round start), `qwen leg: start reason= round= ... at Nms`, `qwen leg: first token at Tms (leg Lms)`, `verbal hedge: won by M at Tms; other=`. G is T of a Gemini win. The `[Drill]` line is logged just before the round's `front=` line, which is how drilled rounds are separated.
- Runs: wt-llama `2026-12-13T09-54-50-q4-1210`, `2026-12-13T13-59-30-f3-drill`; wt-guard `2026-12-13T11-54-23-f2-guard`, `2026-12-13T16-56-38-f2-guard`; lab `sp\qsmall-1204\run\2026-12-04T03-22-53-b1-final`. A broad search found no other interview60 run logs with Qwen lines from 2026-11-30 on (the whole-turn worktree's own `interview60.runs` holds only September runs).

## Not shown

- Quality: whether a Qwen4 win in place of a Gemini answer that would have come 0.5 to 2 s later is better or worse for the user. At 4 s, 15 of the 16.6 expected wins gain under 2 s; the backup is not graded against Gemini here, so a shorter timer also changes which model answers more often.
- GPU cost beyond the request count: Qwen aborted mid-prompt, contention with the Broadcast/eye-contact load, and whether an aborted leg slows the next real stall start (cold or evicted cache). Requests per hour is a proxy only.
- Gemini timing is day-dependent; two of five runs are overload days (503s on the 3.5 front). A different Gemini day would shift every start count above. The 12-13 flights mixed Qwen3.8 (f2-guard) and Qwen4 (q4-1210, f3) in the app; Gemini timing does not depend on it, L does and is Qwen4 only.
- Simulation assumes L is independent of the start time and of prompt size per round (L was sampled uniformly from the 19 stall legs, not matched per question; legs with 5,000-token prompts were 2.5 to 3.8 s, 1,000-token ones 1.0 to 1.4 s).
- The earlier user ruling (lab fix-1130: 6 s over 1,497 logged answers) used a larger dataset; this one is smaller and Qwen4-only for L, and was not reconciled with it.
- Real stalls (Gemini hung, not just slow) were never observed naturally in these logs; the forced-stall column is a drill (Gemini failure injected), 19 rounds, one flight.
- The breaker stall mark (`QWEN_STALL_MS`, 10 s) is separate and not simulated; `describeQwenFallbackAtStartup` refuses a start later than it, so 8 s is allowed and 4/5/6 s are all below it.

