# REVIEW of PREREG bq-1204 (independent Opus reviewer, 2026-12-04)

**Verdict: READY WITH FIXES.** The design is sound (paired, ABBA, blind, fresh process per block, reachability read correctly from MAIN).
Two blocking items: the tally would silently drop empty/hung answers, and L1 can return KEEP on a criterion outside the user's bar
that the 12-04 data predicts will fail. Both are text fixes. Read-only review: nothing run. 12-04 numbers below come only from the
answers' metadata fields (ttft/promptTokens/promptMs/cachedTokens) and the out-*.txt timing lines.

Verified against source: qwenGate 'images' (LLMHelper.ts:3633); carriesSpokenBudget branch (:2753); QWEN_FIRST_TOKEN_MS 8333,
QWEN_START_MS 6000, QWEN_TOTAL_MS 60000 (qwenFallback.ts); OPTIONS (qwenShadow.ts:19); the Qwen Modelfile (qsmall-1204\q3.Modelfile.txt)
really does set `min_p 0`, `repeat_penalty 1`, `presence_penalty 0` (the request overrides presence to 1.5).

## Findings

### 1. BLOCKING: empty, hung and error answers never reach the grader or the tally
PREREG §2.1: "A `hang`/`error`/empty-after-filter answer = wrong (it is exported as empty and graded)."
Not true. `pairsFromAnswers` (interview60.judge.mjs:243) keeps only entries whose `spoken` is truthy, and `exportParts` (:313) also
drops pairs with no answer. An empty answer leaves the pairs file, the sidecar and the denominator entirely, so a model that hangs or
empties gets FEWER wrong answers. Its g_i also turns into a share over fewer repeats.
**Fix:** "The tally joins verdicts against the roster's full id list (43/44/39) per (model, repeat). An id with no verdict = wrong,
recorded as `missing:<reason>`. The tally asserts verdicts + missing = roster n for every file and refuses otherwise." Add an
empty-answer case to the synthetic tally unit check.

### 2. BLOCKING: L1 length is a KEEP trigger outside the user's bar, and 12-04 predicts it fails
PREREG §3.2: "L1 length | B budget-pass rate >= Q's - 10 pp (pooled) AND B median words <= 1.25 x Q's | KEEP".
The user's bar has three parts: no more wrong answers, quality within noise, first word fits. Length is not one of them, and the
grader's good class ignores delivery. On 12-04, Bonsai was within budget on 23/43 answers (53 %) against Qwen's 33/43 (77 %) and
26/43 (60 %). That is 7-24 pp lower, so L1 is the gate most likely to decide tonight's verdict, on a criterion the user never set.
**Fix:** L1 fails → verdict "SWITCH-WORTHY (CONDITIONAL: length)" if every other gate passes. The build then needs a length lever
before the smoke, and runaway answers (§3.4) still count as fails regardless. Alternatively keep L1 as KEEP and say so explicitly
to the user in the morning report's first line. Either way, freeze one of these.

### 3. SHOULD-FIX: the claimed power covers Q1 alone. An exactly-equal Bonsai passes everything far less than 94 % of the time
PREREG §1.7: "a true D = 0 passes with ~94 % (R=4) / ~87 % (R=3) probability".
The arithmetic holds for Q1 by itself: SE 0.94, and a pass needs D̂ ≥ -1.45, so Φ(1.54) = 0.94. SWITCH also needs W1, W2 and the
§3.3 flags. With equal wrong rates of ~1 % (12-04: 0-1 per 43), each model has about 4 wrong answers over 504:
- W1 fails (INCONCLUSIVE) when W_B − W_Q ≥ 3. Skellam(4,4) gives this about 19 % of the time.
- W2 "SW_B > SW_Q → KEEP" decides on 0-vs-1 counts. If each model has one coin-flip question (40 % wrong), B ends up with a stable
  wrong and Q does not about 15 % of the time, and that becomes a false KEEP.
- §3.3 has 8 categories with n ≥ 10 and adds a few more percent.
So an equal model reaches SWITCH roughly 55-65 % of the time, not 94 %.
**Fix:**
(a) W2: PASS SW_B ≤ SW_Q; KEEP only if SW_B ≥ SW_Q + 2; INCONCLUSIVE at +1.
(b) Before the freeze, the tally script runs a whole-gate simulation under H0 (equal models) using per-question rates from the
12-04 controls. Its pass, KEEP and INCONCLUSIVE rates are recorded in the PREREG next to §1.7.

