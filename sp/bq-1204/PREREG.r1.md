# PREREG bq-1204: Bonsai 2 27B Q2_0 (llama.cpp) vs Qwen3.8-27B UD-Q3_K_XL (Ollama) as the local backup leg

Status: DRAFT for review (Opus author). Freeze = reviewer sign-off + this file's SHA256 in LEDGER.md, BEFORE the first GPU block.
After the freeze only the LEDGER may record amendments (dated, reasoned, before the data they touch is read).
Lab only: no app, no Gemini, no Claude calls except the graders. Console and logs print ids, numbers and check names only, never
prompt or answer text. No .env / credential / token file is read.

## 0. Question, bar, scope
| Item | Frozen value |
|---|---|
| Decision | Is Bonsai worth building as the backup leg (llama.cpp leg + early read + smoke/flight)? NOT an immediate swap. |
| User bar | EQUAL IS ENOUGH: no more wrong answers, quality within noise (§3), first word fits the backup slot. Reason to switch = GPU memory (~8.7 vs 13.5 GB) + faster decode. |
| Thinking | OFF only, as the app runs. |
| Vision | Out of scope: qwenGate refuses image turns (MAIN electron/LLMHelper.ts:3633, 'images'). |
| Roles | QA, reasoning, coding (verbal), follow-ups: measured as categories of the rosters (§2.3). |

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
| Weights | `qwen3.8-27b:ud-q3_k_xl` (Ollama; Modelfile params min_p 0, repeat_penalty 1) | prism-ml Ternary-Bonsai-2-27B Q2_0 GGUF, natively-models\dl-1204 (SHA verified 12-04) |
| Runtime | Ollama (version recorded in header) | llama.cpp b12854 CUDA llama-server: `-ngl 99 -c 16384 -fa on -b 2048 -ub 1024 -np 1 --cache-ram 24576 --jinja --port 8091` (+ log to file) |
| Request | POST /api/chat `{stream:true, think:false, keep_alive:-1, options:{temperature 0.7, top_p 0.8, top_k 20, presence_penalty 1.5, num_ctx 16384, num_batch 2048, num_predict 1024}, messages:[system,user]}` = qwenShadow.ts OPTIONS | POST /v1/chat/completions `{stream:true, reasoning_effort:"none", temperature 0.7, top_p 0.8, top_k 20, presence_penalty 1.5, min_p 0, repeat_penalty 1.0, max_tokens 1024, cache_prompt:true, messages:[system,user]}` |
| Early read (ER) | identical request, num_predict 1 (only difference) | identical request, max_tokens 1 (only difference) |
| Seeds | runtime default (random), as the app | runtime default (random) |
- Change vs the 12-04 Bonsai arm: `min_p 0` and `repeat_penalty 1.0` are now explicit so both arms sample identically (llama.cpp's
  defaults differ: min_p 0.05). Flagged for the reviewer.
- Every Ollama request (warm-up, flush, ER, real) sends the same num_ctx/num_batch, else Ollama reloads (qwenFallback.ts:64-71).
- Thinking off is checked per answer: Ollama `message.thinking` chars, llama.cpp `reasoning_content` chars, and `<think>` in raw.

### 1.2 Material (captured app prompts, byte for byte; both arms get identical bytes)
| Roster | Run folder (MAIN interview60.runs) | n | System prompts | Note |
|---|---|---|---|---|
| b1 | 2026-12-04T03-22-53-b1-final | 43 (E 20, H 9, QF 9, AF 5) | 2 (cue rule sent / skipped, alternating as in the app) | current prompts; the speed gates use this roster |
| h40d | 2026-10-02T11-39-41-h40d | 44 (holdout, never tuned on) | 1 | older system prompt |
| s50m | 2026-09-22T08-22-50-s50m | 39 (mains + F follow-ups) | 1 | older system prompt |
Older rosters carry older system prompts: valid for a paired A/B, not app-representative for absolute speed or budget rates.
Each roster is replayed in its recorded order (the order the app would have produced prefix reuse in). Answers are exported to lab
copies under bq-1204\run\ (MAIN untouched; verbal-prompts.log not copied).

