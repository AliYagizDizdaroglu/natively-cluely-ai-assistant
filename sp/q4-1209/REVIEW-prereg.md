# REVIEW of q4-1209 PREREG.md (fresh Opus reviewer, no dialogue, 2026-12-09)

Read: BRIEF.md, PREREG.md (sha 4E431D3E... in LEDGER), q4-1207 gsq/PREREG-gsq.md + amend1, fu/PREREG.md + REVIEW.md, stall/SUMMARY.md
(+ stall/summarize.mjs output, numbers only), LEDGER.md; code: night-q2/{run-g,env-g,export-g,tally-g,night}.mjs, grade/run-graders.mjs,
fu/run-fu.mjs, q4-1206 clients.mjs, replay.mjs, gates.mjs buildFile, grade-kit/export-lean.mjs. Nothing run; no .env, no answers read.

## Verdict: GO-with-fixes

The calibration arithmetic is correct (recomputed below). The structure (same-night arms, one mixed blind batch, interleaved passes,
pre-frozen numbers) is sound and implementable. Two rules do not serve the request as written, though. (1) The wrong-answer margin
tolerates a doubled wrong rate about 1 time in 3. (2) The RAM test can declare "fixed without regression" without ever testing the
condition the regression would show up in. Several unattended-night paths also end in INCONCLUSIVE, or worse in a silent pass, where a
rule would decide them. Every fix below is text or rule only. Because nothing has run, apply them as PREREG rev1 and put the new hash
in LEDGER before S0.

## Arithmetic check (normal approximation, continuity 0.5; P = probability that the W rule passes, i.e. REPLACE-side)
Recomputed and matching the PREREG: wrong rates 7/376 = 1.86%, 12/376 = 3.19%, 16/376 = 4.26%, pooled 19/752 = 2.53%; SD 4.28,
x sqrt(1.5) = 5.24. Table M = 4: 0.85/0.80, 0.45/0.46, 0.29/0.33, 0.17/0.22, 0.03/0.07. M = 3: 0.79-0.75 equal, 0.22-0.26 double.
Acceptable: 518/752 = 0.689, SD 12.69; K = 13 -> 14% / 30% / 10%. G2 vs G3 SD 4.83. All correct.

Two things the calibration omits:
- **The cited clustering evidence implies a variance factor of about 2, not 1.5.** Per-run full wrongs against the binomial variance:
  IQ2_XS {9,3} gives 18 vs 5.7 (x3.2), Q38 {1,5} gives 8 vs 2.9 (x2.7), G2 {3,5} gives 2 vs 3.9 (x0.5). The pooled factor is about 2.1,
  each from 1 degree of freedom.
- **The joint probability is never stated.** For equal arms, REPLACE = P(W rule) x P(A rule) = 0.85 x 0.86 = 0.73. So an equal arm is
  falsely KEPT about 27% of the time, not 15-20%.

P(W rule passes) by margin, at variance factors 1 / 1.5 / 2 / 3:

| True (G vs Q38 of 376) | M = 4 (registered) | M = 2 | **M = 1 (proposed)** | M = 0 |
|---|---|---|---|---|
| equal 9.5 vs 9.5 | .85/.80/.77/.73 | .72/.68/.66/.63 | **.64/.61/.60/.58** | .55/.54/.53/.53 |
| G2 as observed 12 vs 7 | .45/.46/.47/.47 | .28/.32/.34/.37 | **.21/.25/.28/.32** | .15/.20/.23/.27 |
| double 14 vs 7 | .29/.33/.35/.37 | .16/.21/.24/.28 | **.11/.16/.19/.24** | .07/.12/.15/.20 |
| IQ2_XS-like 16 vs 7 | .17/.22/.25/.29 | .08/.13/.16/.21 | **.06/.10/.13/.18** | .04/.07/.10/.15 |
| triple 21 vs 7 | .03/.07/.10/.14 | .01/.03/.06/.10 | **.01/.02/.04/.08** | .00/.02/.03/.07 |

## Findings

### 1. HIGH: the margin +4 reverses the stated priority (S5 rule 1; Calibration)
- At M = 4, an arm with double Qwen3.8's wrong rate REPLACES it 29-37% of the time (37% after the A rule's 0.86 is applied: about 31%).
  An arm at G2's observed rate REPLACES it 45-47%. An equal arm is wrongly KEPT 15-27%.