### 4. SHOULD-FIX: the CI ignores run-level variance, so the false-pass rate at D = -3 may exceed 5 %
PREREG §2.1: "bootstrap 10,000 resamples of the 126 questions".
Resampling questions treats the R repeats as independent draws within each question. The 12-04 controls (35 vs 42 good of 43)
differ by about 2.3 binomial SDs. That points to a per-run or per-grader-file effect shared by all answers in a file, and a
question bootstrap cannot see it. At σ_run ≈ 3 per 43, SE(D) rises from 0.94 to about 2.3: the stated CI becomes anticonservative,
and an honest CI can rarely pass at δ = 3. Second issue: the question bootstrap is not stratified, so roster composition varies
between resamples.
**Fix:**
- Stratify the bootstrap by roster.
- Test the 12 per-file good counts per model for over-dispersion against binomial (chi-square, p < 0.05). If they are
  over-dispersed, Q1 uses a two-stage bootstrap (resample files within model, then questions) and the report says so.
- State in §1.7 that the 94 % assumes no run effect.

### 5. SHOULD-FIX: unequal repeat counts make W and SW asymmetric
PREREG §2.1: "W_m | total wrong answers of model m over all its completed repeats"; "SW_m | ... MORE than half of m's completed repeats".
PREREG §5: "no block starts if (last same-kind block duration x 1.1) exceeds the time left".
Blocks 11 (Q r4) and 12 (B r4) are adjacent, so the time rule can leave Q with 4 repeats and B with 3. W then compares 504 answers
against 378, and SW compares ≥3/4 against ≥2/3. Both comparisons are biased.
**Fix:**
- W, SW and D use matched repeats: when counts differ, drop the extra repeats of the model that has more, latest in time first.
- Blocks 11 and 12 start as a pair or not at all, using the time-left check for both blocks together.
- A voided block re-run at #13 is matched the same way.

### 6. SHOULD-FIX: a Bonsai instability can excuse itself through the void rule
PREREG §5: "Request errors | >= 3 `error`/`hang` in one block | restart the runtime, VOID the block, re-queue once".
PREREG §3.4: "Crash / hang / error not explained by a void cause (§5)".
A block voided BECAUSE Bonsai hung counts as "explained by a void cause", so the errors that triggered the void disappear from §3.4.
**Fix:** "Void causes that excuse errors are external only: WoW, GPU memory guard, Broadcast change, thermal. Errors in a block voided
by the request-error rule count fully in §3.4, and so do errors in its re-run."