### 1.3 Per-question protocol (all phases)
1. Guards (§5): Wow.exe absent; GPU memory within the block's band; Broadcast state = block's expected state.
2. Cool: poll nvidia-smi every 3 s until GPU <= 75 C (max 180 s); record start temp and wait.
3. Send per mode (below); stream; first-token timeout 30 s, total timeout 60 s (= QWEN_TOTAL_MS) -> `hang`.
4. Filter chain exactly as qsmall.mjs (stripCueBlock -> filterCodeFences -> filterVerbalLines -> stripSuggestionBlock ->
   stripSpokenNotation, MAIN dist), then VERBAL_CHECKS (cue checks only where `carriesCueRule`). Record, sleep 500 ms.
5. A failed request is retried once after 10 s; a second failure records `error` (counts in §3.4).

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

| # | Block | Mode | Items | Est. min |
|---|---|---|---|---|
| 0 | Preflight: WoW wait, baseline GPU memory (nothing loaded), versions, sampler start, detector calibration file check | - | - | 10 |
| 1 | Q r1 | NAT | 126 | 25 |
| 2 | B r1 (+ 5-prompt exact-repeat probe after the block: same prompt twice, report prompt_n of the 2nd) | NAT | 126 | 27 |
| 3 | B r2 | ER | 126 | 30 |
| 4 | B speed | COLD 43 (b1) + OVL 15 (b1, every 3rd) | 58 | 15 |
| 5 | Q speed | COLD 43 + OVL 15 | 58 | 15 |
| 6 | Q r2 | ER | 126 | 30 |
| 7 | Q load (Broadcast started first if not running, camera 30 s baseline, then model) | LOAD | 15 (b1, every 3rd) | 13 |
| 8 | B load (Broadcast kept on; stopped after if the harness started it) | LOAD | 15 | 11 |
| 9 | B r3 | NAT | 126 | 25 |
| 10 | Q r3 | NAT | 126 | 25 |
| 11 | Q r4 | NAT | 126 | 25 |
| 12 | B r4 | NAT | 126 | 25 |
| 13 | Re-run of voided blocks (§5), once each, in queue order | - | - | - |
| 14 | Coding info (B then Q), only if >= 40 min remain | §1.6 | 10 | 20 |
Total ~5.1 h + swaps (~1 min each). Quality positions: Q 1,6,10,11 (sum 28), B 2,3,9,12 (sum 26): time of night and heat are balanced.
Priority if time runs short: blocks run in table order; blocks 1-6 give R = 2 + all ungated-by-load speed data.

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

### 1.7 Repeats: R = 4 per model (3 NAT + 1 ER); minimum for a SWITCH verdict = 3 complete repeats per model
Per question i, g_i(m) = share of m's repeats graded good; d_i = g_i(B) - g_i(Q); D = 43 x mean_i(d_i) (good answers per 43).
Assuming average per-answer p(1-p) ~ 0.12 (12-04 runs: ~80-98 % good), SE(D) ~ 43 x sqrt(2 x 0.12 / (R x 126)):
R = 4 -> 0.94 per 43 (90 % CI half-width ~1.6); R = 3 -> 1.08 (~1.8); R = 1 (last night) -> 1.9 and no pairing across repeats.
With the margin delta = 3 (§3.1), a true D = 0 passes with ~94 % (R=4) / ~87 % (R=3) probability; a true D = -3 never passes
(by construction at most ~5 %). R = 5+ does not fit the night with the speed and load phases.

## 2. Metrics (exact definitions)

