# Muse Glimmer 1.5 30B (dense) vs Qwen4 GSQ Q2_K_XL - stage 1 (speed + fit), 2026-12-21

Setup: Q3_K_S (bartowski, sha256 OK), llama.cpp b13572; Meta recommended settings (temp 1.0, top_p 0.95, top_k 64, reasoning_effort low via chat_template_kwargs - template accepts it, low maps to 8).
Same harness (stage1.mjs, calibrated on Qwen4 run 2), same 15 b1 prompts, Broadcast eye contact ON, Chrome + same apps open.

| metric | Qwen4 (BEFORE / baseline) | Muse Q3_K_S | gate |
|---|---|---|---|
| first word p50 | 2,393 ms | 13,120 ms | - |
| first word p90 | 2,731 ms | 24,423 ms | <= 3,650 FAIL |
| decode median | 63 tok/s (60-65 all run) | 17 tok/s (26 -> 9, falling) | >= ~20 FAIL |
| prefill | 1,400-2,200 tok/s | 780 -> 337 tok/s | - |
| thinking at "low" | 0 | 7,982 chars total (~530/answer) | - |
| VRAM peak / free low | 14,145 / 2,031 MiB | 13,249 / 2,927 MiB | >= 500 PASS |
| commit delta / peak | +16,445 / 45,671 MB | +14,303 / 43,992 MB | - |
| errors / empty | 0 / 0 | 0 / 0 | - |

Verdict: STAGE 1 FAIL -> stage 2 (quality grading) not run. Keep Qwen4.
Robust to the slowdown: even request 1 (cold GPU, fastest) took 12.0 s to first word; prefill alone of a 5.1k-token prompt at 780 tok/s = 6.5 s, plus ~150 thinking tokens that "low" cannot switch off.
Unexplained: Muse decode fell steadily 26 -> 9 tok/s over 15 requests while Qwen4 stayed flat; likely thermal/power limit on the laptop GPU under a dense 30B (clocks not logged - not proven). Doesn't change the verdict.
Revisit only if: upstream llama.cpp speedups for Muse land (Meta: "do not expect optimal speed until upstream changes have landed") or an "off" reasoning mode appears.
Files: out/MUSE.json, out/MUSE.console.txt, out/MUSE.server.log; model DELETED 2026-12-21 at the user's request (sha256 kept in dl-1221muse/Q3_K_S.sha256 for a re-download).
