# q4-1209 PREREG rev1.1 (re-check F1-F5 applied): pick the offline backup, Qwen3.8 Q3 (Ollama) vs Qwen4-35B-A3B GSQ-RCO (llama.cpp b13016)
rev0 written 2026-12-09 05:20 (sha 4E431D3E...). rev1 written 2026-12-09 from REVIEW-prereg.md (findings 1-11) and the controller's
rulings R1/R2. Nothing had run. The hash goes in LEDGER.md. A change to any number here after hashing voids the affected step unless an
amendment is hashed before that step runs.

## rev1 change list (finding -> change)
| # | Change |
|---|---|
| 1 | W margin +4 -> **+2** (R1); W diff 3..4 = KEEP (grey zone); table recomputed for M = 2 at variance factor 1 / 1.5 / 2.1; joint W+A rate stated |
| 2 | Standby + free-page counters; RAM cost = system (free + standby) AND llama-server private + working set; **pressure leg S1-P** (R2); "not claimed" wording |
| 3 | S1 order R0, R1, R2, R0b; bar 1,024 -> 2,048 MB vs min(R0, R0b); R0/R0b disagree > 1,024 MB = unstable |
| 4 | Paired per-id first-word rule + tail limit + cache-hit share; load rule relative to R0; tok/s over evalMs > 0; stall SUMMARY citation fixed |
| 5 | Each S3 run wrapped (throw = void); void-quality branch removed; connection errors void; onGpu false rule; second resident model (incl. the Natively app's qwen3.8) voids; attempt files kept |
| 6 | `ollama serve` hidden restart once; Broadcast-first check before every load and run of every arm (user requirement), never stopped; S0 file sizes, keep-awake, stale hog |
| 7 | Verdict files validated (keys, model pin), regrade once; usage-limit waits span a 5-hour window (cap 6 h per file); auth loss = INCOMPLETE |
| 8 | VRAM sampled through every G run; per-run peak > 15,360 = ineligible; headroom < 512 MiB = "fit marginal"; S0 baseline vs 8 Dec |
| 9 | File assignment tie rule, KEY shape, per-file buildFile id list frozen; dispatch-text note |
| 10 | Open numbers frozen (invalid R0/R0b, expected samples, guard in S1, G3 untested F*, arm names q38/g2/g3, private-MB growth) |
| 11 | BRIEF deviations resolved (Broadcast via 6 + user requirement; margin via 1) |

## 0. Fixed setup (unchanged from 7-8 Dec unless stated)
- Prompts: q4-1206/harness/data/prompts.{b1,h40d,s50m}.json, roster.json (126 ids, unique across rosters 43+44+39; 31 follow-ups = ids
  ending in F, none in b1).
- Clients: q4-1206 clients.mjs unchanged. llama: temp 0.7, top_p 0.8, top_k 20, presence 1.5, min_p 0, repeat 1.0, thinking off,
  max_tokens 1024. Ollama: qwen3.8-27b:ud-q3_k_xl with the existing OPTIONS (Modelfile gives repeat 1 / min_p 0). Timeouts 30 s / 60 s.
- No sampling seed is sent (as 7-8 Dec): each request, a retry included, is an independent draw. "Next seed" in BRIEF = this.
- Replay: NAT mode, app spoken-answer chain (app-chain.mjs), one HTTP retry after 10 s for hang/error (replay.mjs), "Say OK" warm-up.
- Thermal / WoW rule: run-g makeCtx (wait <= 3 min above 75 C; >= 90 C or WoW voids the run).
- Statuses: ok | empty | hang | error. empty = HTTP ok but no first token, or the chain leaves spoken text empty (replay.mjs:49-50;
  the 8 Dec R20 case: offers + cues only). Hole = a final record whose spoken text is empty after trim (export/tally definition).
- Verdicts: gates.mjs classOf: wrong 'w' = correctness 0 or on_topic 0; acceptable 'g' = 2 and 2; else weak 'k'. A hole is neither
  acceptable nor wrong; a missing verdict REFUSES the tally (never dropped, never counted).
- llama.cpp b13016, port 8091. Base flags R0 (night-q2 as flown): `-ngl 99 -c 16384 -fa on -b 2048 -ub 1024 -np 1 --cache-ram 24576 --jinja`.
- Arm names everywhere: q38, g2, g3 (never A/B/C; 'B' is the harness llama slot).
- **Broadcast check (user requirement; every GPU unit):** before EVERY model load and EVERY run of every arm, q38 included, in this order:
  NVIDIA Broadcast process alive, camera reader (night-q2 ffmpeg) alive, eye-contact effect 'on'; only then the model loads.
  Failure -> restore once (start Broadcast if absent, restart the camera reader, wait <= 60 s for 'on') -> still failing = that unit
  (S1 config, S2 gate, S3 run) INCONCLUSIVE. Broadcast is never stopped by us (night-q2's stopBroadcast is removed); the camera reader
  stays up all night. Effect state at each unit's end is recorded; 'off' at the end voids the unit (INFRA).
- **Foreign resident model:** the Natively app is left open with its Qwen fallback on, so it may load qwen3.8 in Ollama by itself.
  /api/ps is polled every 2 s during S1, S2 and G runs; during q38 runs our llama-server pid is checked and /api/ps must show only
  qwen3.8. Before a G load a resident Ollama model is unloaded (keep_alive 0; the app is not touched) and recorded. A second resident
  model during a unit voids it (INFRA, rerun once); every detection is recorded with time and model name. (A request from the app to
  the same qwen3.8 during a q38 run is not detectable: residual risk.)

## S0 Preflight (any failure: wait 10 min, retry once; second failure = STOP, no GPU step runs, reported INFRA)
- Broadcast check as in section 0 (S0 may start Broadcast if absent). We never start/close Chrome or Natively.
- Ollama answers /api/version (version recorded); if not: start `ollama serve` hidden once (the same 0.40.x binary), wait 30 s,
  re-check; still down = INFRA. The same restart-once applies before each q38 run. Nothing resident in /api/ps after unload.
- No process listening on 8091 except our own natively-models llama-server (ours is stopped by path; a foreign one = STOP, never killed).
- Model files present at exact sizes: GSQ-RCO-Q2_K_XL-00001-of-00002.gguf 14,462,927,136 B; GSQ-RCO-IQ3_XXS-00001-of-00002.gguf
  15,537,914,144 B; the table 21,760,487,616 B under BOTH names GSQ-RCO-Q2_K_XL-00002-of-00002.gguf and GSQ-RCO-IQ3_XXS-00002-of-00002.gguf.
- Free disk on C: >= 10 GB. Keep-awake requested for the orchestrator's lifetime. A stale hog of ours (pid file + our script path)
  is killed. Recorded (names + MB only): GPU MiB used (reported vs 8 Dec's 1,029 MiB), available RAM MB, top-10 processes by working set.

## S1 RAM test on GSQ Q2_K_XL (four fresh loads, order R0, R1, R2, R0b; Ollama unloaded)
| Config | Flags |
|---|---|
| R0, R0b | R0 base flags (R0b = R0 again, fresh load, last) |
| R1 | R0 + `-lm none` |
| R2 | R1 with `--cache-ram 2048` |
- The 20 prompts, in this order for every config (10 shortest / 10 longest system+user by roster; ~20.2k-24.9k chars):
  `EF04 RH19 R15 S1Q01F RE02 RH11 R02F R02 S1Q08F S2Q09F RE18 RE13 R28F R01 S2Q06F S2Q01 RE07 RE12 S2Q08F R26`
  (b1: EF04 RE02 RE18 RE07 short, RH19 RH11 RE13 RE12 long; h40d: R15 R02F R28F short, R02 R01 R26 long; s50m: S1Q08F S2Q06F
  S2Q08F short, S1Q01F S2Q09F S2Q01 long). R20 (the 8 Dec empty) is deliberately not included.
- Per request: first word ms (fwOf: no first word or first attempt not ok = +Infinity), gen tok/s = evalTokens / evalMs (records with
  evalMs > 0), prefill tok/s = promptTokens / promptMs (reported), promptTokens, status. The S3 empty-answer guard is active: a guarded
  retry that ends ok counts as ok, but its first word is +Infinity.
- Load = loadModel ms (spawn to /health 200 + 3 s). The load check (onGpu, memory path, fileMB 12.96e9 B) must be true.
- Sampling every 2 s, from 60 s before spawn (nothing resident) to 10 s after the last request, -> ramlog-<cfg>.csv:
  `\Memory\Available MBytes`, `\Memory\Free & Zero Page List Bytes`, `\Memory\Standby Cache Normal Priority Bytes` +
  `\Memory\Standby Cache Reserve Bytes` + `\Memory\Standby Cache Core Bytes` (= standby), `\Memory\Modified Page List Bytes`,
  `\Memory\Page Reads/sec`, `\Memory\Pages Input/sec`, our llama-server (pid / path under natively-models) WorkingSet64 + PrivateMemorySize64 MB.
- Expected samples = floor(window_ms / 2,000); a window with < 90% of them = RAM metric INVALID for that config.
- **RAM cost, two numbers, both reported and both deciding:**
  - Sys cost (MB) = median (free + standby) over the 60 s pre-load window - 10th percentile of (free + standby) over the request window
    (first request start to last request end). Free-only drop is reported beside it (standby relabelling shows as a gap between the two).
  - Proc cost (MB) = median llama-server working set over the request window; private median/max reported beside it.
  - Reported, not deciding: min available, page reads/s and pages input/s p50/p90, modified list.
- **No-regression vs a reference (all must hold):** 20/20 ok; median over the 20 ids of (fw_cfg,i - fw_ref,i) <= max(0.15 x p50_ref,
  100 ms); max first word <= max(1.5 x max_ref, max_ref + 1,000 ms) and <= 8,333 ms; cache-hit share (promptTokens <= 4,000) within
  2 requests of the reference's; mean tok/s >= 0.95 x ref; load <= min(60,000, max(1.5 x load_ref, load_ref + 5,000)) ms; onGpu true;
  RAM metric valid.
- **Selection (deterministic):** R0 or R0b RAM-invalid, failing twice to load/run, not 20/20 ok, or |sys cost R0 - sys cost R0b| > 1,024 MB = RAM metric UNSTABLE: F* = R0,
  "RAM concern open". Otherwise F* = R0; then R1, then R2: it replaces F* if it passes no-regression against BOTH R0 and R0b AND its sys
  cost <= min(sys R0, sys R0b) - 2,048 MB AND its proc cost <= min(proc R0, proc R0b) - 2,048 MB AND (if F* is already R1) its sys and
  proc costs are each <= F*'s - 2,048 MB. The result is provisional F*; S1-P decides whether it stands.
- **S1-P pressure leg** (only after R0..R0b; Broadcast check before each load): R0-P then F*-P, each a fresh load, same 20 prompts in the
  same order. If provisional F* = R0, only R0-P runs (reported, nothing to decide).
  - Hog (harness-owned node process): allocates 256 MB Buffers and writes every 4 KiB page; target system Available = 3,072 MB,
    tolerance +/- 512 MB: grows one block while Available > 3,584, frees one block while Available < 2,560, never grows while
    Available < 2,048; hard cap 12,288 MB. 1 s tick, at most one 256 MB block per tick, Available read by the hog itself (os.freemem); blocks filled with random bytes (defeats memory compression); ALL blocks freed at once if Available < 1,024 MB; no growth while % Committed Bytes In Use >= 85%. No page locking, no action on any other process (Windows may trim the user's apps as a side
    effect; nothing is closed).
  - The hog starts after load + warm-up, reaches the band (or its cap) before the first prompt (<= 120 s; not reached by then = the prompts start anyway and the validity rule decides), holds through the last
    request, and is killed in `finally`, on any harness error, on orchestrator exit, and by its own 20-min lifetime / parent-pid check.
    Pid file kept for S0's stale-hog check.
  - R0-P runs at R0's natural Available, which can sit below the hog band (0.6-3.7 GB on 8 Dec): a harsher reference. Report R0-P Available p50
    and share of samples < 2,560 MB (residual risk). Absolute caps still apply to F*-P: 20/20 ok, max first word <= 8,333 ms.
  - Leg valid if >= 80% of request-window samples have Available <= 3,584 MB. Invalid = rerun that leg once; still invalid = pressure
    untested -> F* = R0.
  - F*-P must pass no-regression against R0-P (rules above, RAM cost not used). Fail = **F* = R0**, and the report says "F* fell back to
    R0 under pressure". Reported: first word p50/p90/max and prefill tok/s p50 (records with promptTokens > 4,000) under pressure for both,
    hog size reached, Available in band %, page reads/s p90.
- Failure: a load error / health timeout / void in a config = retry once. R0 or R0b failing twice = unstable (above); R1/R2 failing twice =
  excluded from selection. S1 never stops the night.
- S1 runs on Q2_K_XL only: G3 runs with F* (plus -ub 512) that S1 never tested on IQ3_XXS; only its gate covers it.

## S2 Fit gates with F* (the apps the user left open hold VRAM, so both are re-gated)
| Arm | File 1 | -ub | load check fileMB | SAMPLER_MIN_RISE_MIB | expected riseMB (report check) |
|---|---|---|---|---|---|
| g2 | GSQ-RCO-Q2_K_XL-00001-of-00002.gguf | 1024 | 12,960,000,000 B | 11,124 | ~13,315 |
| g3 | GSQ-RCO-IQ3_XXS-00001-of-00002.gguf | 512 | 14,030,000,000 B | 12,042 | <= ~14,325 (measured at -ub 1024) |
- night-q2 gate-0 logic: 10 b1 requests (first 10 ids), peak GPU <= 15,360 MiB, onGpu true, 10/10 ok (guard active), effect 'on' at the
  end; sampler-incomplete / load throw / void = INCONCLUSIVE, retried once automatically. PASS and FAIL are final. Changed from night-q2:
  Broadcast check before the load (section 0), Broadcast never stopped after the gate.
- Order g2 then g3. FAIL or INCONCLUSIVE twice = arm excluded (reported). Both excluded = no S3 runs; outcome KEEP (both FAIL) or
  INCONCLUSIVE (any INCONCLUSIVE); report. Expected g3 peak ~15,476 minus the unmeasured -ub 512 saving: thin.

## S3 Comparison runs (one model resident at a time: stop llama-server / unload Ollama before each load; each run = fresh load)
- Per arm: fu = 31 follow-ups x 4 runs (repeats 1-4); full = 126 x 2 runs (repeats 1 and 3, plan.mjs rosterOrder). 376 answers per arm.
- Order (an excluded arm's slots are skipped, the rest keep their order):
| Pass | 1 (q38 g2 g3) | 2 (g3 g2 q38) | 3 (q38 g2 g3) | 4 (g3 g2 q38) | 5 (q38 g2 g3) | 6 (g3 g2 q38) |
|---|---|---|---|---|---|---|
| Run | fu r1 | fu r2 | full r1 | full r3 | fu r3 | fu r4 |
- Run ids `<arm>-fu1..4`, `<arm>-full1` (repeat 1), `<arm>-full2` (repeat 3). Flags: g2 = F*; g3 = F* with -ub 512.
- Broadcast check (section 0) before each load and run.
- Empty-answer guard (harness, identical for all arms): a record whose status is empty is re-asked once at once (same prompt, a fresh
  draw). Both attempts are kept (`guard.first` = status, ttft, words, offers/cues counts). The retry is the graded record; its
  first word counts as +Infinity (the user saw nothing in time). Guard fires are counted per arm and per run.
- Each run is wrapped: a throw (llama-server exited, health timeout, Ollama fetch failure) is a void (INFRA); the night continues.
- Void (INFRA, rerun once; voided twice = run INCONCLUSIVE): thermal, WoW, request-errors, throw, short, a second resident model,
  Broadcast off at the end, > 2 records with final hang/error, or any final error of a connection class (ECONNRESET, ECONNREFUSED,
  fetch failed). The inherited void-quality branch (notOk > 2 || holes > 2) is REMOVED: holes and empties after the guard are RESULTS
  and never void or rerun a run.
- A G run whose load check is onGpu false = void (INFRA, VRAM state), rerun once; twice = arm ineligible ("fit not held"). q38's
  psFullyOnGpu is recorded and reported.
- VRAM sampler runs through every G run: per-run baseline and peak recorded; any G run peak > 15,360 MiB = arm ineligible ("fit not held").
- Attempts: each attempt is written to `<id>.a<n>.json`, the complete one copied to `<id>.json`; on start the runner counts
  `<id>.a*.json`, so a third attempt (after a crash) makes the run INCONCLUSIVE.
- RAM logging (S1 counters) continues through S3; per run reported: sys cost, llama-server private MB start->end growth, page reads p90.

## S4 One blind grading batch
- Every graded answer of every arm in one batch. Holes are not sent (counted from KEY).
- Files: N answers -> F = max(ceil(N / 40), max copies of one id) files (3 arms: 1,128 -> 29, max copies 18; 2 arms: 752 -> 19, max 12).
  Items are shuffled with seed 12091, then each goes to the smallest file (fewest items, ties to the lowest file index) that does not yet
  hold that id. Random 6-hex tags; KEY = tag -> {id -> {arm, run id, repeat, roster}} in blind/, outside grade/. The tally calls
  buildFile with each file's own sent-id list.
- Grading order: seeded shuffle, seed 12092. Graders: run-graders.mjs as 8 Dec: claude-grader.cjs, frozen interview60.grader-prompt.md,
  `--model claude-opus-5-5`, `--setting-sources project,local`, `--strict-mcp-config`, ONE AT A TIME.
- After each grader: verdict keys must equal the file's item ids exactly, and the model in the result JSON must equal the pin. Otherwise
  the file moves to verdicts-bad/ and is regraded once; a second failure = grading INCOMPLETE. The record names the model per file.
- Usage/rate limit: wait 15 min, 30 min, then 60 min repeatedly, cumulative cap 6 h per file (spans a full 5-hour window); past the cap =
  STOP, INCOMPLETE, resumed by the controller's heartbeat. Auth loss (exit 3) = INCOMPLETE, resumed in the morning; never a decision.

## S5 Tally and decision (per arm: W = wrong, A = acceptable, H = holes, over its 376 answers)
Eligibility of a GSQ arm (all): passed S2; all 6 runs complete; H = 0; no hang and no model-attributable error after retry and guard;
fit held (no onGpu-false twice, no run peak > 15,360 MiB); first-word p90 over its 376 NAT records <= 8,333 ms (the app's Qwen slot).
1. A GSQ arm QUALIFIES if eligible AND **W_G <= W_38 + 2** AND A_G >= A_38 - 13.
2. Outcome: REPLACE if at least one arm qualifies. KEEP Qwen3.8 if no arm qualifies and every GSQ arm reached a final non-qualifying
   result (gate FAIL, ineligible, or rule 1 failed). An eligible arm with W_G - W_38 = 3 or 4 is reported as **KEEP (grey zone)**:
   Qwen3.8 stays tonight; a further night could resolve it. INCONCLUSIVE otherwise (q38 incomplete, an arm INCONCLUSIVE that could still
   have qualified, grading incomplete, S0 STOP).
3. Both qualify: the one with fewer wrong if |W_g2 - W_g3| >= 5; else higher acceptable if |A_g2 - A_g3| >= 13; else lower first-word
   p50 if the gap >= 100 ms; else lower gate peak MiB.
- A REPLACE arm with headroom (15,360 - max of gate and run peaks) < 512 MiB is labelled "fit marginal".
- Reported, not deciding: per run and roster g/k/w/holes; W + H; ids wrong in >= 2 runs (checked by hand); guard fires; first word p50/p90;
  tok/s; load; answer words; gate peak, run peaks, riseMB, headroom; S0 GPU baseline vs 1,029 MiB; RAM per run; the S1 and S1-P tables.

## Calibration (numbers carried in; normal approximation, continuity 0.5; P = probability the W rule passes = REPLACE side)
- Wrong rates: Q38 7/376 (full 6/252 + fu 1/124) = 1.9%; G2 12/376 (8 + 4) = 3.2%; IQ2_XS 16/376 (12 + 4) = 4.3%. Pooled Q38+G2 2.5%.
- Equal arms at 2.5%: SD(W_G - W_38) = sqrt(2 x 376 x 0.025 x 0.975) = 4.3. Variance factor for run clustering: rev0 used 1.5; the
  cited per-run spreads imply ~2.1 (IQ2_XS {9,3} x3.2, Q38 {1,5} x2.7, G2 {3,5} x0.5; one df each) -> SD 6.2.
| True (G vs Q38, wrong of 376) | P(W rule), M = 2, factor 1 / 1.5 / 2.1 | P(W and A rules), factor 1 / 1.5 / 2.1 | rev0 M = 4, factor 1 / 1.5 |
|---|---|---|---|
| equal (9.5 vs 9.5) | 0.72 / 0.68 / 0.66 | 0.62 / 0.58 / 0.56 | 0.85 / 0.80 |
| G2 as observed (12 vs 7) | 0.28 / 0.32 / 0.34 | 0.24 / 0.27 / 0.29 | 0.45 / 0.46 |
| double (14 vs 7) | 0.16 / 0.21 / 0.25 | 0.14 / 0.18 / 0.21 | 0.29 / 0.33 |
| IQ2_XS-like (16 vs 7) | 0.08 / 0.13 / 0.17 | 0.07 / 0.11 / 0.15 | 0.17 / 0.22 |
| triple (21 vs 7) | 0.01 / 0.03 / 0.06 | 0.01 / 0.03 / 0.05 | 0.03 / 0.07 |
  (W and A column assumes equal acceptable rates: P(A rule) = 0.856.) **False KEEP of an equal arm (W+A combined) = 0.38 / 0.42 / 0.44**;
  of that, the grey zone (diff 3-4) takes 0.13 / 0.12 / 0.11. Why M = 2 (controller R1): wrong answers come first, but the GSQ speed gain
  (2.5-3x) is the reason for the test; M = 2 keeps a doubled-rate arm replacing Qwen3.8 at <= ~25% (W rule) while an equal arm still
  replaces more often than not (0.56-0.62). M = 1 would cut double to 11-19% but reject an equal arm ~45-50%; M = 4 let double through ~1/3.
- Acceptable: p = 518/752 = 0.689; SD(A_G - A_38) = sqrt(2 x 376 x 0.689 x 0.311) = 12.7. Cross-check: the 7 Dec run-to-run spread 6-7
  per 126 gives SD ~4.6 per run (binomial 5.2), so binomial holds. K = 13 (~1 SD): equal arms fail 14%; 20 worse passes 30%; 30 worse 10%.
- g2 vs g3: SD(W_g2 - W_g3) at 3.2% = 4.8; band 5 (~1 SD). Acceptable band 13 as above.
- S1 timing: paired per-id differences on identical ids/order. p50-level spread on identical sets was 6 ms (832 vs 838) and 46 ms
  (704-750) = <= 6%; the +15% / 100 ms bar is >= 2x that. tok/s medians spread 70.8-71.4 (< 1%) vs a 5% bar. The stall SUMMARY's
  "later all p50 2391 vs 1110" for -lm none is a mix artefact (laterBigN 7 vs 3); compare laterSmall 941 vs 1,026 and laterBig 2,470 vs
  2,488 ms: no -lm none regression shown at idle.
- S1 RAM: idle available on 8 Dec, 10-min range p50 169 MB, p90 690 MB; 2,048 MB is 3x that p90 and ~5x below the ~10 GB 7 Dec effect;
  R0/R0b agreement 1,024 MB catches app drift larger than the idle p90.
- Same batch: all arms are graded together and mixed in every file, so batch drift (up to 8/110 between batches) shifts all arms alike.
  "Within noise" tonight: |W_G - W_38| <= 2 (decision), 3-4 grey (SD 4.3-6.2); |A_G - A_38| <= 13 (SD 12.7); printed beside every difference.

## What each outcome means, and what is NOT claimed
- REPLACE <arm>: that GSQ build is not shown to be wrong more often than Qwen3.8 beyond +2 of 376, is not clearly weaker, fit beside
  Broadcast through every run, and met the slot latency with no empty answer after the guard. A recommendation to the user only: no app,
  MAIN or runtime change. If its guard fired > 0 times, the report says the app would need an equivalent retry before any switch.
- KEEP Qwen3.8 (incl. grey zone): no GSQ build met the bar (the failing condition is named). It does not prove GSQ is worse.
- INCONCLUSIVE: no decision; Qwen3.8 stays by default, unconfirmed; the blocking cause is named.
- RAM: the report states only what was measured (sys cost, free-only drop, proc WS/private, S1-P first word / prefill under ~3 GB
  Available). Never written: "RAM concern fixed". F* is "selected tonight at idle and under the S1-P pressure level", nothing more.
- Not claimed: model equality (P(REPLACE) of a doubled arm is 0.14-0.21, not 0); in-app behaviour, app timings or the Ollama vs llama.cpp
  runtime switch; vision, thinking on, MTP; cold-boot stalls; pressure other than the S1-P band; RAM effects beyond tonight's machine
  state; absolute numbers comparable to 7-8 Dec (different batch and mixed files).

## Failure handling
- INFRA (load error, health timeout, Ollama down after restart-once, ECONNREFUSED/ECONNRESET, thermal, WoW, request-errors, throw,
  Broadcast off, second resident model): the step/run retries once as above (Broadcast: restore once, then INCONCLUSIVE); twice =
  INCONCLUSIVE for that unit, never FAIL and never PASS. RESULTS (wrong, holes, guard fires, gate or run peak over limit, onGpu false
  twice, slow p90) are never retried.
- Rerun-safe markers (night-q2 style): complete runs and final gates are skipped on resume; attempt counts come from `<id>.a*.json`.
- Grading: S4 rules; the tally never runs partially.
- Void: a frozen number changed after the hash without an amendment; a prompt not byte-identical to the data files; a grader model other
  than the pin (that file regraded once).

## Residual risks
- Ollama presence_penalty: whether Ollama 0.40.x honours it for Qwen3.8 is unproven, so q38 vs G compares the runtimes as deployed.
- Apps left open (Chrome, Natively) vary in VRAM and RAM over the night; R0b and interleaving bound it, neither removes it. The app may
  send its own requests to qwen3.8 during a q38 run (undetectable).
- S1-P order is fixed (R0-P before F*-P); drift between the two legs is not cancelled. The hog pressure is synthetic (one process, one
  band), not an interview's Chrome call.
- Same-batch grader still drifts within a night; mixing arms spreads it. Mixed files give graders a different context from 7-8 Dec; the
  frozen dispatch text still says "grading one arm" (kept verbatim, inaccurate).
- Clustering factor (1.5-2.1) rests on three run pairs with one df each; the table brackets it.
- Load check uses the memory path (~2 GB slack for a partial CPU offload); riseMB is reported against the S2 table.
- S1 is ~20 requests per config: long-run prompt-cache growth is seen only in S3's private-MB growth, not in the selection.
