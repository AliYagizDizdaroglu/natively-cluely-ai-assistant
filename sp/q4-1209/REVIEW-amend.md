# q4-1209 REVIEW of PREREG-amend1 + PREREG-amend2 (fresh Opus re-check, no dialogue, read-only)

Reviewed 2026-12-09 against PREREG.md rev1.1 (sha C37B2050... matches), amend1 (sha 2C2F37B7... matches ledger),
amend2 (sha BD293F4D... matches ledger), LEDGER.md, night/out (events.jsonl, s1-*.json, ramlog-*.csv, gpu.jsonl, void-s1-a1/,
void-eye-a1/), night/void-grade-a1/, night/config.mjs:53, night/env-q4.mjs effectState, night/test/ram.test.mjs:30-40.
Rule tested: pre-registered rules are not renegotiated after seeing results.

## Verdicts
| Amendment | Verdict |
|---|---|
| amend1 (S1 RAM sample floor 90% -> 50%) | **ACCEPT-with-caveat** (genuine symmetric instrument defect; written after seeing a result that favoured the config it unblocked; no effect on the final F*) |
| amend2 (eye-state reader: whole log; 11 refused units VOID + rerun; partial grading archived) | **ACCEPT** (instrument defect, no data existed for the 11 units, all three arms hit alike; two report caveats) |
| S1 outcome F* = R0 | **Followed the frozen text** (S1-P invalid twice -> "pressure untested -> F* = R0") |

## amend1: findings
1. **Defect is real and symmetric (verified, not taken from the amendment).** Request-window coverage in every config, pressured or not:
   attempt 1 R0 52/77 (0.68), R1 53/77 (0.69); rerun R0 52/77 (0.68), R1 56/78 (0.72), R2 56/80 (0.70), R0b 56/80 (0.70), R0-P 59/84 (0.70).
   ramlog row gaps are identical in shape across configs: p50 2.0 s, p90 4.0-4.6 s, max 4.9-5.4 s, exactly 21 gaps > 3 s in R0, R1, R0b
   and attempt-1 R0. R1 ran with 11.4-11.7 GB available and lost the same share as R0 at 0.6 GB, which refutes the controller's first
   hypothesis (ledger 06:30: "sampler slowed under the pressure it measures") and supports the event-loop explanation. At 90% (or the
   80% the ledger misquotes) every config is invalid -> UNSTABLE -> F* = R0 by construction: the frozen rule could not select anything.
2. **Bias vector (S1 F* selection): yes, potential.** Before writing it the controller had seen attempt-1 R1 WS 2.8 GB vs R0 13.8 GB at
   equal speed, i.e. knew the fix would very likely let R1 become provisional F*. The fix's only possible decision effect is to move F*
   away from R0 toward R1/R2. Mitigations: (a) the defect is independent of the data (point 1); (b) the 2,048 MB bar, no-regression,
   R0/R0b stability and S1-P were untouched; (c) the 50% floor sits well below every observed value (0.68-0.72), so the exact number
   chose nothing — 60% would give the same results; (d) **realised effect = none: final F* = R0, identical to the unamended outcome**, so
   S2 gates and all S3 runs (g2 = R0 flags, g3 = R0 + -ub 512) are exactly what the frozen text would have produced.
3. **S3 arm comparison: unaffected** (point 2d).
4. **Disclosure: mostly, with three gaps.** Disclosed: attempt-1 R0/R1 WS, min Available, fw p50, tok/s. Not disclosed in amend1:
   (a) the 06:30 ledger ruling "NOT renegotiated after seeing data" that this amendment reverses six minutes later, and the original
   pressure-coupled diagnosis; (b) that attempt 1 had started R2 (eye check 03:34:34, ramlog-R2 pre-window only, no requests; archived);
   (c) header time "~03:50 UTC" is wrong: file mtime 03:35:43 UTC, config.mjs 03:36:47, rerun start 03:36:55 — so it WAS written before
   the rerun, as claimed, but the header must be corrected. Test pins it (ram.test.mjs:30-35, edge 50% valid / below invalid).

## amend2: findings
1. **Defect is real, symmetric, and pre-result.** events.jsonl: 11 consecutive units 05:35-05:49 UTC, all three arms (g2 x4, g3 x4,
   q38 x3), each "eye-contact effect state unknown" after restore; every void-eye-a1/<id>.json has `records: []` — no model loaded,
   no answer, no latency. The calibration (08:33 local cut: tail -> unknown, whole -> on) is on the real log. Nothing about any arm's
   quality could have informed the change.
2. **Rerunning the 11 units: legitimate.** The frozen text makes a failed Broadcast check after restore INCONCLUSIVE, so this does
   override a frozen outcome — but the frozen condition (eye contact on) was in fact met; only the reader failed. Keeping them
   INCONCLUSIVE would force S5 = INCONCLUSIVE (q38 incomplete) for an instrument reason, which the prereg's own spirit (INFRA voids are
   rerun) does not intend. Archiving the a1 files so the reruns are attempt 1 is correct: the refused attempts never ran.
3. **Archiving the partial grading: correct.** void-grade-a1: one grader call (d835ea) returned 429 usage_limit, output_tokens 0,
   modelUsage {}, verdicts/ empty -> 0 verdicts. A 7-run export violates S4 "every graded answer of every arm in one batch" anyway; it
   could never have fed the tally.
