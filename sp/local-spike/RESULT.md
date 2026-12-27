# Local-model spike — 2026-11-03 03:00–04:05 TST (throwaway; lab only)

Question: can a local Ollama model stand in for gemini flash-lite in the verbal answer path? Method: r4's 43 captured app prompts (system ~17k chars + user ~5k chars, ~5.5k tokens) replayed byte for byte through Ollama 0.40.13 on the RTX 3080 Laptop (16 GB, all layers on GPU), think=false, temperature 0.4, num_ctx 16384; the app's shipped filter chain and golden checks (`local-spike.mjs`); one pinned claude-opus-5-5 grader per arm, flights' dispatch text + frozen grader prompt, memory ABSENT (`grade-arm.sh`). Baseline: r4's captured-high arm (3.5-lite HIGH, same prompts, one Opus grader).

| | LFM3-Omni-2B q8_0 | Spark-X2.6-4B q8_0 | 3.5-lite HIGH (cloud) |
|---|---|---|---|
| acceptable / weak / wrong | **3 / 5 / 35** | **22 / 16 / 5** | **40 / 3 / 0** |
| TTFT p50 / p90 | 0.49 / 0.51 s | 1.10 / 3.45 s | 3.1 / 4.0 s |
| total p50 / p90 | 0.94 / 1.36 s | 3.46 / 5.96 s | — |
| within word budget | 29/43 | 37/43 | 38/43 |
| cue blocks present / well-formed | 3 / 0 | 12 / 12 | 21 / 20 |
| cold start (load + first answer) | 20 s | 122 s | — |

Verdict: **neither is usable**, as main answerer or as fallback leg.
- LFM answers an EARLIER question from the transcript block in most items (grader: "answers KEDA autoscaling instead of data drift", "repeats the design answer", ...): it does not track which question is current in our long context. 35 wrong.
- Spark is on-question but 5 wrong + 16 weak (factual slips, generic answers missing sub-parts).

## Second look (04:15–05:05, user asked "is there a chance we misused them")
Plumbing checks: both models obey a system instruction (BANANA probe), prompts arrive whole (5.3–5.9k tokens), all layers on GPU, LFM renders through Ollama's `lfm3-omni` renderer (its `{{ .Prompt }}` template is unused).
| arm | acceptable / weak / wrong | TTFT p50 / p90 |
|---|---|---|
| Spark think=false (first run) | 22 / 16 / 5 of 43 | 1.1 / 3.5 s |
| **Spark think=low** | **29 / 11 / 1 of 41** (2 empty: thinking used the 4096-token budget) | **30 / 55 s** (max 123 s) |
| LFM temp 0.4 (first run) | 3 / 5 / 35 of 43 | 0.49 / 0.51 s |
| **LFM temp 0 + current question restated before YOUR RESPONSE** | **16 / 13 / 14 of 43** | 0.62 / 0.69 s |
| 3.5-lite HIGH (baseline) | 40 / 3 / 0 of 43 | 3.1 / 4.0 s |
The restatement quotes the last `[INTERVIEWER]:` line (calibrated: found 43/43, word overlap with the roster question median 1.00). Graders pinned claude-opus-5-5, memory ABSENT (2 of 2).
Reading: the first run understated both (thinking off; Gemini-shaped prompt), but neither closes the gap: Spark with thinking is near-usable in quality yet 10x too slow; LFM's question tracking improves a lot (35 -> 14 wrong) yet still answers earlier questions and makes factual errors. Conclusion unchanged.

## Officials' settings (05:15–05:35)
Spark with its README settings: think=high (template default), temperature 1.0, top_p 0.95, top_k off, num_predict 32768 (num_ctx 40960), 100% GPU. 42/43 answered (RE13: connection failed, not a model answer). TTFT p50 20.6 s / p90 36.4 s (max 86.6 s). Graded **28 acceptable / 8 weak / 6 wrong of 42** (pinned claude-opus-5-5, memory ABSENT). Wrong examples: readiness failure "restarts the container"; batch transform for a 2 s SLA; creating a resource "is idempotent". Not better than think=low (29/11/1 of 41): within one-grader noise on acceptable, more wrong. LFM's recommended config (greedy, reasoning off) was the second-look arm. Conclusion final: neither model, at any tested setting, matches 3.5-lite (40/3/0) at usable latency.

Not covered: q4 / bf16 quants; the text-only LFM3-1.7B; a shorter prompt (no transcript block) that might fix LFM's question confusion; GPU contention with the running app; grader noise (one grader per arm, ±2).

