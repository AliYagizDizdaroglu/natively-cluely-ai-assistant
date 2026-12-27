# Brief: write the pre-registration for the Bonsai 2 vs Qwen head-to-head (bq-1204)

You are drafting a frozen pre-registration (PREREG.md) for an offline lab comparison. A separate reviewer will check it; then it is frozen before any run. Write it so an implementer can build the harness from it and a grader/controller can apply every rule mechanically.

## Read first
- natively-lab\sp\bq-1204\LEDGER.md (decisions + verified facts)
- natively-lab\sp\warm-1204\REPORT-1204.md and LEDGER.md (last night's results)
- natively-lab\sp\qsmall-1204\qsmall.mjs (the harness; skim the header, flags, the per-question record and checks)
- natively-lab\sp\qsmall-1204\grade\run-graders.cjs (how grading works: frozen grader prompt MAIN electron\test\golden\interview60.grader-prompt.md, one Opus grader per arm, classes good/weak/wrong = correctness2+on_topic2 / else / correctness0 or on_topic0)
- natively-lab\sp\warm-1204\spike-warm.mjs (early-read and Broadcast/camera load harness from last night)
Do NOT print captured prompts or answers anywhere; never read .env, credentials or token files.

## The decision this test serves
Should the app's local backup leg switch from Qwen3.8-27B UD-Q3_K_XL on Ollama to Ternary Bonsai 2 27B Q2_0 on llama.cpp? The user's bar: EQUAL IS ENOUGH — switch if Bonsai has no more wrong answers, quality within noise, and its first word fits the backup slot; the reason to switch is GPU memory (~8.7 vs 13.5 GB) and faster decode. Thinking OFF only (as the app runs). Vision out of scope (the app never sends screenshot questions to the local leg). A "switch" verdict means "worth building the llama.cpp leg + a smoke/flight", not an immediate swap.

## The app context the rules must respect
- Qwen is the backup leg of the verbal hedge: started 6 s after a question when Gemini stalls (or at once if both Gemini legs fail / breaker open); first-token limit 8,333 ms after its start. So what matters is its first word measured from its own request, and especially under the planned "early read" (the same exact request sent at hedge start with 1 token to generate, so the real request at 6 s is a cache hit). The early read is not built yet but is the planned design; measure both models WITH and WITHOUT it.
- Runtime facts: Ollama gives no partial prefix reuse for this hybrid model but an exact repeat is ~0.2-0.4 s; llama.cpp reused the system-prompt prefix for Bonsai (next question read only ~1.6k of 5.2k tokens -> ~2.3 s) but a full read is ~6.8 s at ~770 tok/s. Whether llama.cpp gives an exact-repeat cache hit like Ollama must be MEASURED (it is the key unknown for Bonsai with early read).
- Answers are spoken aloud from an overlay: length matters (budget check in the harness), cue block well-formedness matters, and the app filter chain is applied as in qsmall.mjs.
- Answer quality varies run to run by sampling (temp 0.7): same model, same prompts gave 35/7/1 and 42/1/0 of 43; the grader is stable (re-grades 35->35, 42->43). So single runs cannot separate the models; the design needs repeats and paired per-question comparison.

## What the user asked to measure ("everything important to us")
quality, speed, latency, and roles: question answering, reasoning, coding (+ follow-ups, which the app handles).

## Material available
- Captured app prompts (system + user exactly as the app sent them to Gemini) with metadata: 12-04 b1 flight (43: EASY main, HARD main, QF/AF follow-ups), h40d holdout (44, never tuned on), s50m scenario (39, mains + F follow-ups). Older runs (s50/h40) carry older system prompts; that is acceptable for a paired A/B (both models get the same bytes) but say so.
- No executable coding bench exists anymore; one may be specified (small: ~10-12 classic interview problems answered through the app's prompt the local leg would really receive for a typed coding question if such a path exists, else the verbal prompt; Python extracted and run against assertions). If the local leg can never receive a coding prompt that expects code, say the coding role is measured on the verbal coding/system-design questions already in the rosters (topic/route labels) and make the executable check informational only. Decide and justify.
- Broadcast eye contact + an ffmpeg camera reader (spike-warm.mjs) for a GPU-contention phase.
- Budget: one night (~6-7 h of GPU from when the machine is quiet; WoW must be closed — the harness waits for Wow.exe to exit), grading by Opus one arm-file at a time (~80 s each), API cost not a concern (local models; grading on the user's plan).

## What the pre-registration must contain
1. Arms, exact settings for each (both on the app's sampling: temp 0.7, top_p 0.8, top_k 20, presence 1.5, num_predict 1024, ctx 16384, batch 2048; Bonsai: llama.cpp b12854 flags from the LEDGER, reasoning_effort "none"), cooling rule (--cool-to 75 before each question), order (interleave/counterbalance the two models across blocks so time-of-night and heat do not favour one), number of repeats per set (justify from the noise: aim so that a real difference of ~3 good answers per 43 would be detectable, within the night's budget), model swap procedure (only one model on the GPU at a time; verify unload).
2. Metrics, each with its exact definition: per-question class (good/weak/wrong) per repeat; wrong count; per-category breakdown (easy / hard / follow-up / roster); first word cold (full read), first word in natural order (prefix reuse as the app would see it), first word after an early read (exact repeat) — for BOTH models; total answer time; decode tok/s; answer words + budget pass; cue/format check failures; garbage/language check; GPU memory (dedicated, and Ollama/llama.cpp reported); load time; GPU temperature; under Broadcast load: camera fps and first word.
3. The frozen decision rules: what makes the verdict SWITCH-WORTHY, KEEP QWEN, or INCONCLUSIVE. Use paired per-question comparison (e.g., sign test or a bootstrap over questions of the per-question good-rate difference across repeats) rather than raw totals; define "within noise" numerically BEFORE running; wrong answers: define how wrong counts compare across repeats (e.g., total wrong across all repeats, and whether any question is wrong in a majority of repeats). Speed bar: first word must fit the slot with margin (e.g., early-read p90 <= 1.5 s and cold p90 <= 8.3 s minus a stated margin) — choose and justify numbers from the app context. Also a "fails regardless" list (garbage output, language switching, runaway length, crash/hang).
4. Grading protocol: one Opus grader per arm-file, frozen grader prompt, --setting-sources project,local, one at a time; blind file naming (arm names must not reveal the model to the grader); a calibration re-grade of 2 files to confirm grader stability tonight.
5. Abort/void rules: WoW or another GPU user appears mid-run (detect and void affected block); a model fails to load; thermal runaway; quota of time (stop-at) — what is reported if the night ends early.
6. What the result will NOT show (residual risks).
Keep it tight: tables and rules, no prose padding. Save to natively-lab\sp\bq-1204\PREREG.md and reply with a ≤15-line summary of the design and its numbers.
