# PREREG bq-1204 (revision 3): Bonsai 2 27B Q2_0 (llama.cpp) vs Qwen3.8-27B UD-Q3_K_XL (Ollama) as the local backup leg

Status: REVISION 3 (Opus author, no dialogue). r1 = PREREG.r1.md, r2 = PREREG.r2.md. Freeze = re-check sign-off +
this file's SHA256 in LEDGER.md, BEFORE the first GPU block. After the freeze only the LEDGER may record amendments (dated, reasoned,
before the data they touch is read). Lab only: no app, no Gemini, no Claude calls except the graders. Console and logs print ids,
numbers and check names only, never prompt or answer text. No .env / credential / token file is read.

## Revision 3.1 (controller, RECHECK2-prereg.md items 1-2 + 6; two text lines, no gate threshold changed)
- §1.4: "idle-on" makes the frozen state outside 7-8 "process alive (idle-on)", no void. Broadcast client-core log path recorded.
- FW cold: a request with no first word is always valid (+infinity).

## Revision 3 changes (item # of RECHECK-prereg.md / controller ruling -> what changed)
| # | Change |
|---|---|
| 1 | §2.1: every voided block (any cause) is excluded from quality and speed; its completed re-run takes its place; exclusion never excuses Bonsai's errors (§3.4). |
| 2 + ruling a | §3.1: Q1, W1, W2, §3.3 evaluated only at matched R >= 3; below that UNDECIDED (no PASS, no KEEP). §3.2/§3.4 can still KEEP. |
| 3 + ruling b | §1.4: launch-time cut formula E(set) with per-block expected minutes; "kinds" defined; "~04:30" and "02:45" replaced by computed values. |
| 4 + ruling c | §2.2: pX = nearest rank (also for bootstrap percentiles of D*). |
| 5 + ruling c | §2.2: a real request with no first word = +infinity (deadline miss, in every p90, counted, never dropped). §3.4: scope of counted requests. |
| 6 + ruling d | §1.3/§1.4/§5/S4: Broadcast state = process alive + its client-core log line if present, else "unknown" (LOAD blocks then report fps only, S4 UNDECIDED). |
| 7 | §3.2 M1: footprint = max over completed non-voided non-LOAD blocks of (peak - baseline). |
| 8 + ruling f | §3: C1 fail -> S1, S4 UNDECIDED; G1 fail -> Q1, W1, W2, §3.3 UNDECIDED; C1/G1 and any UNDECIDED gate never KEEP. |
| 9 + ruling e | §2.2: empty/missing answers FAIL the length budget in L1 (controller ruling; replaces the recheck's "exclude"); median words, F1 and detectors use non-empty answers only. |
| 10 | §1.7 wording: rule A is within 2 pp of the top (68 vs 66), not at the top; §3.1: binomial KEEP catches +3/126 in 90 % (concentrated) / 82 % (diffuse) at R = 4, 70 % diffuse at R = 3; run time 114 s on re-check. |
| 11 | §2.1: if exactly one model lacks its ER repeat, the other's ER repeat is dropped first. |
| 12 | §3.1: "KEEP precedence applies within a gate". |
| 13 | §3.2 S4: decode reference = median of B's per-question decode tok/s over its matched NAT repeats on the same 15 b1 items. |
No gate rule used by the simulation changed (it covers R = 3 and 4 only), so sim-gates.mjs was not rerun; §1.7's table stands.

## Revision 2 changes (finding # of REVIEW-prereg.md -> what changed)
| # | Change |
|---|---|
| 1 | §2.1/§4: tally joins verdicts to the roster's full id list; no verdict = wrong (`missing:<reason>`); asserts verdicts + missing = roster n; synthetic unit check includes an empty answer. |
| 2 | §3.2 L1 is never a KEEP trigger. Only L1 failing -> verdict "SWITCH-WORTHY (conditional on length)"; report gives the gap + cheapest lever (controller ruling). |
| 3 | §1.7 replaced by a whole-gate simulation (sim-gates.mjs); W1/W2/Q1/§3.3 thresholds re-tuned from it; rates recorded in §1.7. W2: PASS at SW_B <= SW_Q + 1, KEEP at >= +2. |
| 4 | Over-dispersion is real in 12-04 data (P = 0.013 for 35 vs 42 under no run effect) -> Q1 always uses a two-level bootstrap (repeats within model, then questions within roster = stratified). Per-file chi-square reported only. |
| 5 | §2.1 matched repeats (extra repeats of the model with more dropped, latest first); §1.4/§5 blocks 11+12 start together or not at all; re-runs matched the same way. |
| 6 | §5: only EXTERNAL void causes (WoW / other GPU user, GPU-memory guard, Broadcast change, thermal, Ollama version change) excuse errors; request-error voids and their re-runs count fully in §3.4. |
| 7 | S1: 1.5-2.5 s -> INCONCLUSIVE ("usefulness"), KEEP only > 2.5 s or a deadline miss. S2/S3 margin logic kept; §0 states the 12-04 prediction (~7.2 s vs bar 7.5 s). Bonsai full-read share reported per mode. |
| 8 | §1.1/§7: llama.cpp slot/cache flags exactly as 12-04, not tuned; a speed KEEP is "as configured". Exact-repeat probe now uses the ER shape (max_tokens 1, then full). |
| 9 | §1.1: "same parameter values; sampler chains differ". §1.8 seeded presence_penalty probe (pre-flight, reported, not gating). A SWITCH obliges the built leg to send the tested sampler values. |
| 10 | S4: per-question median fps; relative to a no-model camera baseline and to Qwen; baseline < 24 fps -> INCONCLUSIVE (camera). |
| 11 | §3: a gate with missing or invalid data is UNDECIDED -> INCONCLUSIVE, never KEEP. |
| 12 | §3.4: garbage and thinking leak now ">= 2 AND > Qwen's count". |
| 13 | §1.4/§5: re-estimated durations (ER ~33 min), latest start 02:45 with the cut order if later; Ollama version per block (change = external void); grader rate-limit handling; Broadcast state frozen per block; first-of-kind time rule. |
| 14 | §4: key-set assertion across pairs files; calibration bar on roster n. |
| 15 | §7: coding/design power, quality graded past the 8.3 s kill, Broadcast order, Windows background work (CPU logged), Ollama prefix-reuse correction. |

## 0. Question, bar, scope
| Item | Frozen value |
|---|---|
| Decision | Is Bonsai worth building as the backup leg (llama.cpp leg + early read + smoke/flight)? NOT an immediate swap. |
| User bar | EQUAL IS ENOUGH: no more wrong answers, quality within noise (§3), first word fits the backup slot. Reason to switch = GPU memory (~8.7 vs 13.5 GB) + faster decode. Length is NOT part of the bar (§3.2 L1). |
| Thinking | OFF only, as the app runs. |
| Vision | Out of scope: qwenGate refuses image turns (MAIN electron/LLMHelper.ts:3633, 'images'). |
| Roles | QA, reasoning, coding (verbal), follow-ups: measured as categories of the rosters (§2.3). |
| Known near-ties | 12-04 predicts Bonsai NAT b1 p90 ~7.2 s (19/43 full reads at 6.2-7.5 s) vs the S3 bar 7,500 ms, and ER p90 ~1.0-1.5 s vs the S1 pass bar 1,500 ms. Both are close calls by design; read S1-S3 with that in mind. |

### 0.1 Which prompts can reach the local leg (read from MAIN source, 2026-12-04)
- The Qwen leg exists only inside `streamGeminiWithHedge` (LLMHelper.ts:3614) and needs an `answerSignal` (qwenGate 'no-signal').
- Callers with a signal: hands-free BEHAVIORAL (WhatToAnswerLLM.ts:402) and its redirect (:501); hands-free VERBAL-TECHNICAL via
  streamChat -> `carriesSpokenBudget` branch (LLMHelper.ts:2753-2765). All carry the VERBAL prompt (spoken budget).
- Never reaches it: coding intent (WhatToAnswerLLM.ts:340-350, streamChat with no signal; non-spoken-budget prompts go to
  `streamWithGeminiModel` direct, LLMHelper.ts:2768-2769); typed chat (ipcHandlers.ts:587, no signal); screenshots.
- Therefore: **the coding role is measured on the verbal coding / algorithm / SQL questions in the rosters** (13 items, §2.3).
  An executable coding check is **informational only**, last phase, dropped first (§1.6).

## 1. Arms and procedure

### 1.1 Arms (one model on the GPU at a time)
| | Q = Qwen (control, as the app) | B = Bonsai (candidate) |
|---|---|---|
| Weights | `qwen3.8-27b:ud-q3_k_xl` (Ollama; Modelfile params min_p 0, repeat_penalty 1, presence_penalty 0 overridden by the request) | prism-ml Ternary-Bonsai-2-27B Q2_0 GGUF, natively-models\dl-1204 (SHA verified 12-04) |
| Runtime | Ollama (version recorded in the header AND per block) | llama.cpp b12854 CUDA llama-server: `-ngl 99 -c 16384 -fa on -b 2048 -ub 1024 -np 1 --cache-ram 24576 --jinja --port 8091` (+ log to file). Exactly the 12-04 flags; no slot/cache tuning tonight. |
| Request | POST /api/chat `{stream:true, think:false, keep_alive:-1, options:{temperature 0.7, top_p 0.8, top_k 20, presence_penalty 1.5, num_ctx 16384, num_batch 2048, num_predict 1024}, messages:[system,user]}` = qwenShadow.ts OPTIONS | POST /v1/chat/completions `{stream:true, reasoning_effort:"none", temperature 0.7, top_p 0.8, top_k 20, presence_penalty 1.5, min_p 0, repeat_penalty 1.0, max_tokens 1024, cache_prompt:true, messages:[system,user]}` |
| Early read (ER) | identical request, num_predict 1 (only difference) | identical request, max_tokens 1 (only difference) |
| Seeds | runtime default (random), as the app | runtime default (random) |
- Sampling: **same parameter values; the runtimes' sampler chains differ** (order, penalty support). `min_p 0` and
  `repeat_penalty 1.0` are explicit for Bonsai to match Qwen's Modelfile (llama.cpp default min_p 0.05). Whether Ollama applies
  presence_penalty is probed in pre-flight (§1.8), reported, not gating.
- A SWITCH verdict obliges the built llama.cpp leg to send the tested values (min_p 0, repeat_penalty 1.0, presence 1.5, top_k 20,
  top_p 0.8, temperature 0.7, reasoning_effort "none").
- Every Ollama request (warm-up, flush, ER, real, probe) sends the same num_ctx/num_batch, else Ollama reloads (qwenFallback.ts:64-71).
- Thinking off is checked per answer: Ollama `message.thinking` chars, llama.cpp `reasoning_content` chars, and `<think>` in raw.

### 1.2 Material (captured app prompts, byte for byte; both arms get identical bytes)
| Roster | Run folder (MAIN interview60.runs) | n | System prompts | Note |
|---|---|---|---|---|
| b1 | 2026-12-04T03-22-53-b1-final | 43 (E 20, H 9, QF 9, AF 5) | 2 (cue rule sent / skipped, alternating as in the app) | current prompts; the speed gates use this roster |
| h40d | 2026-10-02T11-39-41-h40d | 44 (holdout, never tuned on) | 1 | older system prompt |
| s50m | 2026-09-22T08-22-50-s50m | 39 (mains + F follow-ups) | 1 | older system prompt |
Older rosters carry older system prompts: valid for a paired A/B, not app-representative for absolute speed or budget rates.
Each roster is replayed in its recorded order. Answers are exported to lab copies under bq-1204\run\ (MAIN untouched;
verbal-prompts.log not copied).

### 1.3 Per-question protocol (all phases)
1. Guards (§5): Wow.exe absent; GPU memory within the block's band; Broadcast state (§1.4 definition) = the block's frozen state;
   Ollama version = the night's (Q blocks). Log CPU load (total %, 1 s sample) at question start.
2. Cool: poll nvidia-smi every 3 s until GPU <= 75 C (max 180 s); record start temp and wait.
3. Send per mode (below); stream; first-token timeout 30 s, total timeout 60 s (= QWEN_TOTAL_MS) -> `hang`.
4. Filter chain exactly as qsmall.mjs (stripCueBlock -> filterCodeFences -> filterVerbalLines -> stripSuggestionBlock ->
   stripSpokenNotation, MAIN dist), then VERBAL_CHECKS (cue checks only where `carriesCueRule`). Record, sleep 500 ms.
5. A failed request is retried once after 10 s; a second failure records `error` (counts in §3.4 and as wrong, §2.1).

| Mode | Sequence | Used for |
|---|---|---|
| NAT | real request at once (predecessor = previous question of the block) | quality; first word natural |
| ER | t0 = ER send; real request at t0 + 6,000 ms (QWEN_START_MS) whether or not the ER has finished; the ER is never cancelled | quality; first word after early read |
| COLD | flush (num_predict/max_tokens 1) with an s50m prompt (common system-prefix with the target < 200 chars, asserted), then the target with num_predict/max_tokens 8; Bonsai target also sends `cache_prompt:false` | first word cold (full read) |
| OVL | as COLD's flush, then ER at t0, real at t0 + 1,000 ms, max 8 tokens | report only (both-failed-early case) |
| LOAD | ER mode with Broadcast eye contact on + ffmpeg camera reader at 30 fps (spike-warm.mjs phase L pattern); question starts every 30 s | Broadcast contention |

### 1.4 Block schedule (ABBA, fresh model load per block)
Each block starts with: unload/stop the other runtime -> verify (§1.5) -> load this model (fresh llama-server process for EVERY B
block, so --cache-ram holds no prompt from an earlier block) -> warm-up with a synthetic prompt (system "You are a helpful
assistant.", user "Say OK."; not recorded). Roster order within a quality block rotates by repeat: r1 b1,h40d,s50m; r2
h40d,s50m,b1; r3 s50m,b1,h40d; r4 b1,h40d,s50m.
Broadcast state = only what the lab can read: (1) NVIDIA Broadcast.exe process alive (tasklist), and (2) the Broadcast client-core
log line reporting the eye-contact effect, if that log exists and has such a line (implementer locates it before the night; state
values only; located 2026-12-04 22:2x: C:\ProgramData\NVIDIA Corporation\NVIDIA Broadcast\logs\NvBroadcastClientCore_log_<start>_info.txt,
e.g. "Idling camera effects down"). If (2) is unavailable, the effect state is "unknown". Frozen: process absent in every block
except 7-8 (if the preflight stop of Broadcast fails, §5 "idle-on": the frozen state outside 7-8 becomes "process alive
(idle-on)" for both models and no block is voided for it); in 7-8
process alive AND the ffmpeg camera reader alive (the effect only runs while the camera is read), and effect ON per (2) or "unknown".
The eye-contact toggle is set ON by the user before the night.

| # | Block | Mode | Items | Est. min |
|---|---|---|---|---|
| 0 | Preflight: WoW wait, Broadcast stopped (§5), baseline GPU memory (nothing loaded), versions, sampler start, detector calibration file check, presence probe (§1.8) | - | - | 15 |
| 1 | Q r1 | NAT | 126 | 25 |
| 2 | B r1 (+ ER-shape exact-repeat probe after the block, §1.8) | NAT | 126 | 27 |
| 3 | B r2 | ER | 126 | 33 |
| 4 | B speed | COLD 43 (b1) + OVL 15 (b1, every 3rd) | 58 | 15 |
| 5 | Q speed | COLD 43 + OVL 15 | 58 | 15 |
| 6 | Q r2 | ER | 126 | 33 |
| 7 | Q load (Broadcast started; 30 s no-model camera baseline; then model) | LOAD | 15 (b1, every 3rd) | 13 |
| 8 | B load (Broadcast kept on; stopped after) | LOAD | 15 | 11 |
| 9 | B r3 | NAT | 126 | 25 |
| 10 | Q r3 | NAT | 126 | 25 |
| 11+12 | Q r4 then B r4: start together or not at all (time check on both, §5) | NAT | 2 x 126 | 50 |
| 13 | Re-run of voided blocks (§5), once each, in queue order; a voided 11 or 12 re-runs as the pair | - | - | - |
| 14 | Coding info (B then Q), only if >= 40 min remain | §1.6 | 10 | 20 |
Quality positions: Q 1,6,10,11 (sum 28), B 2,3,9,12 (sum 26).

**Launch-time cut (mechanical).** Expected minutes e_b (the table's estimates): 0:15, 1:25, 2:27, 3:33, 4:15 (10 without OVL),
5:15 (10 without OVL), 6:33, 7:13, 8:11, 9:25, 10:25, 11:25, 12:25, 14:20. Model loads s_b: 1 for each of blocks 1-12, 2 for 14.
At launch the controller computes T = stop-at - now (minutes) and E(set) = sum over the set of (1.1 x e_b + s_b). Starting from
{0-12, 14}, it drops in order: (i) 14; (ii) the OVL items of 4 and 5 (e = 10 each); (iii) the 11+12 pair; stopping as soon as
E <= T. The dropped set and E are logged. If E({0-10} without OVL) > T, nothing more is dropped: the night runs in table order under
the per-block rule (§5) and the verdict is INCONCLUSIVE unless a KEEP trigger fires. Block 13 (re-runs) is not budgeted; it runs
only if the per-block rule allows.
Computed for stop-at 08:30: E(0-12 + 14) = 352 min (latest start 02:38); E(0-12) = 328 (03:02); E(0-12 without OVL) = 317 (03:13);
E(0-10 without OVL) = 260 (04:10). Blocks 0-10 give R = 3 each (§1.7 R = 3 rates).
Kinds for the per-block time rule (§5), regardless of model: NAT-quality (1, 2, 9, 10, 11, 12), ER-quality (3, 6), speed (4, 5),
LOAD (7, 8), coding (14), preflight (0).

### 1.5 Model swap
- Qwen out: `/api/generate {keep_alive:0}`; `/api/ps` empty. Bonsai out: kill llama-server; process gone.
- Then nvidia-smi memory.used <= preflight baseline + 600 MB within 60 s; else force once (taskkill /F) and recheck; else STOP (§5).
- Qwen in: load request (empty messages, same options); `/api/ps` size == size_vram (fully on GPU). Bonsai in: spawn, `/health`
  200, log shows all layers offloaded. Load time = request/spawn -> ready (+ warm-up first word, recorded separately).

### 1.6 Coding info (not gated)
10 classic problems (two-sum, valid parentheses, merge intervals, LRU cache, top-k frequent, search rotated array, longest substring
without repeat, number of islands, kth largest, course schedule), each with >= 5 asserts, frozen in bq-1204\coding\problems.json
before the night. Prompt = MAIN dist UNIVERSAL_WHAT_TO_ANSWER_PROMPT + the WhatToAnswerLLM coding-route user framing (what Gemini gets;
the local leg never gets it, §0.1). One answer per model, NAT, num_predict 1024; first ```python fence extracted, run with
`python -I`, 10 s timeout, in a fresh temp dir. Reported: passes x/10. Never enters the verdict.

### 1.7 Repeats and simulated operating characteristics (R = 4 per model: 3 NAT + 1 ER; minimum for SWITCH = 3 matched)
Per question i, g_i(m) = share of m's matched repeats graded good; d_i = g_i(B) - g_i(Q); D = 43 x mean_i(d_i) (good per 43).
r1's "94 % pass" covered Q1 alone and assumed no run effect; both were wrong. The 12-04 data show a run effect: the two Qwen control
runs (35 vs 42 good of 43, same model, same prompts, grader stable) differ by 7, P = 0.013 under per-question binomial sampling
(binomial SD per 43 = 1.87). Estimated run SD per 43: 4.6 (Qwen pair, 1 df), 3.3 (three 12-04 runs), 2.5 (all five 12-04 quant runs).

Simulation: `node sim-gates.mjs --nsim 1000 --nboot 400` (seed 1204, 93-114 s, pure computation; reproduced exactly by the re-check). Per-question good/weak/wrong
probabilities from the class fields of the five 12-04 verdict files (Dirichlet prior 2), rescaled to 37.6 good/43 and ~1 % wrong per
answer (realised 37.58); h40d/s50m questions resampled from b1 profiles; run effect = one logit shift per (model, repeat) tuned to the stated SD per 43;
the full §3.1 + §3.3 gate set (Q1 two-level bootstrap as frozen below, W1, W2, category flags). Rates in % (S = SWITCH, K = KEEP):

| Truth (Bonsai vs Qwen) | sigma_run 0 | 2.5 (central) | 4.0 (pair estimate) | R = 3, sigma 2.5 |
|---|---|---|---|---|
| Equal | S 95, K 2 | **S 83**, K 2 | S 69, K 3 | S 80, K 2 |
| Quality -4 good/43 | S 4 | **S 17** | S 23 | S 22 |
| Wrong +3 per 126, concentrated (6 questions) | S 3 | S 2 | S 2 | S 5 |
| Wrong +3 per 126, diffuse | S 6 | S 4 | S 3 | S 12 |
| Both | S 0 | S 1 | S 0 | S 1 |
| (r1 rules, for comparison: equal / -4) | 70 / 0 | 60 / 11 | 53 / 19 | 59 / 15 |

Trade-off, stated explicitly: the targets (equal >= 80 % SWITCH, worse-by-4 <= 20 % pass) **hold at the central run SD 2.5 with
R = 4 (83 / 17)**. They do **not both hold** at run SD 4.0 (69 / 23; no rule in the 1,728-rule grid met both) nor exactly at R = 3
(80 / 22). R = 5+ does not fit the night. The chosen rule scores 66 on the sigma-2.5 ranking (equal SWITCH minus worst
worse-case pass) among two-level rules, within 2 pp of the top (68); the higher rows drop the category flag or use W1 +7, which
raises the diffuse-wrong pass to 7-11 %. A stricter alternative (80 % CI lower bound >= -4) gives 76 / 11 at 2.5 and 57 / 14 at 4.0, i.e. trades ~7 pp of
equal-pass for ~6 pp of protection. Not simulated: missing answers, speed/length/format/fails-regardless gates, run effects on wrong
rates, a run effect shared by both models (time of night).

### 1.8 Pre-flight and in-night probes (reported, never gating)
- Presence probe (block 0): one b1 prompt to Qwen, num_predict 200, options seed 42: presence_penalty 1.5 twice, then 0 once.
  Record eval_count and sha256 of raw output (hash only). 1.5 pair identical and 0 different -> "applied"; all three identical ->
  "Ollama ignores presence_penalty" (header + §7 note in the report); 1.5 pair different -> "probe undecided (seed not
  deterministic)".
- Exact-repeat probe (after block 2, Bonsai): 5 b1 prompts in the ER shape: max_tokens 1, then the identical full request at once;
  record prompt_n, cache_n and first word of the second.

## 2. Metrics (exact definitions)

### 2.1 Quality
| Metric | Definition |
|---|---|
| Class per answer | Grader verdict: good = correctness 2 AND on_topic 2; wrong = correctness 0 OR on_topic 0; else weak (tally.cjs rule). |
| Missing = wrong | interview60.judge.mjs drops empty answers (pairsFromAnswers :243, exportParts :313). The tally therefore joins verdicts against the roster's full id list (43/44/39) per (model, repeat, roster); an id with no verdict = **wrong**, recorded `missing:<hang|error|empty|other>`. The tally asserts verdicts + missing = roster n for every file and refuses otherwise. |
| Voided blocks | Every VOIDED block, whatever the cause, is excluded from quality and speed; its re-run (#13), if completed, takes its place. Excluding a block's quality never excuses its errors: for Bonsai, errors in a request-error-voided block and in its re-run count in §3.4. With no completed re-run, the repeat is missing and the matched-repeat rule applies. |
| Matched repeats | W, SW, D, categories use the same number of complete repeats per model. If counts differ: (1) if exactly one model lacks its ER repeat, the other model's ER repeat is dropped first; (2) then the model with more drops its extra repeats, latest in time first. |
| good / weak / wrong | per (model, repeat, roster) and pooled |
| D, CI | §1.7; **two-level bootstrap**, 10,000 resamples, seed 1204: (1) per model independently, draw R repeats with replacement from its matched repeats; (2) per roster, draw its n questions with replacement (stratified); D* = 43 x mean over drawn questions of (mean of B's drawn repeats - mean of Q's drawn repeats). Percentiles of D* by nearest rank (§2.2). |
| Over-dispersion (reported) | per model, chi-square of the 12 per-file good counts against binomial with the roster's pooled rate; reported with p. Does not switch the method (two-level always, decided from 12-04 evidence §1.7). |
| Sign test (reported) | questions with g(B) > g(Q) vs g(B) < g(Q); exact two-sided binomial |
| W_m | total wrong answers (missing included) of model m over its matched repeats |
| SW_m | questions wrong in MORE than half of m's matched repeats ("stable wrong") |
| ER effect (reported) | per model, good rate in the ER repeat vs the NAT repeats |
| Drift (reported) | per model, good per 43 by repeat in time order |

### 2.2 Speed, length, format, resources
| Metric | Definition |
|---|---|
| Percentiles | pX = nearest rank: samples sorted ascending, element ceil(X/100 x n) (1-based). Used for every p90/p10 and for the bootstrap percentiles of D*. p90 is taken over the arm's pooled first-word samples of the gate's blocks. |
| First word | ms from the REAL request's send to its first non-empty content piece (as qsmall.mjs and the app's 8,333 ms deadline). A real request with no first word (hang, error, timeout) gets first word = +infinity: it counts as a deadline miss, enters every p90, and is counted; it is never dropped. |
| FW natural | NAT mode, per roster; gate on b1 |
| FW early read | ER mode: from the real send at t0+6 s; gate on b1. Cache hit recorded: llama.cpp timings prompt_n <= 16; Ollama prompt_eval_duration < 600 ms |
| FW cold | COLD mode. Valid only if Bonsai prompt_n >= 90 % of the prompt's tokens; Qwen samples with prompt_eval_duration < 40 % of the phase median are invalid. Invalid samples are excluded and counted. A request with no first word (hang/error/timeout) is always VALID and enters as +infinity (§2.2). |
| Full-read share (reported) | Bonsai: answers with cache_n = 0 (llama.cpp timings) per mode; Qwen: prompt_eval_duration > 4,000 ms per mode. The mechanism behind S1/S3. |
| Deadline misses | first word > 8,333 ms (QWEN_FIRST_TOKEN_MS), per mode |
| Total answer time | real send -> stream end |
| Decode tok/s | Ollama eval_count / eval_duration; llama.cpp predicted_n / predicted_ms; median per block |
| Words, budget pass | words of the filtered spoken text; pass = words <= SPOKEN_WORD_BUDGET (70, MAIN prompts.ts:181); also count > 150. Budget-pass rate denominator = all roster ids of the matched repeats; an empty or missing answer FAILS the budget (a hanging model must not look shorter). Median words, F1 check rates and the §2.2 detectors use answers with non-empty spoken text only; empty/missing answers are counted in W (§2.1), §3.4 and the budget rate. |
| Check failures | each VERBAL_CHECKS name except budget: fail count / applicable answers |
| Garbage | letter share (\p{L} / non-space chars of spoken) < 0.70, OR any 6-word shingle occurring >= 3 times in raw (loop) |
| Language switch | >= 2 chars of Han/Hiragana/Katakana/Hangul/Cyrillic/Arabic/Thai script in spoken (Greek excluded: math symbols) |
| Runaway | finish = length (hit 1,024 tokens) OR spoken words > 300 |
| Thinking leak | thinking/reasoning chars > 0 OR `<think>` in raw |
| GPU memory | nvidia-smi memory.used: baseline (nothing loaded), after load+warm-up, peak in block (sampler, 1 s); footprint_m = max over m's completed non-voided non-LOAD blocks of (block peak - preflight baseline); LOAD blocks reported only. Also Ollama /api/ps size/size_vram; llama.cpp log model/KV/compute buffer sizes |
| Load time | §1.5, every block; first load of the night reported separately (disk-cold) |
| GPU temperature | start temp per question, cool wait, block max (sampler) |
| CPU load | total CPU % at each question start (reported; flags Windows background work) |
| Broadcast load | camera fps = ffmpeg -progress frame delta / s; per question the MEDIAN fps over its ER window + answer; baseline = median fps over the 30 s no-model window of block 7; FW (ER); decode tok/s vs the model's NAT median |

Detector calibration (before freeze, implementer): run garbage/language/runaway/leak detectors on last night's 5 arm answer files
(qsmall-1204\answers, 215 answers, graded, no garbage reported): expect 0 flags; and on 4 synthetic positives (CJK sentence,
Cyrillic sentence, a 6-word loop x3, 0.5 letter share): expect 4/4 flagged. Any miss -> LEDGER amendment before the freeze.

### 2.3 Categories (ids fixed from metadata; overlaps allowed)
| Category | Members | n |
|---|---|---|
| easy | b1 class E | 20 |
| hard main | b1 class H | 9 |
| follow-up | b1 QF+AF, h40d level followup, s50m level followup | 46 |
| reasoning | b1 class H + h40d/s50m level reasoning | 30 |
| coding (verbal) | h40d/s50m level coding/codingHeavy/sql + h40d topic "Algorithms & data structures, spoken" | 13 |
| design/cloud | h40d/s50m level design/cloud | 15 |
| roster | b1 / h40d / s50m | 43 / 44 / 39 |
Per category: D (per 43) with its two-level bootstrap CI, W_B vs W_Q, SW. Reported; only the red-flag rule (§3.3) uses them.

## 3. Frozen decision rules
Verdict, in this order:
1. **KEEP QWEN** if any KEEP trigger fires on completed, valid data (even if the night ended early).
2. **SWITCH-WORTHY** if every gate PASSES.
3. **SWITCH-WORTHY (conditional on length)** if every gate except L1 PASSES and L1 fails. The report states the length gap
   (budget-pass pp and median words, B vs Q) and the cheapest lever as the follow-up before any smoke: a prompt word ceiling first,
   a num_predict / max_tokens cap second.
4. Otherwise **INCONCLUSIVE**, naming every undecided gate.
**A gate with missing or invalid data (block cut, Broadcast could not start or its state is "unknown", too few valid samples) is
UNDECIDED -> INCONCLUSIVE, never KEEP. An UNDECIDED gate never fires its KEEP trigger.** L1 is never a KEEP trigger.
Informational gates: C1 fail -> S1 and S4 UNDECIDED (S2/S3 do not use the ER); G1 fail -> Q1, W1, W2, §3.3 UNDECIDED. C1 and G1
themselves never fire KEEP.

### 3.1 Quality and wrong answers (thresholds tuned by §1.7's simulation)
| Gate | PASS | KEEP trigger | else |
|---|---|---|---|
| Q1 quality | 30th percentile of D* (= lower bound of the two-sided 40 % CI) >= -3.0 good per 43 | 95th percentile of D* (upper bound of the 90 % CI) < -3.0 | INCONCLUSIVE |
| W1 wrong total | W_B <= W_Q + 5 | one-sided exact binomial P(X >= W_B; n = W_B + W_Q, p = 0.5) < 0.05 | INCONCLUSIVE |
| W2 stable wrong | SW_B <= SW_Q + 1 | SW_B >= SW_Q + 2 | - |
| R completeness | >= 3 matched complete repeats per model | - | INCONCLUSIVE |
| G1 grader calibration | §4 bar met | never | Q1, W1, W2, §3.3 UNDECIDED |
Q1, W1, W2 and §3.3 are evaluated only with >= 3 matched complete repeats per model (the simulation validated R = 3 and 4 only; at
R < 3 the two-level bootstrap cannot see the run effect). With fewer they are UNDECIDED (no PASS, no KEEP). The §3.2 and §3.4 gates
can still KEEP on completed valid data. KEEP precedence applies within a gate (e.g. W_Q = 0, W_B = 5: PASS by +5 but binomial
P = 0.031 -> KEEP).
Why: the PASS bar is a lenient interval because the user's bar is EQUAL IS ENOUGH and the run effect makes a 90 % interval unable
to pass an equal model (r1 rules: 60 % at sigma 2.5); the KEEP trigger stays at 90 % so a KEEP on quality needs strong evidence.
W1's +5 over >= 378 matched answers (~1 %) is the noise allowance at ~1 % wrong per answer; the binomial KEEP catches +3 per 126
in 90 % (concentrated) / 82 % (diffuse) of simulated nights at R = 4, 70 % diffuse at R = 3. W2 at +1 is a single coin-flip question; +2 is a pattern.

### 3.2 Speed, memory, length, format
| Gate | PASS (all parts) | KEEP trigger | else |
|---|---|---|---|
| S1 early read (b1, block 3 vs 6) | B p90 <= max(1,500 ms, Q p90 + 300 ms) AND B deadline misses = 0 | B p90 > max(2,500 ms, Q p90 + 300 ms), OR B deadline misses >= 1 and > Q's | INCONCLUSIVE, named "usefulness", with the number |
| S2 cold (b1) | B p90 <= max(7,500 ms, Q p90 + 300 ms) AND B deadline misses <= Q's; >= 35 valid samples each | fails PASS with >= 35 valid samples each | INCONCLUSIVE (< 35 valid) |
| S3 natural (b1, matched NAT repeats pooled) | B p90 <= max(7,500 ms, Q p90 + 300 ms) AND B deadline misses <= Q's | fails PASS | - |
| S4 Broadcast (block 8 vs 7) | B per-question median fps p10 >= 0.85 x baseline AND >= Q's p10 - 2 fps; B FW p90 <= max(1,500 ms, Q p90 + 300 ms); B decode >= 90 % of its NAT reference (median of B's per-question decode tok/s over its matched NAT repeats on the same 15 b1 items) | any part fails with baseline >= 24 fps (FW part: as S1's KEEP; 1,500-2,500 ms -> INCONCLUSIVE) | UNDECIDED (camera) if baseline < 24 fps, Broadcast could not start, or its effect state is "unknown" (then blocks 7-8 report fps, FW and decode as numbers only) |
| M1 memory | footprint_B <= footprint_Q - 3,000 MB (§2.2 definition: non-LOAD, non-voided blocks), and B fully on GPU | fails PASS (the reason to switch is gone) | - |
| L1 length | B budget-pass rate >= Q's - 10 pp (pooled) AND B median words <= 1.25 x Q's | never (§3 rule 3) | conditional verdict |
| F1 format | per non-budget check: B fail rate <= Q fail rate + 5 pp (pooled) | fails PASS | - |
| C1 harness calibration | Q ER p90 <= 1,000 ms (12-04 measured 436 ms) AND ER cache-hit rate >= 90 % for Q | never | S1 and S4 UNDECIDED (the ER measurement is suspect) |
Numbers: 8,333 ms = the app's first-token deadline from the leg's own start. 7,500 = 8,333 minus 10 % for contention (Broadcast cost
3 % tok/s on 12-04; prompts up to 5.7k tokens; thermal start up to 75 C). 12-04 predicts Bonsai NAT p90 ~7.2 s on b1 (§0): S3 is a
near-tie. 1,500 ms: in the 12-04 flight Gemini's late wins landed 0.5-2.2 s after the Qwen start, so a backup slower than ~1.5 s
rarely helps; 2,500 ms (end of that window + margin) is where it stops helping at all. "max(.., Q + 300 ms)" keeps EQUAL IS ENOUGH
if the machine is slower tonight for both. Qwen's own full reads (RH01/EF01/RE04) took 6.6-7.2 s (~780 tok/s, the same as
Bonsai's); Ollama reports the whole prompt as evaluated even when it reused a prefix, so cold is measured identically for both.
All speed results are for the llama.cpp configuration as of 12-04 (-np 1, --cache-ram 24576); a speed KEEP is "as configured".

### 3.3 Category red flag (caps the verdict at INCONCLUSIVE; tuned by §1.7)
Any category with n >= 10 whose D point estimate < -10.0 per 43, or with W_B >= W_Q + 5 in that category (matched repeats).

### 3.4 Fails regardless (Bonsai; any one -> KEEP QWEN)
| Event | Threshold |
|---|---|
| Garbage answers | >= 2 AND > Q's count |
| Language-switch answers | >= 2 AND > Q's count |
| Runaway answers | > Q's count + 2 |
| Thinking leak | >= 2 answers AND > Q's count |
| Empty after filter | > Q's count + 2 |
| Crash / hang / error | >= 2, or 1 that needed a server restart to recover. Counted over every Bonsai request of blocks 2, 3, 4, 8, 9, 12 and their re-runs (ER reads included); warm-ups, §1.8 probes and §1.6 coding info are excluded and reported. Only errors inside an EXTERNALLY voided block (§5) are excused; errors in a block voided by the request-error rule, and in its re-run, count fully. |
Qwen's counts are reported with the same definitions.

## 4. Grading protocol
- Instrument: MAIN electron\test\golden\interview60.grader-prompt.md (sha256 recorded in the header), verbatim, via the
  run-graders.cjs pattern: claude-grader.cjs wrapper, `--model claude-opus-5-5`, `--setting-sources project,local` (memory ABSENT),
  `--strict-mcp-config`, tools Read/Write/Edit limited to the prompt, that one pairs file and its verdicts file, fresh cwd per file,
  ONE grader at a time, no subagents.
- Usage pacing: preferred = graders run after the GPU night from a session that reads get_usage first (above 85 % of the 5-hour
  window, wait). If the unattended controller grades: a rate-limit/usage error -> wait 30 min and retry, at most 3 times per file;
  then grading stops and the rest is left for the morning session (recorded).
- Files: one per (model, repeat, roster) = 24 files (43/44/39 items). Export with interview60.judge.mjs --export into the lab copies.
- Blind: each file gets a random 6-hex tag (crypto) used as the arm name everywhere the grader can read (file name, `model` field).
  Mapping in bq-1204\blind\KEY.json, outside every grader's allowed reads; joined only by the tally after all 24 are graded.
  Before grading, assert every pairs file has an identical key set per item (id/kind/level/topic/question/answer/model). Grading
  order = seeded shuffle (seed 1204). One model per file: grader-file effects are confounded with the model (accepted; §2.1's
  two-level bootstrap and over-dispersion report cover them).
- Calibration: fresh graders re-grade 2 files fixed now = the b1 file of r1 for each model. Bar per file, on the roster n (43, after
  the missing join): same class on >= 37/43 AND |delta good| <= 2 AND |delta wrong| <= 1 (12-04 re-grades: 38/43 d0/1 and 42/43
  d1/0 would pass). The original verdicts count; the re-grades only decide G1.
- Tally: tally.cjs classing + the §2.1 missing join; per-question per-repeat classes saved to bq-1204\tally.json; D, CI, W, SW,
  categories by one script, unit-checked before the night on a synthetic verdict set with a known D that includes an empty/missing
  answer (must count wrong) and a file with a wrong item count (must refuse).

## 5. Abort / void rules
External void causes (the only ones that excuse errors, §3.4): WoW / another GPU user, GPU-memory guard, Broadcast state change,
thermal, Ollama version change.
| Event | Detection | Action |
|---|---|---|
| WoW at start | tasklist Wow.exe | wait (2-min polls) until it exits; the wait eats the night's time |
| Broadcast at preflight | Broadcast.exe process alive | stop it; if that fails, every block is recorded "Broadcast idle-on" (both models equally) and S4's baseline still taken |
| WoW or another GPU user mid-block | Wow.exe before any question; OR memory.used > block's post-warm-up value + 1,000 MB at a question start; OR Broadcast state (§1.4: process alive, camera reader in 7-8, log-line effect state when readable) differs from the block's frozen state | VOID the block (external; excluded, §2.1), wait for quiet (max 90 min), re-queue once at #13 |
| Ollama version change | /api/version differs from the night's at a Q block start or end | VOID the block (external), re-queue once with the new version recorded |
| Model fails to load | §1.5 checks fail | retry once; second failure: that model's remaining blocks skipped, verdict INCONCLUSIVE (cause named). A Bonsai failure also counts in §3.4 |
| Request errors | >= 3 `error`/`hang` in one block | restart the runtime, VOID the block (NOT external: its errors count in §3.4), re-queue once |
| Unload not verified | §1.5 | STOP the night (one-model-at-a-time cannot be guaranteed) |
| Thermal | cool target not reached in 180 s on 3 consecutive questions -> pause 10 min; any sample >= 90 C or start > 80 C after a pause | STOP the night |
| Time | `--stop-at HH:MM` (controller sets at launch, default 08:30 local, recorded). Launch: the §1.4 cut formula. Per block: no block starts if (last same-kind block duration x 1.1, kinds per §1.4) exceeds the time left; for the first block of a kind, the §1.4 estimate x 1.1. Blocks 11+12 use the sum of both. | partial block: quality excluded, its speed samples reported only |
If the night ends early: report every completed block and every gate's state; any KEEP trigger met on completed valid data stands;
else INCONCLUSIVE with the list of missing blocks. The minimum for a SWITCH is blocks 1-10 (R = 3 matched per model).

## 6. Outputs
bq-1204\out\<block>.json (per question: id, mode, timings, tokens, cache fields, temps, CPU, checks, detector flags, raw/spoken kept
in the file only), out\gpu.jsonl, out\cam-*.txt, out\probes.json, run.log (numbers only), blind\KEY.json, grade\verdicts\*.json,
tally.json, REPORT.md (verdict line first; if conditional on length, the gap and the lever in the first lines; then the gate table,
per-category, speed + full-read share, memory, load, length, format, Broadcast, probes, coding info, voids, Ollama version per block).

## 7. What the result will NOT show
- In-app behaviour: no llama.cpp leg and no early read exist in the app; a SWITCH means "build + smoke + flight", not proof.
- Natural-order speed is optimistic: in the app the leg's previous prompt is whatever it last answered (often many questions back);
  the replay gives the immediately preceding question. ER mode models the planned design, which sends a read every question.
- llama.cpp slot/cache configuration is not tuned (-np 1 only, as 12-04); a speed KEEP judges that configuration, not the model.
  b1's two alternating system prompts caused 44 % full reads for Bonsai on 12-04; -np 2 or other cache options are untested.
- The ER's own cost on a back-to-back question (Ollama keeps reading an abandoned/queued read; 12-04 cancel test +1.7 s) is not re-measured.
- h40d/s50m use older system prompts; absolute budget and cue numbers from them are not app-representative.
- One grader family (Opus 5.5) and one frozen prompt; answer-style cues may unblind the grader despite tags.
- Power: §1.7's targets hold only at the central run-effect estimate; at the Qwen-pair estimate an equal Bonsai reaches SWITCH ~69 %
  and a worse-by-4 one passes ~23 %. Coding (verbal, n = 13, SE ~2.9 per 43) and design/cloud (n = 15) are effectively unmeasured
  beyond gross failures (§3.3's -10 per 43 flag).
- Quality is graded on answers the app would have killed at 8,333 ms (first-token timeout here 30 s).
- Broadcast eye contact is not machine-readable unless the client-core log line exists (§1.4); otherwise the user's pre-night
  toggle is trusted for nothing: S4 is UNDECIDED and blocks 7-8 report numbers only.
- Broadcast load: 15 questions per model, always Qwen first then Bonsai (order effect); reverse load order unproven (as 12-02).
- Windows background work (Defender, Update) is not detected; only GPU guards exist. CPU load is logged per question.
- Ollama for Windows can auto-update overnight; a change voids the block, but the update's own restart may also cost time.
- Sampler chains differ between runtimes; if the presence probe shows Ollama ignores presence_penalty, Qwen effectively ran at 0.
- Correction to the brief/LEDGER claim "Ollama gives no partial prefix reuse for this hybrid model": 12-04 Qwen full reads took
  6.6-7.2 s while other questions took ~3 s with the same reported prompt_eval_count, so Ollama does reuse prefixes (and reports
  them as evaluated). The controller should correct the LEDGER.
- Prompts longer than 5.7k tokens (long meetings), other GPUs/drivers, Ollama or llama.cpp version changes, thinking ON, vision,
  typed chat and coding-route prompts (unreachable by the leg) are not covered.
- Executable coding is informational (n = 10, one answer each) and uses a prompt the leg never receives.
- The sampling change (explicit min_p 0, repeat_penalty 1.0 for Bonsai) makes tonight's Bonsai not identical to the 12-04 arm.