### 2.1 Quality
| Metric | Definition |
|---|---|
| Class per answer | Grader verdict: good = correctness 2 AND on_topic 2; wrong = correctness 0 OR on_topic 0; else weak (tally.cjs rule). A `hang`/`error`/empty-after-filter answer = wrong (it is exported as empty and graded). |
| good / weak / wrong | per (model, repeat, roster) and pooled |
| D, CI | §1.7; bootstrap 10,000 resamples of the 126 questions (with replacement), seed 1204, 90 % percentile CI |
| Sign test (reported) | questions with g(B) > g(Q) vs g(B) < g(Q); exact two-sided binomial |
| W_m | total wrong answers of model m over all its completed repeats |
| SW_m | questions wrong in MORE than half of m's completed repeats ("stable wrong") |
| ER effect (reported) | per model, good rate in the ER repeat vs the NAT repeats |
| Drift (reported) | per model, good per 43 by repeat in time order |

### 2.2 Speed, length, format, resources
| Metric | Definition |
|---|---|
| First word | ms from the REAL request's send to its first non-empty content piece (as qsmall.mjs and the app's 8,333 ms deadline) |
| FW natural | NAT mode, per roster; gate on b1 |
| FW early read | ER mode: from the real send at t0+6 s; gate on b1. Cache hit recorded: llama.cpp timings prompt_n <= 16; Ollama prompt_eval_duration < 600 ms |
| FW cold | COLD mode. Valid only if Bonsai prompt_n >= 90 % of the prompt's tokens; Qwen samples with prompt_eval_duration < 40 % of the phase median are invalid. Invalid samples are excluded and counted. |
| Deadline misses | first word > 8,333 ms (QWEN_FIRST_TOKEN_MS), per mode |
| Total answer time | real send -> stream end |
| Decode tok/s | Ollama eval_count / eval_duration; llama.cpp predicted_n / predicted_ms; median per block |
| Words, budget pass | words of the filtered spoken text; pass = words <= SPOKEN_WORD_BUDGET (70, MAIN prompts.ts:181); also count > 150 |
| Check failures | each VERBAL_CHECKS name except budget: fail count / applicable answers |
| Garbage | letter share (\p{L} / non-space chars of spoken) < 0.70, OR any 6-word shingle occurring >= 3 times in raw (loop) |
| Language switch | >= 2 chars of Han/Hiragana/Katakana/Hangul/Cyrillic/Arabic/Thai script in spoken (Greek excluded: math symbols) |
| Runaway | finish = length (hit 1,024 tokens) OR spoken words > 300 |
| Thinking leak | thinking/reasoning chars > 0 OR `<think>` in raw |
| GPU memory | nvidia-smi memory.used: baseline (nothing loaded), after load+warm-up, peak in block (sampler, 1 s); footprint = minus baseline. Also Ollama /api/ps size/size_vram; llama.cpp log model/KV/compute buffer sizes |
| Load time | §1.5, every block; first load of the night reported separately (disk-cold) |
| GPU temperature | start temp per question, cool wait, block max (sampler) |
| Broadcast load | camera fps = ffmpeg -progress frame delta / s, over the ER window and over the answer; min and median; FW (ER); decode tok/s vs the model's NAT median |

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
Per category: D (per 43) with its bootstrap CI, W_B vs W_Q, SW. Reported; only the red-flag rule (§3.3) uses them.

## 3. Frozen decision rules
Verdict = SWITCH-WORTHY only if every gate below PASSES. KEEP QWEN if any KEEP trigger fires (on completed data, even if the night
ended early). Otherwise INCONCLUSIVE, naming the undecided gate(s).

### 3.1 Quality and wrong answers
| Gate | PASS | KEEP trigger | else |
|---|---|---|---|
| Q1 quality (delta = 3 good per 43) | 90 % CI lower bound of D >= -3.0 | 90 % CI upper bound of D < -3.0 | INCONCLUSIVE |
| W1 wrong total | W_B <= W_Q + 2 | one-sided exact binomial P(X >= W_B; n = W_B + W_Q, p = 0.5) < 0.05 | INCONCLUSIVE |
| W2 stable wrong | SW_B <= SW_Q | SW_B > SW_Q | - |
| R completeness | >= 3 complete repeats per model | - | INCONCLUSIVE |
| G1 grader calibration | §4 bar met | - | INCONCLUSIVE (quality gates void) |
Why: delta = 3/43 is the brief's detectable difference and below the 7/43 single-run spread seen 12-04; W1's +2 over >= 378
answers each (~0.5 %) is below the 11-11 control-vs-control spread (3 wrong on 43).

