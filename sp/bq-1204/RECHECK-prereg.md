# RECHECK of PREREG bq-1204 revision 2 (fresh Opus re-checker, 2026-12-04)

**Verdict: FIX FIRST.** Text-only fixes. Items 1-3 block the freeze because an unattended controller would either tally the
data wrongly or have to make a judgment call. Items 4-9 are needed for mechanical application. Items 10-13 are corrections and notes.
Once 1-9 are applied as worded below, the PREREG can be frozen without another full review; a diff check of those lines is enough.

## Scope check results
- (1) All 15 review findings are addressed in the body text, not only in the changes table: §2.1 missing join + matched repeats;
  §3 rule 3 + L1; §1.7 + W2; two-level stratified bootstrap; §1.4/§5 pair rule; §3.4/§5 external voids; S1/§0/full-read share;
  §1.1/§7 config; §1.1/§1.8 sampler + probe; S4; §3 UNDECIDED rule; §3.4 relative counts; §1.4/§4/§5 mechanics; §4 key-set +
  roster-n calibration; §7 residuals. Deliberate deviations, all documented: W2 PASS at +1 with no INCONCLUSIVE band; S1 KEEP on misses
  needs "> Q's". Both are acceptable.
- (2) `node sim-gates.mjs --nsim 1000 --nboot 400` (seed 1204) ran in 114 s. Every rate in the §1.7 table reproduces exactly:
  rule A at R4 is 95/4/3/6/0, 83/17/2/4/1 and 69/23/2/3/0; at R3 with sigma 2.5 it is 80/22/5/12/1; r1 is 70/0, 60/11, 53/19 and 59/15.
  The other cited rates also reproduce: alternative D is 76/11 and 57/14; W1 at +7 gives 84 and 7; 0 of 1,728 rules are feasible at sigma 4; the overdispersion
  P is 0.0129 and the run SDs are 4.58, 3.29 and 2.51. The simulation implements the frozen gates as written: Q1 PASS is the 30th percentile >= -3; Q1 KEEP is
  the two-level 95th percentile < -3; the bootstrap draws R repeats per model and then questions stratified by roster; W1 is +5 or a one-sided
  binomial P < 0.05; W2 is +1 / +2; the category flag is D < -10 or dW >= 5 over the 8 categories with n >= 10. Two sentences in the text
  are wrong (item 10).
- (3)/(4): items below.

## Items

### 1. BLOCKING: a block voided by the request-error rule is both kept and replaced
§2.1 Missing = wrong: "Only an EXTERNALLY voided block (§5) is excluded instead."
§2.1 Matched repeats: "Re-runs (#13) count as the repeat they replace".
§5: "Request errors | >= 3 `error`/`hang` in one block | restart the runtime, VOID the block (NOT external: its errors count in §3.4), re-queue once".
Read literally, a request-error-voided block stays in the quality tally, with its hangs counted as wrong, AND its re-run replaces it.
That double-counts one repeat or leaves the controller to choose which one counts. For a Q block it also quietly helps Bonsai.
**Fix (§2.1 row):** "Every VOIDED block, whatever the cause, is excluded from quality and speed; its re-run (#13), if completed,
takes its place. Excluding a block's quality never excuses its errors: for Bonsai, errors in a request-error-voided block and in its re-run
count in §3.4. With no completed re-run, the repeat is missing and the matched-repeat rule applies."

### 2. BLOCKING: quality KEEP triggers on an early-ended night with R < 3
§3 rule 1: "KEEP QWEN if any KEEP trigger fires on completed, valid data (even if the night ended early)". §3.1 R completeness:
">= 3 matched complete repeats ... else INCONCLUSIVE". This does not say whether Q1, W1 and W2 can KEEP at R = 1 or 2. At R = 1 the two-level
bootstrap collapses to the questions alone and ignores the run effect that §1.7 shows is real. A single bad run would then produce a false KEEP.
The simulation validated R = 3 and R = 4 only.
**Fix (§3.1, after the table):** "Q1, W1, W2 and §3.3 are evaluated only with >= 3 matched complete repeats per model. With fewer
they are UNDECIDED (no PASS, no KEEP). The §3.2 and §3.4 gates can still KEEP on completed valid data."

### 3. BLOCKING: the cut order and the time rule are not mechanical
§1.4: "Started later: cut in this order: 14 -> OVL items of 4/5 -> the 11+12 pair ... Started after ~04:30, blocks 1-10 no longer fit".
§5: "No block starts if (last same-kind block duration x 1.1) exceeds the time left".
(a) The per-block rule runs in table order, so on its own it never drops the OVL items of blocks 4 and 5 before 11+12. The cut order
therefore needs a launch-time computation, and none is defined. (b) "~04:30" is a judgment value. (c) "same-kind" is undefined: it is
not clear whether B NAT and Q NAT are the same kind, or whether COLD+OVL counts as one kind.
**Fix:** "At launch the controller computes T = stop-at - now and E(set) = sum of the §1.4 estimates x 1.1 + 1 min per swap. It drops,
in order, 14, then the OVL items of 4/5 (their estimate: 15 -> 10 min each), then the 11+12 pair, until E <= T; the dropped set is
logged. If E(blocks 0-10 without OVL) > T, it runs in table order and the verdict is INCONCLUSIVE unless a KEEP trigger fires. Kinds for the
per-block rule, regardless of model: NAT-quality, ER-quality, speed (COLD/OVL), LOAD, coding." Replace "~04:30" with this rule.