Side effect (fixed): the judge's --verdicts merge on the lab copy re-wrote MAIN's passes/2026-11-02T17-46-22-b1-final.md + INDEX.md from the lab folder; both were regenerated from MAIN's own run folder (0 spike rows left, 939 lines, 6 undelivered as before).

## Qwen3.8-27B (2026-11-03): Q3 and IQ4_XS, the user's "highest reasoning that fits" pick

Unsloth GGUF (UD-Q3_K_XL 13.15 GB, UD-IQ4_XS 14.25 GB; sha256-verified), Ollama 0.40.13 with the library's renderer qwen3.8 / parser qwen3.5 and official sampling (temp 1, top_k 20, top_p 0.95). Both 100% GPU (13.8 / 14.9 of 16 GiB). Same 43 r4 prompts, app filter chain, one pinned Opus grader per arm.

| arm | acc / weak / wrong | TTFT p50 / p90 | total p50 | words |
|---|---|---|---|---|
| Q3 think off | 33 / 8 / 2 | 10.0 / 10.7 s | 15.8 s | 68 |
| Q3 think low | 38 / 5 / 0 | 24.3 / 63.5 s | 33.8 s | 75 |
| IQ4_XS think off | 35 / 6 / 2 | 11.7 / 13.0 s | 18.7 s | 67 |
| IQ4_XS think low | 37 / 5 / 1 | 25.1 / 60.1 s | 32.9 s | 73 |
| Haiku 5.5 medium (cloud) | 37 / 6 / 0 | 3.1 / 5.2 s | 3.6 s | 64 |
| 3.5-lite HIGH (cloud, baseline) | 40 / 3 / 0 | 3.1 s | - | 57 |

Verdict: not usable live. Quality with low thinking is close to the cloud models, but the first word is 24-25 s p50. Even with thinking off it is 10-12 s, because the hybrid architecture re-reads the whole ~5k-token prompt each call (no prefix reuse seen; ~500-830 tok/s prompt read on the RTX 3080 Laptop). IQ4_XS buys about +2 acceptable at thinking off, and is slower. Wrong answers: Q3-off RH19, RE18; IQ4-off RE05, RH13; IQ4-low RE05 (answered a different question). Possible fit only for offline/non-live use.

## Groq qwen/qwen3.8-27b, free tier, reasoning_effort low (2026-11-03 23:0x - 11-04 03:2x)
groq-spike.mjs: r4's 43 captured prompts byte for byte, app filter chain, 70 s pacing. 35/43 answered before the free tier's 200K tokens/day stopped it (RH16 onward). TTFT p50 1272 / p90 2220 ms (total p50 1493 ms); words median 71 (max 200); budget 17/35; cues present 17/35, wellformed 11/35. One pinned Opus grader (claude-opus-5-5, memory ABSENT): **27 / 8 / 0 of 35**. Same 35 ids: 3.5-lite HIGH 32/3/0, Haiku adaptive/medium 29/6/0, local Q3 think-low 31/4/0, IQ4 think-low 29/5/1 (same-ids.cjs; calibrated: 3.5-lite all 43 = 40/3/0 as recorded). RE15 shown answer carried a leaked </think> tag and a duplicated answer. Free-tier limits (7K input tokens/min ~ 1 answer/min, ~36 answers/day) rule it out for an interview hour; paid tier would remove them. Fastest model tested, but weaker and over-long; the format (budget, cues) would need prompt work.

## Qwen fair settings (2026-11-04 05:30-06:03): non-thinking, temp 0.7 top_p 0.8 top_k 20 presence 1.5, num_batch 2048
One pinned Opus grader each (claude-opus-5-5, memory ABSENT), all 43 prompts:

| arm | acc / weak / wrong | TTFT p50 / p90 | words median | budget |
|---|---|---|---|---|
| **Q3 fair** | **37 / 6 / 0** | 3.7 / 4.4 s | 62 | 32/43 |
| Q3 fair + restate | 35 / 8 / 0 | 4.4 / 4.8 s | 63 | 27/43 |
| IQ4 fair | 34 / 6 / 3 (RE05, RH13, RE14) | 4.6 / 5.2 s | 59 | 33/43 |
| IQ4 fair + restate | 38 / 4 / 1 (RH07) | 4.7 / 5.3 s | 60 | 32/43 |
| Q3 off, thinking sampling (yesterday) | 33 / 8 / 2 | 10.0 / 10.7 s | 68 | 26/43 |
| 3.5-lite HIGH (cloud baseline) | 40 / 3 / 0 | 3.1 / 4.0 s | 57 | 38/43 |