### 3.2 Speed, memory, length, format
| Gate | PASS (all parts) | Otherwise |
|---|---|---|
| S1 early read (b1, block 3 vs 6) | B p90 <= max(1,500 ms, Q p90 + 300 ms) AND B deadline misses = 0 | KEEP |
| S2 cold (b1) | B p90 <= max(7,500 ms, Q p90 + 300 ms) AND B deadline misses <= Q's; >= 35 valid samples each | KEEP (or INCONCLUSIVE if < 35 valid) |
| S3 natural (b1, NAT repeats pooled) | B p90 <= max(7,500 ms, Q p90 + 300 ms) AND B deadline misses <= Q's | KEEP |
| S4 Broadcast (block 8) | camera fps min >= 20 AND B FW p90 <= 1,500 ms AND B decode >= 90 % of its NAT median | KEEP |
| M1 memory | B peak footprint <= Q peak footprint - 3,000 MB, and B fully on GPU | KEEP (the reason to switch is gone) |
| L1 length | B budget-pass rate >= Q's - 10 pp (pooled) AND B median words <= 1.25 x Q's | KEEP (report names it "length", a prompt lever may follow) |
| F1 format | per non-budget check: B fail rate <= Q fail rate + 5 pp (pooled) | KEEP |
| C1 harness calibration | Q ER p90 <= 1,000 ms (12-04 measured 436 ms) AND ER cache-hit rate >= 90 % for Q | speed gates INCONCLUSIVE (the ER measurement is suspect) |
Numbers: 8,333 ms = the app's first-token deadline from the leg's own start. 7,500 = 8,333 minus 10 % for contention (Broadcast cost
3 % tok/s on 12-04; prompts up to 5.7k tokens; thermal start up to 75 C). 1,500 ms: in the 12-04 flight Gemini's late wins landed
0.5-2.2 s after the Qwen start, so a backup slower than ~1.5 s rarely helps. "max(.., Q + 300 ms)" keeps EQUAL IS ENOUGH if the
machine is slower tonight for both. Note from 12-04 data: Qwen's own full reads (RH01/EF01/RE04) took 6.6-7.2 s (~780 tok/s, the
same as Bonsai's); Ollama reports the whole prompt as evaluated even when it reused a prefix, so cold is measured identically for both.

### 3.3 Category red flag (caps the verdict at INCONCLUSIVE)
Any category with n >= 10 whose D point estimate < -6.0 per 43, or with W_B >= W_Q + 3 in that category.

### 3.4 Fails regardless (Bonsai; any one -> KEEP QWEN)
| Event | Threshold |
|---|---|
| Garbage answers | >= 2 |
| Language-switch answers | >= 2 and > Q's count |
| Runaway answers | > Q's count + 2 |
| Thinking leak | >= 2 answers |
| Empty after filter | > Q's count + 2 |
| Crash / hang / error not explained by a void cause (§5) | >= 2, or 1 that needed a server restart to recover |
Qwen's counts are reported with the same definitions.

## 4. Grading protocol
- Instrument: MAIN electron\test\golden\interview60.grader-prompt.md (sha256 recorded in the header), verbatim, via the
  run-graders.cjs pattern: claude-grader.cjs wrapper, `--model claude-opus-5-5`, `--setting-sources project,local` (memory ABSENT),
  `--strict-mcp-config`, tools Read/Write/Edit limited to the prompt, that one pairs file and its verdicts file, fresh cwd per file,
  ONE grader at a time, no subagents. Usage read first; above 85 % of the 5-hour window, wait.