- The request says a false answer is worse than a weaker answer. That makes false-REPLACE the costly error and KEEP the safe default
  (Qwen3.8 is the incumbent and has the lowest wrong rate in every comparison so far: 6 vs 12, 1 vs 4, and 6 vs 8 across batches).
- The +4 was inherited from the fu/gsq checks, which asked a different question ("did the 7 Dec effect reproduce?"). It was not
  derived for a replace decision.
- Change S5.1 `W_G <= W_38 + 4` to **`W_G <= W_38 + 1`**.
- Replace the Calibration paragraph from `| True rates ...` to `... near 1 in 5.` with the table above.
- Add the sentence: "M = 1 bounds a false REPLACE of a doubled-rate arm at 11-19% (variance factor 1-2) and of an IQ2_XS-like arm at
  6-13%. It pays with a false KEEP of an equal arm of 36-42% on W alone (about 45-50% with the A rule). This trade is chosen because
  KEEP is the safe error under the stated priority."
- Add to S5.2: "W_G - W_38 in 2..4 is reported as **KEEP (grey zone)**: Qwen3.8 stays tonight, and a further night could resolve it."
- Change "Same batch ... |W_G - W_38| <= 4" to "<= 1 (decision); 2..4 grey".
- Optional, if the controller weights the speed and acceptable gains more heavily: M = 2. Its numbers are in the table (double
  16-24%, equal false-KEEP about 28-37% on W alone). M = 4 should not stay.

### 2. HIGH: S1 can declare "RAM fixed, no regression" without testing the regression it risks (S1; Not claimed)
- **The available-RAM metric is fooled by accounting.** `\Memory\Available MBytes` counts standby pages.
  - Under R0 (mmap) the table pages sit in llama-server's working set and count as not available. They are clean and can be trimmed.
  - Under `-lm none` the same table reads go through the file cache, which is standby and counts as available.
  - So an R1 "gain" of about 10 GB can be mostly relabelling (working set moved to standby) and not less physical demand.
  - The 7 Dec data fits this: available 12.5 GB with V1 against 1.3 GB with V0, at the same page faults on the first request
    (146.6k vs 150.3k).
- **The regression mode is untested.** The q4-1206 stall conjecture is that memory pressure evicts the table, which causes paging stalls.
  Under R1 the table lives only in standby, which is the first memory to be repurposed, so R1 plausibly makes that stall *more* likely.
  S1 runs on a quiet machine (Ollama unloaded, nothing competing), so it cannot see this.
- **Fix, preferred:** add an S1-P pressure leg after the idle legs.
  - Text: "S1-P: R0 and the provisional F* (only if F* != R0), each a fresh load. A hog process (node; 256 MB Buffers, every 4 KiB page
    written) grows until system Available <= 3,072 MB or the hog holds 12,288 MB, whichever comes first. It never grows while Available
    < 2,048 MB. It holds through the same 20 prompts and is killed in `finally` (its pid is recorded; S0 kills a stale hog pid of ours).
  - "No-regression of F*-P against R0-P uses the S1 rules plus finding 4's tail rule. If it fails, F* = R0 and the RAM concern stays open.
    Page reads/s p90 and the hog's achieved size are reported."
  - "The user's open apps may be paged out; nothing is closed."
- **Also log and report** `\Memory\Standby Cache Normal Priority Bytes`, `\Memory\Free & Zero Page List Bytes`, `\Memory\Modified Page
  List Bytes` and `\Memory\Pages Input/sec`.
- **Fix, minimum, if S1-P is not adopted:**
  - Add to "Not claimed": "S1 selects flags on a quiet machine. Under memory pressure the flags are untested. Available-MB gains under
    -lm none are partly standby accounting."
  - Word the outcome "RAM held by llama-server reduced (idle)", never "RAM concern fixed".

### 3. MED: S1 order and app drift can manufacture a RAM win or a timing pass (S1 order, selection)
- R0 always runs first.
  - A cold file cache costs R0, not R1 or R2: 7 Dec V0 load 1 took 34 s against 11 s later, and the first request was +1.2 s.
  - Chrome or Natively growing or shrinking during one config's window shifts that config's cost. The 8 Dec idle p90 noise was 690 MB
    over 10 minutes, but a tab or video event can be larger.
- Change the order to **R0, R1, R2, R0b** (R0b = R0 again, fresh load).
- Selection text: "A config qualifies only if its cost <= min(cost R0, cost R0b) - 2,048 MB, and it passes no-regression against
  BOTH R0 and R0b."
  - "If |cost R0 - cost R0b| > 1,024 MB, the RAM metric is unstable: F* = R0 and the RAM concern is open."