Reading: fair sampling + batch 2048 cut TTFT ~10 s -> ~4 s and lifted Q3 to 37/6/0 (0 wrong), within ~3 acceptable of 3.5-lite, at ~0.6 s slower first word. Restate does not help consistently (Q3 -2, IQ4 +4; one grader each, noise floor ~+-4). IQ4 is not better than Q3 and has wrong answers in both arms. Best local candidate: Q3 UD-Q3_K_XL fair, no restate - a plausible OFFLINE fallback leg, not a replacement (still below the cloud on quality and budget). Not tested: under the app's real load (STT + Electron on the same GPU), the thermal state during a full hour, thinking low with fair batch settings.

## Thinking-mode probes (2026-11-11, Q3 UD-Q3_K_XL, r6's 43 prompts, Ollama 0.40.13, RTX 3080 Laptop)
Bar frozen before data (AGENDA 2026-11-11 15:40): adopt a thinking arm only if >= +2 acceptable vs off, 0 wrong, first-word p90 <= 6 s.
- think-budget-probe: our own budget works (abort thought at N, re-send with Qwen's closing line + </think>; phase 2 reuses the cache: 5346 tok in 657 ms). Ollama think "low" is not a reliable level (51-143 thought tokens vs 111-363 for true) and its different rendering misses the prompt cache (10 s re-read).
- Thermal: 23.6 tok/s at ~70 C -> ~10 tok/s at 88 C (clocks 375-1035 MHz). All arms below ran cooled to <= 75 C before each question (--cool-to).
- prefix-probe + server.log: context checkpoints already restore ~3,340 tokens across questions; each question reads ~2,000 new tokens at ~750 tok/s = the 2.5-3 s first-word floor. Only 22/43 system prompts identical (cue gate).
- Arms (cooled): off (0.7/0.8/20/presence 1.5) first word p50/p90 3.1/3.5 s, budget 27/43, cues wellformed 21/43; budget 64 (1.0/0.95/20) 6.2/6.6 s, budget 8/43, cues 15/43; budget 192: 12.6/13.5 s, budget 10/43, cues 14/43. Both thinking arms FAIL the frozen speed bar before grading; not graded (saves Opus usage for the A8 replay; answers kept in answers/).
- MTP (mtp-probe.mjs): the GGUF carries Qwen's MTP head; options.draft_num_predict 2/3 activates it (draft-mtp, acceptance 58-72%, mean len 2.4-2.75) but decode SLOWS 25 -> 15-17 tok/s (hybrid-model checkpoint save/restore per draft). Greedy text identical on RE01, one token different on RH01. Closed.
- Not available: no Qwen3.8 MoE fits 16 GB (3.8 = dense 27B + a ~2.4T MoE); Qwen3.6-35B-A3B would need llama.cpp + IQ3, untested.
Verdict: thinking OFF stays the local default (fair non-thinking sampling, num_batch 2048, no MTP). Speed is bound by heat and the ~2k-token per-question prompt read, not by settings left to tune in Ollama.
- Throttle proof (throttle-probe.mjs, 8 back-to-back 300-400-token generations, nvidia-smi every 1 s DURING generation, 403 busy samples): the driver's sw_thermal_slowdown flag is Active in 193/193 samples at >= 88 C and 0/180 below 85 C; power cap 3/403, hw slowdown 1, power brake 0. Over the 8 requests SM clock median 1320 -> 540 MHz and decode 22.7 -> 11.9 tok/s. So the slow-down is THERMAL (software thermal slowdown at ~88 C), not the power limit. (First read of the flags was wrong: a regex matched "Not Active"; fixed to an exact match and re-read from the saved CSV.)
- Graded (one pinned claude-opus-5-5 grader per arm, memory ABSENT, in-app grader questions; compare-think.cjs): off-cool 35/5/3 (wrong RH01,RH19,RH13), budget-64 35/8/0, think "low" (official reasoning effort, official thinking sampling 1.0/0.95/20/presence 0, cooled) 39/4/0; r6 off (11-08, same settings) 38/5/0. Off vs off = 3 acceptable / 3 wrong of sampling noise, so low's +4 vs today (+1 vs r6) is not proven beyond noise with one grader.
- Low speed (cooled): first word p50 10.4 s, p90 31.4 s, max 72.4 s (thinking length unbounded); budget 15/43, cues wellformed 17/43.
- Official card (huggingface.co/Qwen/Qwen3.8-27B): our sampling matches both modes; reasoning_effort xhigh(default)/medium/low; reasoning up to 262k tokens; capped budgets are not an official mode.
Recommendation: LIVE answers keep thinking OFF. think "low" is the best-quality local setting for anything that can wait (~10 s median, tail up to ~1 min), e.g. typed questions or post-interview review; to adopt it anywhere, confirm the gain with 2 more graders first.