4. **Bias (S3 arm comparison): small, disclosed below.** (a) Interleaving is broken for pass 3: q38-full1 ran 04:54-05:33 UTC; g2-full1
   and g3-full1 run from 06:13 on (40-80 min later, after a 25 min idle gap). Drift (apps' VRAM/RAM, thermal, Ollama state) is no longer
   balanced within that pass. Do NOT fix by rerunning q38-full1 — discarding a complete run would be selective; report it.
   (b) q38-full1 ended with eyeEnd 'unknown' (05:33:38) and was kept as complete. Frozen text voids only 'off', and the calibration
   cut (08:33 local = 05:33 UTC) shows it was 'on', so keeping it follows the text — but it must be stated.
5. **Disclosure: adequate for the 11 units** ("no result was seen" is supported by `records: []`). Not stated: what the controller had
   seen of the 7 complete runs (ledger: 31/31, 0 holes, eye on/on; 312 blind answers exported). Not decision-relevant (the reruns were
   forced and symmetric), but the report should say the controller saw run-level counts, not verdicts.
6. Header says "~06:20 UTC"; file mtime is 06:13:22 UTC, env-q4.mjs 06:12:57, relaunch 06:13:30 — written before the rerun; fix the time.

## Q5: S1 F* = R0 followed the frozen text — confirmed
- Provisional F* = R1 is correct: R0/R0b sys diff 542 MB (<= 1,024, stable); R1 sys 3,040 <= min(14,093, 13,551) - 2,048 = 11,503;
  proc 2,818.5 <= 13,935.5 - 2,048; fw p50 1,723 vs 1,777/1,802; tok/s 62.9 >= 0.95 x 62.6; load 15 s; cache hits 10 = 10.
  R2 does not replace R1 (proc 2,821.5 not <= 2,818.5 - 2,048). s1.json agrees.
- R0-P valid (100% in band, natural Available p50 787 MB, hog 0 MB). F*-P (R1) invalid twice: 0% in band, Available p50 6,988 MB,
  hog stopped at 4,864 MB by the frozen "no growth while % Committed >= 85%" rule. Frozen text: "Invalid = rerun that leg once; still
  invalid = pressure untested -> F* = R0." Applied exactly (events 04:05:33 and 04:11:50; fstar.json chosen R0).
- Caveat for the report: this is a DEFAULT, not evidence. R1 was never shown worse under pressure; the leg was structurally
  unreachable for R1 (private commit 16.4 GB vs R0 15.4 GB while WS 2.8 vs 14.2 GB). Also R0-P request 1 has fw = +Infinity (null in
  JSON; fwMax null) with status ok and load 39 s vs 23 s idle — reported only.

## Q4: what should be INCONCLUSIVE / must not be claimed
- Nothing needs to be INCONCLUSIVE because of the amendments.
- S1-P: "pressure untested". The prereg sentence "F* is selected tonight at idle and under the S1-P pressure level" must NOT be
  written; write "F* = R0 by the untested-pressure default; R1 (-lm none) passed every idle test and was not tested under pressure".
- "RAM concern open" stays open; the commit-charge observation for -lm none is a new question, not a finding about eviction.

## Out-of-scope defect found (must be handled before the tally, as amend3 or in the report)
- **GPU run-peak attribution bug, biased against g2.** g2-fu2 reports gpuPeakMiB 15,326 = g3-fu2's peak: gpu.jsonl shows 15,326 for
  the first 5 samples (04:40:20-04:40:26, g3 still resident), then 1,081; g2-fu2's own peak after the unload is 14,482. The run window
  starts before the previous llama-server is gone, so every G run that follows a G run (g2 after g3 in passes 2, 4, 6) inherits the
  previous arm's peak. Today it is under 15,360, so no eligibility flip, but it corrupts g2's headroom / "fit marginal" label and could
  make g2 ineligible if g3 ever peaks > 15,360. Fix: compute run peaks from gpu.jsonl from the first sample after the previous unload
  (or after this run's load start). It is mechanical and arm-blind, but it is found after results: write it as an amendment with this
  evidence before the tally, and apply it to every G run.

## What the report must say
1. Both amendments, their hashes, that both were controller-written during a usage freeze, and this review's verdicts.
2. amend1: the 06:30 "not renegotiated" ruling and its reversal; the evidence seen (R1 resident RAM far lower) before the change; the
   symmetry evidence (coverage 0.68-0.72 in every config, identical gap pattern); realised effect none (F* = R0 either way); corrected
   write time 03:35 UTC; attempt-1 R2 started (pre-window only) and archived.
3. S1: F* = R0 by the frozen untested-pressure default; R1 idle numbers as descriptive; hog stopped at 4,864 MB by the commit guard.
4. amend2: 11 units, all arms, 0 records; q38-full1 eyeEnd 'unknown' kept (calibrated 'on'); pass-3 interleaving broken (q38-full1
   ~40-80 min before g2/g3-full1) as a residual drift risk; partial grading 0 verdicts (429) archived; corrected write time 06:13 UTC.
5. The GPU peak attribution defect and the corrected per-run peaks.

Not checked: the rerun units' results (still running); eye.mjs / effectStateFromLog internals beyond the env-q4 change; whether
Broadcast rotates its core log (a new log file would read 'unknown' and fail safe).