- Change the bar 1,024 to **2,048 MB**. It is still 5x below the about 10 GB effect seen on 7 Dec, and 3x above the idle p90.

### 4. MED: the S1 timing statistic is fragile and blind to tails (S1 no-regression)
- The p50 of 20 values from a bimodal mix (cache-hit about 0.9 s, full prefill about 2.5 s; stall laterSmall 1,026 vs laterBig 2,488)
  is the average of the two boundary items. One request moving across the boundary swings it by about 50%.
- The rule also checks no tail, and a tail is exactly how a stall regression would appear.
- Note: the SUMMARY's "later all p50 2391 vs 1110" for V1 is a mix artefact (laterBigN 7 vs 3; small 941 vs 1026, big 2470 vs 2488).
  Cite laterBig/laterSmall instead, so nobody reads it as a -lm none regression.
- Replace the first-word clause with:
  - "median over the 20 ids of (fw_cfg,i - fw_R0,i) <= max(0.15 x p50_R0, 100 ms)";
  - "max first word <= max(1.5 x max_R0, max_R0 + 1,000 ms) and <= 8,333 ms";
  - "cache-hit share (promptTokens <= 4,000) within 2 requests of R0's".
- Replace `load <= 60,000 ms` with "load <= min(60,000, max(1.5 x load_R0, load_R0 + 5,000)) ms".
- mean tok/s: "over records with evalMs > 0".

### 5. MED: S3 run-failure paths are unspecified or inherited wrongly (S3 run status; S5 eligibility; Failure handling)
- **A crash kills the night.** `runSet` (run-g.mjs:139-160) does not catch a `loadModel` throw ("llama-server exited", health timeout,
  Ollama fetch failure). The process exits 2 and the orchestrator marks the step failed, so every later interleaved run is lost.
  - Add: "Each run is wrapped. A throw is a void (INFRA): rerun once, and twice is INCONCLUSIVE. The night continues with the next slot."
- **Inherited `void-quality` reruns bad runs.** run-g/run-fu void a run on `notOk > 2 || holes > 2` and rerun it, which discards an
  arm's bad draw. The PREREG says holes never void, but the inherited code does.
  - Add: "The inherited void-quality branch is removed. Only void (thermal/WoW/request-errors/throw/second-model), short, or > 2
    connection-class errors rerun."
- **Connection errors count against the model.** An error after retry with errClass ECONNRESET/ECONNREFUSED (the stall probe saw 4
  ECONNRESET in 2 ms) leaves the run "complete" (<= 2), yet it makes the arm ineligible (a final RESULT), which yields KEEP.
  - Change the eligibility clause to: "no hang and no model-attributable error after retry and guard. A final error of a connection
    class (ECONNRESET, ECONNREFUSED, fetch failed) voids the run (INFRA, rerun once)."
- **onGpu false in S3 is unspecified.** Add: "A G run whose load check is onGpu false is void (INFRA, VRAM state), rerun once. Twice
  makes the arm ineligible ('fit not held'). Q38's psFullyOnGpu is recorded and reported."
- **A second resident model is detected but its consequence is not stated.**
  - Change it to: "/api/ps is polled every 2 s during G runs, and our llama-server pid is checked during Q38 runs. Any foreign resident
    model voids that run (rerun once)."
  - The Natively app is left open with its Qwen fallback on by default, so the app may load qwen3.8 itself.
- **Attempts are lost and miscounted.**
  - Attempt 2 overwrites attempt 1's file. Add: "each attempt is written to `<id>.a<n>.json`; the complete one is copied to
    `<id>.json`."
  - Attempt counts restart on a crash. Change "run.log is checked" to "the runner counts `<id>.a*.json` files on start".

### 6. MED: unattended infrastructure (S0, S2, S3)
- **Ollama down.** 8 Dec lost a step this way, and the fix was a manual `ollama serve`.
  - Add: "If /api/version fails at S0 or before a Q38 run: start `ollama serve` hidden once (the same 0.40.x binary), wait 30 s, re-check.
    Still down = INFRA."
  - Ollama is not one of the user's apps named in the BRIEF.