### 7. SHOULD-FIX: S1 and S3 sit within ~300 ms of where 12-04 predicts Bonsai lands
PREREG §3.2: "S1 ... B p90 <= max(1,500 ms, Q p90 + 300 ms)"; "S3 ... B p90 <= max(7,500 ms, Q p90 + 300 ms)".
12-04 Bonsai NAT on b1: 19 of 43 questions were full reads (cachedTokens 0, 6.2-7.5 s; max 7,472 ms on RH19), and the rest were
prefix hits at ~1.6-2.6 s. Qwen had only 3 full reads, and Qwen's p90 is 3.7 s, so the max(...) never lifts either bar.
- S3: Bonsai's p90 falls inside the full-read cluster at about 7.0-7.3 s. Bar 7,500 ms.
- S1: the ER read on those same full-read questions overruns the 6 s start by ~0.2-1.5 s, so ER-mode p90 ≈ 1.0-1.5 s. Bar 1,500 ms.
Both gates are therefore coin flips settled by GPU temperature, and both return KEEP. The user's bar is "fits the 8.3 s slot".
The 1,500 ms value is an author choice: reasonable (Gemini's late wins arrived 0.5-2.2 s after the Qwen start) but stricter than
the user's bar.
**Fix:**
- S1: KEEP only if B has a deadline miss or B p90 > 2,500 ms. Between 1,500 and 2,500 ms → INCONCLUSIVE (named "usefulness",
  with the number).
- S3: keep 7,500 ms, but add to §0 that the 12-04 expectation is ~7.2 s, so a 7.5 s bar is a near-tie.
- Report the share of Bonsai full reads (cache_n = 0) per mode. It is the mechanism, and it depends on configuration (see 8).

### 8. SHOULD-FIX: KEEP on speed would judge the llama.cpp configuration, not the model
PREREG §1.1: "-np 1 --cache-ram 24576".
b1 alternates two system prompts. With one slot, Bonsai fell back to full reads on 44 % of questions. Two slots (-np 2) or other
cache options could change that, and none of them is tested. Good news for the key unknown: the 12-04 warm-up repeat hit the cache
exactly (RE01: prompt_n 4, cache_n 5,227, first word 160 ms). Exact-repeat hits work in this llama.cpp build at least once.
**Fix:**
- §7 adds: "llama.cpp slot/cache configuration not tuned (-np 1 only); a speed KEEP is 'as configured'."
- The exact-repeat probe after block 2 sends the ER shape: first request max_tokens 1, second request full, prompt_n of the second
  recorded. Today's probe repeats a full generation, which is a different scenario.

### 9. SHOULD-FIX: unverified sampling parity. Does Ollama's runner apply presence_penalty at all?
PREREG §1.1: "so both arms sample identically".
The parameter values match. The runtimes do not: their sampler chains and their support for penalties differ. If Ollama's engine
for this model ignores presence_penalty, Qwen effectively runs at 0 while Bonsai runs at 1.5. The min_p choice is fine: at top_k 20
and top_p 0.8, min_p 0.05 rarely binds, and matching Qwen's effective 0 is defensible.
**Fix:**
- Preflight probe, numbers only. Send one Qwen prompt with a fixed seed at presence 0 and at 1.5 and record whether the token counts
  or a hash of the output differ. If they are identical, record "Ollama ignores presence_penalty" in the header and §7.
- Replace "identically" with "same parameter values; sampler chains differ".
- Add: "a SWITCH obliges the built leg to send the tested values (min_p 0, repeat_penalty 1)".

### 10. SHOULD-FIX: S4's absolute camera floor can fail at night for non-GPU reasons
PREREG §3.2: "S4 Broadcast (block 8) | camera fps min >= 20 ...".
Webcams drop frame rate in low light: 30 → 15 fps is common in a dark room at night. A minimum over 1 s frame-delta samples is also
outlier-prone.
**Fix:** use the per-question median fps. Require B's p10 ≥ 0.85 × the 30 s no-model baseline taken at block 7, AND B's p10 ≥ Q's
p10 − 2 fps. Record the baseline fps; if the baseline is below 24, S4 is INCONCLUSIVE (camera), not KEEP.

### 11. SHOULD-FIX: an unmeasured gate must be undecided, not KEEP
PREREG §3.2 gives "Otherwise KEEP" for S1-S4. If Broadcast cannot start unattended, or a block is cut, the gate has no data.
**Fix:** one line in §3: "a gate with missing or invalid data is UNDECIDED (→ INCONCLUSIVE), never KEEP."

### 12. SHOULD-FIX: make the absolute fails-regardless counts relative
PREREG §3.4: "Garbage answers | >= 2"; "Thinking leak | >= 2 answers".
The detectors were calibrated on 215 answers; tonight there are about 1,000 per model. A false positive that both models share, such
as a number-heavy spoken answer under 0.70 letter share, would punish only Bonsai.
**Fix:** ">= 2 AND > Q's count" for garbage and thinking leak, as language switch already has.

### 13. NOTE: feasibility and unattended mechanics
- The GPU estimate is plausible. 12-04 runs took ~11 s per answer, including the ~3.2 s cooling poll every question pays (start temps
  were 70-74 C, close to 75). ER blocks will take ~30-34 min, not 30. The critical path is the harness build (runner, ER, COLD/OVL,
  LOAD, blinding, tally, H0 simulation, detector calibration). The GPU night must start by about 02:45 to finish blocks 1-12 before
  08:30 with margin.
- Cut order, state it explicitly: 14 → OVL items in 4/5 → the 11+12 pair. Blocks 1-10 give R = 3 for each model.
- Ollama for Windows can auto-update and restart overnight. Record the version per block; a version change voids the block.
- Usage pacing: an unattended controller cannot call get_usage. Either the graders run in the morning from a session, or the
  controller treats a grader rate-limit error as "wait 30 min and retry", at most 3 times.
- Broadcast detection must cover the eye-contact effect state, not just the process. Freeze the expected state of every block
  (OFF except 7-8). If the harness finds Broadcast ON at preflight, it stops it, or every block is recorded as "Broadcast idle-on".
- Time rule: for the first block of a kind, use the table estimate × 1.1.

### 14. NOTE: blinding and grading
- Assert before grading that every exported pairs file has an identical key set per item. pairsFromAnswers emits only
  id/kind/level/topic/question/answer/model, so this holds if `model` is the tag.
- The grader sees one model per file. Grader-file effects are therefore confounded with the model. This is accepted by the brief;
  finding 4's file-level check covers it.
- The calibration bar (≥ 37/43 same class) must use the roster n after finding 1's join, not the delivered count.

### 15. NOTE: residual risks to add to §7
- Coding (verbal) n = 13: SE(D) ≈ 2.9 per 43. A real -6 deficit would be flagged only about half the time, so the coding role is
  effectively unmeasured beyond gross failures. The same holds for design/cloud (n = 15).
- Quality is graded on answers the app would have killed at 8,333 ms (first-token timeout 30 s here).
- Broadcast is always run Q first, then B (order effect).
- Windows background work (Defender, Update) is not detected; only GPU guards exist. Log CPU load per question.
- The LEDGER claims "Ollama gives no partial prefix reuse for this hybrid model". 12-04 metadata contradicts this: Qwen full reads
  took 6.6-7.2 s, other questions ~3 s with the same reported prompt_eval_count. PREREG §3.2 already notes it; correct the LEDGER.

## Not covered by this review
- Nothing was executed. The power and false-pass figures above are analytic approximations; finding 3(b) asks for the simulation.
- Grader verdict files and answer text were not read, so per-question heterogeneity between models was not estimated.
- Ollama's sampler support was not checked against its source or docs.
