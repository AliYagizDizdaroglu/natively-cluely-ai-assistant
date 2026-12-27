# REVIEW of PREREG-gsq-amend1.md (fresh Opus review, 8 Dec 2026)

**VERDICT: GO-with-fixes.** Nothing found blocks the Q2_K_XL run. The fixes below correct the amendment's text (an erratum,
written before the tally). They change no rule or threshold.

## What was checked, and what held
- Hashes: PREREG-gsq.md = 20a9a32a...cc66f (matches the amendment and LEDGER). PREREG-gsq-amend1.md = d2a1deea...86b3 (matches LEDGER 13:50).
- Rules unchanged: tally-g.mjs is byte-identical to night/. RULES = {w38Margin 4, maxWrong 10, minMeanAcceptable 78.0, deadlineMs 8333,
  noiseBand 8}. run-g GATE0_MAX_MIB 15360 and GATE0_N 10 are unchanged. grade/run-graders.mjs is identical. Step 5/6 logic is identical.
- Code diff night/ -> night-q2/ (all *.mjs and test/*.mjs): exactly the changes in amendment section 4 plus comments. Nothing else.
- Arithmetic:
  - 12.96e9 / 1,048,576 = 12,359.6 MiB; x 0.9 = 11,123.6, rounded to 11,124. Rounding up is the stricter direction.
  - The original was 14.03e9 / 1,048,576 = 13,380.0; x 0.9 = 12,042. The new value mirrors it correctly.
  - 1.07e9 B = 1,020.4 MiB. The predicted peak of ~14,456 MiB is consistent.
- Cross-check of 12.96 GB (the card itself was not fetched). The IQ3_XXS derivation in the env-g comment is
  file 1 (15.54 GB) - token embedding (1.02 GB) - MTP (0.49 GB) = 14.03 GB. The same subtraction on Q2_K_XL file 1 gives
  14,462,927,136 B - 1.51e9 = 12.95e9 B, within 0.01 GB of 12.96e9. This holds only if those two tensors are the same size in both builds.
  If the constant is a little off, the slack still makes a false PASS unlikely: the predicted rise is ~13,300 MiB against a need of 11,124 MiB.
- W38: fu/tally-fu.out.txt says "Qwen38: acceptable 78/124  wrong 1". getW38's regex `^Qwen38:.*?\bwrong (\d+)\b` reads 1, so the limit
  is WG <= 5. All fu markers are satisfied: fu1-8 complete, KEY present, 16/16 verdicts, and "PRIMARY RULE" in tally-fu.out.txt.
  S2 is therefore skipped, and tally-fu.out.txt is not rewritten.
- IQ3_XXS evidence is safe:
  - Every night-q2 write path is HERE-relative (out/, logs/, blind/, grade/, run.log, night.log, DONE.json).
  - night-q2/out/ does not exist, so gate 0 runs fresh.
  - Nothing writes into night/.
- Right file:
  - The GGUF constant points at Q2_K_XL-00001, and a test pins it.
  - llama.cpp derives -00002 from the file-1 prefix, so the hard link name Q2_K_XL-00002-of-00002 is the one it opens.
  - start-q2 checks the link size (21,760,487,616).
  - LLAMA_ARGS are unchanged.
- Tests: `node --test test/*.test.mjs` in night-q2 gives 87/87 pass. These are unit tests with fakes; nothing was loaded.
- Processes now: download.mjs (pid 39444) and start-q2.ps1 (pid 31064) are running. Q2_K_XL file 1 was at 435 MB at 13:47.

## Findings

### F1 - Medium - PREREG-gsq-amend1.md:86-88 vs night-q2/night.mjs:60-67, run-g.mjs:60,175 - the 23:59 deadline stops nothing after S3
- **Failure:** the amendment says that if 23:59 passes before the tally, the steps not reached are "reported INCOMPLETE". The code does not do this.
  - `deadlineMs` is read only inside the S3 wait loop.
  - S3 passes at once, because start-q2 launches night.mjs only after done=OK.
  - run-g's ctx has `timeUp: () => false`, and stopAtMs = now + 12 h is not enforced by runSet.
  - So S4-S6 (GPU runs, then 14 Opus grader files) run past 23:59 until they finish.
  - If the download ends after 23:59, parseStopAt picks the NEXT day's 23:59, and GPU steps start whenever the download lands.
  - This cannot turn a bad run into a PASS. But the stated STOP condition does not exist, and the GPU and Broadcast camera may be
    taken during the user's day.
- **Fix:** an erratum saying the deadline governs only the download wait, and that S4-S6 run to completion. Alternatively, have
  start-q2.ps1 refuse to launch after a fixed clock time; it is not hashed as a section-4 constant. Pick one before the download ends.

### F2 - Low - PREREG-gsq-amend1.md:82-84 vs run-g.mjs:104, night.mjs:105 - a load error is INCONCLUSIVE, not FAIL, and a resume re-gates it
- **Failure:** section 7 says "gate 0 FAIL (fit or load): STOP". In the code:
  - onGpu false is FAIL.
  - llama-server exiting or a health timeout (for example, if the shared Q8 table did not match this build's split metadata) lands in
    the catch: INCONCLUSIVE, retried once.
  - The s4 marker treats INCONCLUSIVE as not final, so the "later resume, same scripts" clause would run gate 0 again (2 more attempts).
    A PASS on a resume would then unlock steps 5-6.
  - Section 7 also says an INCONCLUSIVE "line stops".
  - The amendment does not say whether a resume may re-gate.
- **Fix:** an erratum. Either "a resume may re-run an INCONCLUSIVE gate 0 once; PASS and FAIL are final" or "INCONCLUSIVE is final
  for this amendment". Also note that a load crash is INCONCLUSIVE.

### F3 - Low - env-g.mjs:26, env-g.mjs:92-94, run-g.mjs:97 - stale comments; the amendment's "comments updated" and "none left" are untrue
- **Failure:** the comments still name the IQ3_XXS figures, in two places:
  - env-g.mjs:26 "GSQ file 1 = 15,537,914,144 bytes".
  - env-g.mjs:92-94 "14,030,000,000 B ... ~12,042 MiB; a correct load rises ~13,380 MiB" and run-g.mjs:97 "13,380 ... 12,042".
- **Why the grep missed them:** the controller grep searched for digits without commas.
- **Effect:** behaviour is unaffected; it only misleads a reader.
- **Fix:** correct the erratum text. Editing comments is not a constant change, but if the files are edited, re-run the 87 tests.

### F4 - Low - PREREG-gsq.md:20 vs amendment section 5 - "flown the same night" no longer holds and is not acknowledged
- **Failure:** Step 5 compares G with the Qwen3.8 fu runs "flown the same night". The Q2_K_XL arm flies on the afternoon or evening of 8 Dec.
  The fu runs ended about 08:15 the same morning, and their grading was a different batch.
  - The amendment says every rule is unchanged, but this condition cannot be met.
- **Fix:** add one erratum line: W38 = 1 from the 7-8 Dec fu run is the fixed comparator, and the timing differs.
  - The grading-batch caveat already printed by tally-g still applies: a drift of 8 is larger than the +4 margin.

### F5 - Low - night-q2/test/run-g.test.mjs:135 - the re-scaled sampler case does not tell the new constant from the old
- **Failure:** peak 11,600 with baseline 900 is INCONCLUSIVE under both 11,124 (limit 12,024) and 12,042 (limit 12,942).
  - No test pins SAMPLER_MIN_RISE_MIB === 11124.
  - A wrong constant would therefore pass the suite.
  - The current value was checked by hand above, so there is no live defect.
- **Fix:** optional: add a case with peak 12,500 and post-load 12,400. It should PASS the sampler check at 11,124 and would be INCONCLUSIVE at 12,042.

### F6 - Low (inherited, not introduced) - env-g.mjs:95 + real-helpers bonsaiOnGpu - the "no CPU-offloaded weights" check uses the memory path, with ~2.2 GB of slack
- **Failure:** b13016 prints no "offloaded N/N" line (events.jsonl shows how=mem), so onGpu = rise >= 0.9 x fileMB.
  - The predicted rise is ~13,300 MiB and the need is 11,124 MiB.
  - Up to ~2 GB of weights could sit on the CPU (for example, if llama.cpp's auto-fit trimmed layers) and still read onGpu true,
    with a lower peak and a gate 0 PASS.
  - Step 6(d)'s first-word p90 would only partly catch the slowdown.
  - The same slack existed for IQ3_XXS, and the rule is unchanged.
- **Fix:** no rule change. In the report, compare events.jsonl riseMB with the IQ3_XXS rise minus 1,020, about 13,305. Also check that
  llama-1.log's CUDA model buffer is about 12.3 GiB and names Q2_K_XL. Flag the run if the rise is short by more than ~500 MiB.

### F7 - Low - night-q2/start-q2.ps1:9-14 - waits forever if download.mjs dies without writing `done`
- **Failure:** a crash (for example, an exception in the sha256 stream) or a reboot leaves status "downloading". start-q2 polls forever
  and logs nothing. This is no PASS risk; the line just stalls silently.
- **Fix:** none needed for this run. The heartbeat should check that download.mjs pid 39444 is still alive.

## Could a bad run read as PASS?
- No path found through the rules. Each outcome reads as follows:
  - Gate 0: FAIL on peak > 15,360 or onGpu false. INCONCLUSIVE on a sampler that is not working.
  - Step 5: WG <= 5, with W38 read live from the frozen fu verdicts.
  - Step 6: all four conditions, with an INCOMPLETE step 5 never giving CANDIDATE.
  - Tally: REFUSED on any missing verdict or count.
- Residual paths:
  - F6: a partial CPU offload under the memory-path load check. Inherited, and visible after the fact.
  - F2: a resume could re-gate an INCONCLUSIVE gate 0.

## Not covered by this review
- The model card was not fetched, so the 12.96 GB and task-average figures were not checked against it. Only the internal consistency
  check above was done.
- The quoted user approval was not seen.
- No live load: whether b13016 accepts the Q8 table as -00002 of Q2_K_XL is proven only by gate 0.
- Whether start-q2.ps1 survives the parent session ending.

## Re-check rev1 (fresh Opus, 8 Dec 2026; text and code read only, nothing run)

**VERDICT: GO.** All of F1-F7 are resolved as stated. No rule or threshold of PREREG-gsq changed. One precondition remains: rev1's sha256 must be in LEDGER before the run (N1).

- **Rules unchanged:**
  - Section 5 matches PREREG-gsq exactly: 15,360 MiB; WG <= W38 + 4 (= 5); <= 10 wrong; >= 78.0 mean acceptable; p90 <= 8,333 ms; batch-noise band ~8.
  - tally-g.mjs in night-q2 is byte-identical to night/ (sha da1a42ea...).
  - run-g GATE0_MAX_MIB is 15360, GATE0_N is 10 and SAMPLER_MIN_RISE_MIB is 11124.
  - PREREG-gsq.md sha is still 20a9a32a...cc66f.
  - The night-q2 code is dated 13:43, before rev1, so rev1 is text only.
- **How each finding was resolved:**

| Finding | Resolution | Matches the code? |
|---|---|---|
| F1 | Deadline bounds only the S3 wait | Yes. night.mjs:60-67 is the only reader of `deadlineMs`, run-g has `timeUp: () => false`, and start-q2.ps1:20 passes `--deadline 23:59`. |
| F2 | INCONCLUSIVE retried once; a load error is INCONCLUSIVE | Yes. run-g.mjs:123-126 makes 2 attempts, a load throw lands in the catch at :104, and the night.mjs:105 marker re-runs a non-final gate. |
| F3 | Stale comments acknowledged | Line numbers match env-g.mjs:26, :92-94 and run-g.mjs:97. |
| F4 | Timing erratum added | Yes. |
| F5 | Missing pin acknowledged | Yes. |
| F6 | riseMB report check added | The IQ3_XXS rise of 14,325 MiB matches night/out/events.jsonl. |
| F7 | Heartbeat check added | Yes. |

- **New notes.** None changes a rule or verdict. N1 must be done before the run; N2-N4 are text only.
  - **N1 (precondition):** LEDGER still records the pre-rev1 sha D2A1DEEA...86B3. rev1 is now 0ec874900f4046af2540caefd177874d7bf516a90631fe887eb5674916eeaf1b.
    Record it in LEDGER before night-q2 starts.
  - **N2 (F6 wording contradicts the evidence):**
    - The b13016 llama-1.log has no CUDA model-buffer line (checked: night/out/llama-1.log). The buffer part of the check cannot be done.
      Only the `load_model: loading model '...'` line names the file.
    - 12.96e9 B is ~12.07 GiB, not ~12.3 GiB.
    - The report should use riseMB plus the load_model filename, and state that the buffer check is unavailable.
  - **N3 (F3 is still incomplete):** env-g.mjs:7-8 also still say "14,030,000,000 B". These are comments only.
  - **N4 (F2 wording):**
    - A manual resume of gate 0 is one run-g invocation, which can make up to **2** attempts (run-g.mjs:123).
    - It overwrites out/gate0.json and DONE.json. night.log and run.log are append-only.
    - "At most once" is a procedural limit; the code does not enforce it.
- **Not covered:** the model card, the quoted user approvals, and whether b13016 loads the hard-linked table (only gate 0 proves that).