- **Broadcast is contradictory.** S0 STOPs if Broadcast is not running. The "unchanged" gate-0 logic *starts* Broadcast and then *stops*
  it after the gate (run-g.mjs:79,109), which would leave S3 running without Broadcast.
  - Replace with: "S0 may start Broadcast if absent (as night-q2 did) and never stops it. The gate's stopBroadcast is removed. Broadcast
    or camera not alive at a gate is INCONCLUSIVE, and not alive at an S1 config start voids that config."
  - The camera reader stays up for the whole night.
- **Missing preflight checks.** Add to S0:
  - all model files present at the expected sizes: Q2_K_XL file 1 14,462,927,136 B; IQ3_XXS file 1 15,537,914,144 B; the table
    21,760,487,616 B under BOTH -00002 names;
  - keep-awake requested for the orchestrator's lifetime;
  - no stale hog (finding 2).

### 7. MED: grading can stall or end INCOMPLETE overnight (S4; Failure handling)
- **Usage-limit waits are too short.** run-graders waits 30 min x 3 retries = 1.5 h, then STOPS. A 5-hour window can need about 5 h, and
  29 Opus files of about 40 items are likely to hit it.
  - Change to: "waits 30 min, up to 11 times (>= 5.5 h) per file. A STOP is resumed by the controller's heartbeat, and the tally never
    runs partially."
- **A partial verdicts file counts as done.** run-graders skips any tag whose file exists, so a grader that wrote half its verdicts makes
  the tally REFUSE, with no automatic repair.
  - Add: "After each grader: the verdict keys must equal the pairs items, and the result JSON's model must equal the pin. Otherwise move
    the file to verdicts-bad/ and regrade once. A second failure is INCOMPLETE."
  - The model-pin regrade in S4 is not in run-graders today, so this makes it explicit.
- **Auth loss.** Exit 3 (token missing) stops grading. State that this is INCOMPLETE and resumed in the morning, never a decision.

### 8. MED: the fit gate holds for one 10-request snapshot of a moving VRAM state (S2; outcomes)
- Chrome and Natively VRAM vary. A gate PASS early in the night does not show fit in the 2-4 h of S3 that follow, or in an interview
  (Chrome running a call).
- Add to S3: "the sampler runs through every G run. Per-run peak and baseline are recorded. Any G run peak > 15,360 MiB makes the arm
  ineligible ('fit not held')."
- Add to the report: the S0 baseline vs 8 Dec's 1,029 MiB; headroom = 15,360 - gate peak per arm. An arm with headroom < 512 MiB is
  labelled "fit marginal" in a REPLACE.
- Expected G3: about 15,476 minus the -ub 512 compute-buffer saving (unmeasured). That margin is thin.

### 9. LOW: grading design is implementable and blind, with three details to freeze (S4)
- Ids are unique across rosters: verified, 43 + 44 + 39 = 126, no duplicates. So one judge answers store per file (keyed by id) can hold
  mixed rosters.
- Max copies of one id: 18 (a follow-up: 6 per arm x 3), which is <= 29 files. For 2 arms, 12 <= 19.
- Freeze: "smallest file = fewest items, ties to the lowest file index".
- Freeze: "KEY maps tag -> {id -> {arm, run id, repeat, roster}}".
- Freeze: "the tally calls buildFile with a per-file id list (the file's sent ids)".
- The frozen dispatch text says "grading one arm", which is now inaccurate. Keep it verbatim (frozen) and note it under Residual risks.

### 10. LOW: numbers left open
- R0 or R0b RAM metric invalid -> F* = R0 and the concern is open (unstated today).
- Expected samples = floor(window_ms / 2,000).
- S1 applies the empty-answer guard, so a guarded retry counts as ok but its first word is +Infinity. Say this explicitly.
- G3 runs with F* that S1 never tested on IQ3_XXS. Only the gate covers it, so say so.
- Arm letters A/B/C collide with the harness 'B' slot (= llama). Rename them to q38/g2/g3 throughout.
- Long-run prompt-cache growth (--cache-ram 24576) is under-measured by 20 requests. Report private MB growth per S3 run.

### 11. LOW: BRIEF consistency
Consistent on: steps, eligibility, guard ("next seed" = a fresh draw), same-batch grading, the Opus pin, one model resident,
constraints. Two deviations to resolve:
- The Broadcast start/stop (finding 6).
- The margin (finding 1). The BRIEF left the margin to calibration, so changing it is within the writer's remit.

## Re-check rev1 (fresh Opus, no dialogue, 2026-12-09; read BRIEF, this review, LEDGER, PREREG rev1, night-q2 env-g.mjs Broadcast lines; nothing run, hash not recomputed)

