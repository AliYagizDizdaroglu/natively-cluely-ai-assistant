# Qwen4 reset-day work (q4-1207, 2026-12-07): quality graded, stall probed, Ollama + app NOT touched

**Verdict: STOPPED after grading by the rule set before grading ("clearly worse = acceptable gap > noise, OR more wrong answers").
Qwen4 is level with Qwen3.8 on acceptable answers but gave twice the wrong answers (12 vs 6 over 2 runs), mostly on follow-ups.
So the Ollama upgrade and the in-app test were skipped - your call whether to continue.** The after-load stall did not reproduce in
57 fresh loads (max first word 5.7 s); its 6 Dec cause stays unknown.

## 1. Quality (one blind Opus batch, 15 files, same 126 questions; 2 runs per Qwen, 1 recorded 3.5-lite)
| | Qwen4 IQ2_XS (r1 / r3) | Qwen3.8 Q3 (r1 / r3) | 3.5-lite HIGH (app) |
|---|---|---|---|
| Acceptable /126 | 86 / 93 (mean **89.5**) | 88 / 82 (mean **85.0**) | **97** |
| Wrong | 9 / 3 = **12** | 1 / 5 = **6** | **0** |
| Weak | 31 / 30 | 37 / 39 | 28 (+1 hole) |
- Acceptable: Qwen4 +4.5, inside the run-to-run noise (7 and 6) -> level, not better.
- Wrong: 8 of Qwen4's 12 are follow-up questions (R04F wrong in both runs - the only repeat; R09F, R11F, S1Q04F, S1Q06F, S1Q10F,
  S2Q09F) vs 2 of Qwen3.8's 6. Follow-ups carry the earlier question and answer in the prompt - a plausible weak spot for a 2-bit model,
  unproven. 12 vs 6 overlaps between runs (Qwen4 r3 3 < Qwen3.8 r3 5) - not statistically clear, but it is what the rule says.
- By roster: holdout (h40d) Qwen4 30.5 vs 26.5, interview (b1) 38.5 vs 36.5, scenario (s50m) 20.5 vs 22.0.

## 2. After-load stall probe (llama.cpp, 4 runs, 57 loads, ~180 requests)
| Run | Conditions | First real question after load |
|---|---|---|
| 1-2 | idle machine; default / load-all / lock / full-prompt warm-up / table forced resident | 2.5-3.7 s (forced resident 5.2-5.7 s) |
| 3 | + Qwen3.8 loaded/unloaded via Ollama before each load, Broadcast running | 3.4-3.8 s |
| 4 | + 45 GB of other files read to push the model out of cache | 3.4-3.9 s (eviction did not work: loads stayed 14-15 s) |
- The 9.8-20.4 s stall of 6 Dec did NOT come back. Its loads took 41-112 s (today 7-15 s), so the model was probably read from a cold
  disk cache then (fresh boot / other disk activity) - not reproducible without a reboot. Unproven.
- Useful findings: the first long question after a load costs +0.25 s (idle) to +1 s (after another model); a warm-up with a FULL-length
  app question removes it, the current "Say OK" warm-up does not. b13016 renamed flags: no --no-mmap/--mlock (use -lm none / -lm mmap+mlock).
  "-lm none" loads fastest (7.4 s) and keeps the 11 GB table out of the process (12 GB RAM stays free) at the same speed.

## 3-4. Ollama upgrade + in-app smoke: SKIPPED (stop rule). Ollama 0.40.18, the app and Qwen3.8 are untouched.

## Not shown
- Whether the extra wrong answers are real or noise (2 runs each; would need more runs or a follow-up-only check).
- The 6 Dec stall's cause (needs a cold boot test); speed inside the app; through Ollama.
- 3.5-lite is a recorded reference arm (older app versions for 2 rosters), not a same-day pair.
