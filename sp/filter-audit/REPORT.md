# Filter audit, 2026-12-15

**Verdict:** one filter has done nothing for months: the line filter (list markers, clarifying-question drops, preamble rewrite). It is a candidate for deletion. Every other filter still fires, or guards against a rare but bad case.

## Method
- **The chain**, in the order the spoken answer passes through it (WhatToAnswerLLM.ts:483-533, wt-llama):
  1. model-name strip
  2. cue block
  3. (answer guard, Qwen branch only)
  4. code fences and backticks
  5. line filter
  6. offers block
  7. spoken notation
  8. unknown markers
  9. 200-word cap
- **In-app counts:** every flight's verbal-diag.log and natively_debug.log in MAIN plus wt-llama, with lines deduped because the copies are cumulative (by-month.mjs).
- **Replay:** the shipped filters, bundled from wt-llama, run stage by stage over 3,394 saved raw model outputs from flight arms since 2026-10-01 (replay.mjs).
  - Calibration: each stage fired on its own known case, and the plain case fired nothing.
  - The replay reproduced the saved spoken text for 3,344 of 3,394 answers.

## Results since October

| Filter | In-app (2,475 answers) | Replay (3,394 raw) | Reading |
|---|---|---|---|
| Cue block | (not logged) | 2,654 (78%) | protocol parser; needed |
| Offers block | 30 offers-first warnings | 991 (29%) | protocol parser; needed |
| Code fences / backticks | 1 fence | 238 (7.0%), 0 fences | stray backticks are common; keep |
| Spoken notation | (not logged) | 104 (3.1%) | keep |
| Unknown markers | (not logged) | 5 (0.15%) | rare, about 25 lines; keep |
| 200-word cap | 0 cuts (125 in Sept) | 0 | runaway insurance (an answer once ran 11 min) |
| **Line filter** | **0** (Sept: 225 list, 1,623 drop, 1,798 rewrite) | **1** (a lab-only no-cues arm, preamble rewrite) | **dead since the prompt changes** |
| Answer guard (Qwen branch) | 194 pass, 0 natural trips (3 drill) | (not replayed) | 4 days old; too early to judge |

## Not covered
- Question-side gates (detector, dedup, turn machine, fragment hold) are outside this audit.
- Qwen4 is covered by in-app logs only (December); Qwen3 by 129 replays.
- A future model or prompt change could bring numbered lists back. The line filter fired 225 times in September on older prompts.