- Files: one per (model, repeat, roster) = 24 files (43/44/39 items). Export with interview60.judge.mjs --export into the lab copies.
- Blind: each file gets a random 6-hex tag (crypto) used as the arm name everywhere the grader can read (file name, `model` field).
  Mapping in bq-1204\blind\KEY.json, outside every grader's allowed reads; joined only by the tally after all 24 are graded.
  Grading order = seeded shuffle (seed 1204).
- Calibration: fresh graders re-grade 2 files fixed now = the b1 file of r1 for each model. Bar per file: same class on >= 37/43 AND
  |delta good| <= 2 AND |delta wrong| <= 1 (12-04 re-grades: 38/43 d0/1 and 42/43 d1/0 would pass). The original verdicts count;
  the re-grades only decide G1.
- Tally: tally.cjs classing; per-question per-repeat classes saved to bq-1204\tally.json; D, CI, W, SW, categories by one script
  written and unit-checked on a synthetic verdict set (known D) before the night.

## 5. Abort / void rules
| Event | Detection | Action |
|---|---|---|
| WoW at start | tasklist Wow.exe | wait (2-min polls) until it exits; the wait eats the night's time |
| WoW or another GPU user mid-block | Wow.exe before any question; OR memory.used > block's post-warm-up value + 1,000 MB at a question start; OR Broadcast state changes outside blocks 7-8 | VOID the block (kept, excluded), wait for quiet (max 90 min), re-queue once at #13 |
| Model fails to load | §1.5 checks fail | retry once; second failure: that model's remaining blocks skipped, verdict INCONCLUSIVE (cause named). A Bonsai failure also counts in §3.4 |
| Request errors | >= 3 `error`/`hang` in one block | restart the runtime, VOID the block, re-queue once |
| Unload not verified | §1.5 | STOP the night (one-model-at-a-time cannot be guaranteed) |
| Thermal | cool target not reached in 180 s on 3 consecutive questions -> pause 10 min; any sample >= 90 C or start > 80 C after a pause | STOP the night |
| Time | `--stop-at HH:MM` (controller sets at launch, default 08:30 local, recorded); no block starts if (last same-kind block duration x 1.1) exceeds the time left | partial block: quality excluded, its speed samples reported only |
If the night ends early: report every completed block and every gate's state; any KEEP trigger met on completed data stands; else
INCONCLUSIVE with the list of missing blocks. The minimum for a SWITCH is blocks 1-12 minus at most one NAT repeat per model.

## 6. Outputs
bq-1204\out\<block>.json (per question: id, mode, timings, tokens, cache fields, temps, checks, detector flags, raw/spoken kept in
the file only), out\gpu.jsonl, out\cam-*.txt, run.log (numbers only), blind\KEY.json, grade\verdicts\*.json, tally.json, REPORT.md
(gate table first, then per-category, speed, memory, load, length, format, Broadcast, coding info, voids).

## 7. What the result will NOT show
- In-app behaviour: no llama.cpp leg and no early read exist in the app; a SWITCH means "build + smoke + flight", not proof.
- Natural-order speed is optimistic: in the app the leg's previous prompt is whatever it last answered (often many questions back);
  the replay gives the immediately preceding question. ER mode models the planned design, which sends a read every question.
- The ER's own cost on a back-to-back question (Ollama keeps reading an abandoned/queued read; 12-04 cancel test +1.7 s) is not re-measured.
- h40d/s50m use older system prompts; absolute budget and cue numbers from them are not app-representative.
- One grader family (Opus 5.5) and one frozen prompt; answer-style cues may unblind the grader despite tags.
- Prompts longer than 5.7k tokens (long meetings), other GPUs/drivers, Ollama or llama.cpp version changes, thinking ON, vision,
  typed chat and coding-route prompts (unreachable by the leg) are not covered.
- Broadcast load: 15 questions per model, one ordering (Broadcast first); reverse load order unproven (as 12-02).
- Executable coding is informational (n = 10, one answer each) and uses a prompt the leg never receives.
- The sampling change (explicit min_p 0, repeat_penalty 1.0 for Bonsai) makes tonight's Bonsai not identical to the 12-04 arm.
