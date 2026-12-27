# q4-1209 — pick the offline backup model (design brief, controller-written 2026-12-09)

Goal: decide tonight which local model is Natively's offline/backup answerer: Qwen3.8-27B Q3 (Ollama, current backup)
or a Qwen4-35B-A3B GSQ-RCO build (llama.cpp b13016). Model-picking only: NO app change, no MAIN change, no merge, no push.
The user approved this plan in chat on 2026-12-08/09 (answers: PC free from prep-done on; Chrome + the Natively app are LEFT OPEN
by the user overnight (we never start/close apps); no deadline).

## Evidence carried in (do not re-derive)
- 7 Dec lab batch (Opus graders): full 126 x2 acceptable Qwen3.8 85.0 mean / 6 wrong; Qwen4 IQ2_XS 89.5 / 12 wrong; GEM (3.5-lite) 97 / 0.
- 8 Dec fu check (fu/PREREG.md): 4 runs x 31 follow-ups: Qwen4 IQ2_XS 79/124 acc, 4 wrong; Qwen3.8 78/124, 1 wrong.
- 8 Dec GSQ Q2_K_XL (gsq/PREREG-gsq.md + PREREG-gsq-amend1.md rev1): gate0 PASS peak 14,430 MiB (limit 15,360 with Broadcast eye
  contact); fu 88/124 acc, 4 wrong; full acc 91 + 91, wrong 3 + 5 = 8; ONE empty spoken answer (R20 run 2: offers+cues only) -> rule
  (d) FAIL -> "not a candidate". First word p50 838 / p90 2,378 ms; 71 tok/s. RAM: llama-server working set 14-15.5 GB, available
  RAM 0.6-3.7 GB during runs (idle ~15.1 GB), page reads 300-8,400/s (q4-1207/night/out/ramlog.csv).
- GSQ IQ3_XXS gate0 FAIL by 116 MiB (peak 15,476) at -ub 1024; card recovery 100.2% vs Q2_K_XL 96.0%.
- 7 Dec stall probe (q4-1207/stall/SUMMARY.md, Qwen4 IQ2_XS): `-lm none` -> llama-server WS 891 MB, ~13 GB RAM stayed free, same
  speed, load 7.4 s; default mmap -> free RAM fell to 0.5-2 GB after the first request. `-lzm off` = table resident = worse.
- Research 12-08: model card / Unsloth / ISTA: keep the n-gram table lazy on SSD (default -lzm auto, lazy > 4 GiB); our sampling
  already equals the official non-thinking settings (temp 0.7, top_p 0.8, top_k 20, min_p 0, presence 1.5, thinking off).
  llama.cpp #28355: an evicted mmap'd table drops prefill ~2400 -> 1000 tok/s. `--cache-ram 24576` was inherited from 12-04 (default 8192).
- Ollama sampling note (fu/REVIEW.md): whether Ollama honours presence_penalty is unproven.

## Steps (night, unattended, one orchestrator, rerun-safe markers like q4-1207/night-q2/night.mjs)
S0 preflight: Broadcast running with eye contact ON (camera reader as in night-q2), Ollama serve up, no foreign llama-server on our
   port, disk >= 10 GB free, record baseline GPU MiB, available RAM MB, top-10 processes by working set (names + MB only).
S1 RAM test on GSQ Q2_K_XL, three fresh loads in order R0, R1, R2:
   R0 = night-q2 flags as flown (-ngl 99 -c 16384 -fa on -b 2048 -ub 1024 -np 1 --cache-ram 24576 --jinja)
   R1 = R0 + `-lm none`
   R2 = R1 with `--cache-ram 2048`
   Each: load time, then the same fixed 20 prompts (from the recorded b1/b10 full prompts; ids fixed in the PREREG), streamed;
   per request: first-word ms, gen tok/s, ok/empty; sampled every 2 s: system available MB, llama-server working set + private MB,
   page reads/s. Selection rule (writer to calibrate + freeze): lowest RAM cost among configs that pass no-regression vs R0
   (all 20 ok; first-word p50 within +15% (+100 ms floor) of R0; mean tok/s >= 95% of R0; load <= 60 s). None pass -> R0 kept and the
   RAM concern is reported open. Output: chosen flags F*.
S2 fit gates WITH F* (the apps the user left open also hold VRAM, so re-check both):
   G2 = Q2_K_XL -ub 1024; G3 = IQ3_XXS -ub 512. Gate-0 logic of night-q2 (10 requests, peak <= 15,360 MiB with eye contact on,
   on-GPU load check, sampler-incomplete = INCONCLUSIVE with one retry). An arm that fails its gate is excluded (reported).
   If G2 fails AND G3 fails -> no GSQ arm; still run nothing more; report.
S3 comparison: arms Q38 (Ollama qwen3.8-27b:ud-q3_k_xl, existing options), G2, G3 (those that passed S2).
   Per arm: fu 4 runs x 31 follow-ups + full 126 x 2 (same rosters/prompts as 7-8 Dec). Arm order interleaved to spread time-of-night
   effects (e.g. block order A B C C B A over runs); only one model resident at a time (unload Ollama / stop llama-server between).
   Empty-answer guard IN THE HARNESS, identical for all arms: if an answer's spoken text is empty by the tally-(d) definition used on
   8 Dec, retry once (same prompt, next seed), keep both, grade the retry, count guard fires per arm.
S4 blind export -> ONE grading batch: all arms' answers mixed and shuffled into grader files (no arm/model names), Opus graders,
   one at a time, `--setting-sources project,local`, grader model pinned and named in the record (same verdict schema as 8 Dec).
S5 tally + report.

## Decision rules (writer: calibrate against the carried-in numbers and freeze BEFORE any run)
Primary = wrong answers (a backup that says something false is worse than a weaker one). Proposed shape:
- GSQ arm eligible: fits (S2), all runs complete, 0 empty answers AFTER the guard, guard fires reported, first-word p90 <= 8,333 ms.
- GSQ arm REPLACES Qwen3.8 if: W_G <= W_38 + margin over all 376 graded answers (margin calibrated, e.g. from 7-8 Dec rates) AND
  acceptable_G >= acceptable_38 - run-noise. Else Qwen3.8 stays.
- G2 vs G3 when both qualify: fewer wrong (beyond a stated noise band) -> higher acceptable -> faster p50.
- Same-batch now: say what "within noise" means numerically.

## Constraints (bind every agent)
- Never read or print .env / credentials / OAuth tokens; never print captured prompts or answers into chat or logs beyond ids + counts.
- Never start or close the user's apps (Chrome, Natively); never stage anything in the repo; work only under natively-lab/sp/q4-1209.
- GPU steps run only from the orchestrator at night; builders use fakes, no real model calls, no downloads.
- No Haiku, no paid keys. Graders Opus only, one at a time.
- Reuse q4-1207/night-q2 + q4-1207/fu + q4-1206/harness modules; copy into q4-1209, do not edit the originals.
