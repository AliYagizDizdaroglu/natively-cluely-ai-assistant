# B1 Qwen shadow speed (Ollama qwen3.8-27b:ud-q3_k_xl, NATIVELY_QWEN_SHADOW=1)

Source: qwen-shadow.jsonl + natively_debug.log in each b1-final run folder (interview60.runs). Script: qwen-speed.cjs (same folder), output qwen-speed.json. No text printed.
Smoke runs (2026-11-19T11, 11-21T16, 11-21T21, 11-23T11, 11-24T11) have NO qwen records and 0 "qwen shadow" log lines: shadow was off there.
Shadow code: electron/llm/qwenShadow.ts. TTFT and total are measured from the hedge start t0 (not from the HTTP request), 60 s timeout, one call at a time (busy turns are skipped), num_ctx 16384, num_predict 1024, keep_alive 30m.

## Per run (ms)

| run | records | calls | fails | skipped(busy) | TTFT p50 | TTFT p90 | TTFT max | total p50 | total p90 | total max | 1st call TTFT |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 11-17 b1-final | 49 | 47 | 0 | 2 | 3109 | 3540 | 45107 | 6954 | 8784 | 49202 | 45107 |
| 11-19 b1-final | 50 | 48 | 0 | 2 | 3156 | 3567 | 38278 | 7150 | 9135 | 41314 | 38278 |
| 11-21 b1-final | 49 | 45 | 0 | 4 | 3111 | 3515 | 52827 | 6911 | 8785 | 55435 | 52827 |
| 11-22 b1-final | 49 | 48 | 0 | 1 | 3154 | 3602 | 21278 | 6830 | 8375 | 24832 | 21278 |
| 11-23 b1-final | 49 | 47 | 0 | 2 | 3067 | 3530 | 21089 | 6700 | 9124 | 28926 | 21089 |
| ALL (235 calls) | | 235 | 0 | 11 | 3127 | 3558 | 52827 | 6937 | 8784 | 55435 | |

Excluding each run's first call (cold model load): TTFT p50 3118, p90 3530, max 3731 (n=230). Per run, no-cold TTFT p90: 3518 / 3558 / 3512 / 3595 / 3516.

Errors: 0 failures, 0 timeouts, 0 "no token" records, 0 non-"stop" done reasons in every run. Log lines match the jsonl (ok/fail/skipped counts equal).

## In-app Gemini comparison
"verbal hedge: won by ... at Nms" lines in natively_debug.log (n=49 per run; same t0 clock as the Qwen TTFT; includes both 3.5-lite and 3.1-lite winners):

| run | Gemini won-at p50 | p90 | max |
|---|---|---|---|
| 11-17 | 3625 | 6535 | 7597 |
| 11-19 | 5115 | 13974 | 20308 |
| 11-21 | 2935 | 5952 | 13622 |
| 11-22 | 5326 | 6508 | 7135 |
| 11-23 | 3370 | 5853 | 8651 |

Qwen's TTFT is flat (p50 about 3.1 s) while Gemini swings with load (11-19 p90 14.0 s). Qwen p90 3.5 s beats Gemini p90 in every run.

## Warm-up/thermal
Prompt eval is the TTFT: promptTokens about 4.7k, promptMs p50 about 3.0 s per run (the first call has promptMs about 6.3 s, plus model load). Eval p50 88-97 tokens. First-15-min vs last-15-min TTFT p50 (windows overlap, see below): 3123/3116, 3153/3175, 3133/3109, 3150/3154, 3122/3060. No slowdown visible.

## Why the numbers can mislead
- Each run's FIRST call includes cold model load (21-53 s TTFT, the only values over 3.8 s). Overall p90 is unaffected (n=5 of 235), but the first answer of an interview would be slow unless Ollama is warmed first (qwen-warm.cjs exists in overnight-1111/qwen-shadow).
- The recorded spans are only about 20 min of wall time between first and last shadow call (47 calls), not 60. The "first 15 vs last 15 min" windows therefore overlap, so the thermal test is weak; a true hour-long heat soak is NOT shown. (Three-quarter-hour-plus thermal behavior unproven.)
- Skipped-busy turns (11 of 246) are not measured; a turn arriving while Qwen was still generating got no Qwen answer. Qwen total p50 about 6.9 s means overlapping turns are plausible; in 11-21 4 of 49 were skipped.
- Prompts are the replay harness's (same strings as the Gemini hedge legs), machine idle apart from the app; "quiet machine" assumption, no concurrent GPU load measured.
- Latency only. Quality, and 1 record with 996 eval tokens (11-21) and others over 300, show occasional runaway outputs (done_reason still "stop"; num_predict cap 1024).
- The Gemini figure is the hedge winner's time, not strictly the first streamed token.
- Parser calibration: debug-log line "qwen shadow: ttft=45107 total=49202 out=103" (11-17) matches the jsonl record (ttftMs 45107, totalMs 49202, evalTokens 103) and the script's run-1 max TTFT/total; line "ttft=3540 total=6370 out=72" matches the run's p90 TTFT 3540. Script counts equal log counts in all 5 runs.