### 4. Percentile convention is unspecified, and S1/S3 are near-ties by design
§0 predicts B NAT p90 ~7.2 s against a 7.5 s bar. With n = 43 or 129, linear-interpolated and nearest-rank p90 can fall on
opposite sides of the bar. **Fix (§2.2, new row):** "pX = nearest rank: sorted ascending, element ceil(X/100 x n) (1-based); used for
every p90/p10 and for the bootstrap percentiles of D*."

### 5. Hung, errored and timed-out requests in the speed gates, and the scope of §3.4
The text does not say whether a request with no first word (hang, error) enters p90 and the deadline-miss count. It also does not say
which requests §3.4 "Crash / hang / error | >= 2" counts: ER reads (max_tokens 1), COLD/OVL/LOAD, probes, warm-ups and coding info are
all requests. **Fix (§2.2 First word row):** "A real request with no first word (hang/error) gets first word = +infinity: it counts as a
deadline miss and is included in every p90." **(§3.4 row):** "Counted over every Bonsai request of blocks 2-4, 8, 9, 12 and their
re-runs (ER reads included); warm-ups, §1.8 probes and §1.6 coding info are excluded and reported."

### 6. Broadcast "effect state" has no data source
§1.3, §1.4 and §5 use "Broadcast effect state = the block's frozen state" as a guard and as a void cause. The only detector in the
lab (warm-1204\spike-warm.mjs `isBC`) checks whether the NVIDIA Broadcast.exe process exists. The eye-contact toggle is not readable,
and per the same file the effect only runs while something reads the Broadcast camera. **Fix:** "Broadcast state = NVIDIA
Broadcast.exe process present (tasklist). ON blocks (7-8) also require the ffmpeg camera reader to be alive. The eye-contact toggle
itself is not machine-readable: it was set ON by the user before the night (§7 residual)."

### 7. M1 does not say which blocks' peak counts
"B peak footprint <= Q peak footprint - 3,000 MB": each model has 6-7 blocks, and the LOAD blocks include Broadcast's memory.
**Fix:** "footprint_m = max over m's completed non-voided non-LOAD blocks of (block peak memory.used - preflight baseline); LOAD
blocks are reported only."

### 8. C1 and G1 failures versus KEEP, and C1's reach
C1's else clause: "speed gates S1-S4 INCONCLUSIVE (the ER measurement is suspect)". S2 (COLD) and S3 (NAT) do not use the ER. The text
also does not say that a gate forced to INCONCLUSIVE by C1 or G1 cannot fire its KEEP trigger, although §3 rule 1 lets "valid data" KEEP.
**Fix:** "C1 fail -> S1 and S4 UNDECIDED; G1 fail -> Q1, W1, W2, §3.3 UNDECIDED. An UNDECIDED gate never fires its KEEP trigger."
(If the author wants C1 to cover S2/S3 too, say so with the reason; either way state no-KEEP.)

### 9. Missing and empty answers inflate L1 and F1
An empty or missing answer has 0 words, so it passes the 70-word budget and lowers the median. A hanging model would look shorter.
**Fix (§2.2 Words row):** "L1, F1 and the detectors are computed over answers with a non-empty spoken text; missing/empty answers
are counted in W (§2.1) and in §3.4 only."

### 10. Two statements in §1.7/§3.1 do not match the simulation output
- §1.7: "The chosen rule is at the top of the sigma-2.5 ranking (equal SWITCH minus worst worse-case pass) among two-level rules".
  Output: the top rows score 68 (`qr ci60 d3.5 k7 sw1 cat99/99`: 83/15; `qr ci40 d3 k7 sw1 cat99/99`: 85/17). Rule A scores 66 (83/17)
  and ties with C (81/15). **Fix:** "within 2 pp of the top (68); the higher rows drop the category flag or use W1 +7, which raises the
  diffuse-wrong pass to 7-11 %."
- §3.1: "the binomial KEEP catches +3 per 126 in 90 % of simulated nights". Output: 90 % concentrated, 82 % diffuse (R4), 70 % diffuse
  at R3. **Fix:** "90 % (concentrated) / 82 % (diffuse) at R = 4; 70 % diffuse at R = 3."
- Trivial: the run took 114 s here, not 93 s; the code targets 37.7 good/43 and the realised value is 37.58 ("37.6" is fine).

### 11. Matched repeats can leave the ER repeat in one arm only
If one model loses its ER block (3 or 6) with no re-run, the "drop latest" rule leaves ER in the other arm (NAT x3 vs NAT, ER, NAT).
**Fix:** "If exactly one model lacks its ER repeat, the other model's ER repeat is dropped first; then the latest-first rule."

### 12. W1 can PASS and KEEP at once (note)
For example W_Q = 0 and W_B = 5: 5 <= 0 + 5 is a PASS, and P = 1/32 = 0.031 < 0.05 is a KEEP. The verdict order (KEEP first) settles it,
and the simulation does the same. Add one line to §3.1: "KEEP precedence applies within a gate."

### 13. S4 decode reference (note)
"B decode >= 90 % of its NAT median": define it as the median of B's per-question decode tok/s over its matched NAT repeats on the
same 15 b1 items.

## Not covered
- The harness, tally script and detectors do not exist yet; this check covers text and simulation only.
- I did not check whether Ollama's seeded sampling is deterministic, which the §1.8 probe relies on. The probe's "undecided" branch covers it.
- The simulation still does not model missing answers, ER-vs-NAT quality differences, or a run effect shared by both models, as §1.7 says.