### Verdict: GO-with-fixes (fixes are text-only; none blocks the build, F1 must be in the hog before S1-P runs)

Findings 1-11: all resolved in the text, not just listed. 1: M = +2 per controller R1 (not the +1 proposed; within remit), grey zone 3..4 = KEEP,
joint W+A stated, "within noise" line updated. 2: S1-P adopted + standby/free/modified/pages-input counters + "never 'RAM concern fixed'" (note:
sys cost = free+standby is the same accounting as Available, and proc WS is small under -lm none by construction, so both idle costs favour
-lm none; S1-P is the real arbiter, and every S1-P failure path falls back to F* = R0: safe). 3: order R0,R1,R2,R0b, 2,048 vs min, 1,024
unstable. 4: paired median, tail, cache-hit share, relative load, evalMs > 0, SUMMARY citation. 5: wrap, void-quality removed, connection
void, onGpu, foreign model, attempt files. 6: ollama restart, Broadcast never stopped, sizes, keep-awake, stale hog. 7: validation, regrade,
6 h cap, auth. 8: run-peak sampler, headroom, baseline. 9: tie rule, KEY, per-file ids, dispatch note. 10: all six frozen. 11: resolved.

Arithmetic (recomputed, per-case binomial SD x sqrt(factor), continuity 0.5, P(A) = Phi(13.5/12.69) = 0.856): every cell matches except two
rounding slips (non-deciding): triple @1.5 = Phi(-11.5/6.33) = 0.035 -> 0.03 (text 0.04); G2 joint @2.1 = 0.344 x 0.856 = 0.295 -> 0.29 (text
0.30). False KEEP equal 0.38/0.42/0.44 and grey mass 0.13/0.12/0.11 correct; "M = 1 ... 45-50%" and "P(REPLACE) double 0.14-0.21" correct.

Broadcast: section 0 covers every load and run of every arm (S1 configs, S1-P legs, S2 gates, S3 runs incl. q38); never stopped; end-'off'
voids. Note only: the harness can read the effect (Broadcast log) but cannot switch it on, so a Broadcast running with eye contact off ends as
INCONCLUSIVE units (safe; no false PASS). No new false-PASS path found in S3-S5 (every INFRA path ends INCONCLUSIVE, every RESULT path KEEP).

Fixes (exact text -> replacement, PREREG.md; rehash into LEDGER before S0):
- F1 (hog safety/validity). `No page locking, no action on any other process` -> `Control tick 1 s, at most one block per tick, Available read
  by the hog itself (os.freemem); blocks filled with incompressible random bytes (crypto.randomFillSync), so Windows memory compression cannot
  make the hog cheaper than its size; all blocks freed at once if Available < 1,024 MB; never grows while \Memory\% Committed Bytes In Use
  >= 85% (commit limit recorded at S0), so the user's apps cannot hit a commit failure. No page locking, no action on any other process`
- F2 (S1-P reference can be harsher than the F* leg). Add to S1-P reported list and Residual risks: `R0-P runs at R0's natural Available
  (8 Dec: 0.6-3.7 GB), possibly below the hog band's 2,560 floor, so R0-P may be a harsher reference than F*-P; R0-P's Available p50 and % of
  samples < 2,560 MB are reported beside the verdict. The absolute caps (max first word <= 8,333 ms, 20/20 ok) still bind F*-P.`
- F3 (unfrozen word). `R0 or R0b invalid, failed, or` -> `R0 or R0b RAM-invalid, failing twice to load/run, not 20/20 ok, or`
- F4 (unfrozen path). After `before the first prompt (<= 120 s)` add `; not reached by then = the prompts start anyway and the validity rule decides`
- F5 (cosmetic). Calibration table: triple `0.01 / 0.04 / 0.06` -> `0.01 / 0.03 / 0.06`; G2 joint `0.24 / 0.27 / 0.30` -> `0.24 / 0.27 / 0.29`.

Safety of S1-P as written (with F1): band 2,560-3,584 MB Available is no deeper than R0 itself reached on 8 Dec (0.6 GB), cap 12,288 MB
fits ~7-15 GB idle minus F*'s ~0.9 GB WS; kill paths (finally, error, exit, 20-min lifetime, parent-pid, S0 stale pid+path) are complete;
a hog death mid-leg drops the band -> leg invalid -> F* = R0 (safe). Not shown: commit headroom and pagefile size on this machine (F1 guards it).
