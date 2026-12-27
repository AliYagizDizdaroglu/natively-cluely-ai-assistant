# REVIEW: q4-1207 fu (follow-up-only check), pre-result review

Reviewer: Opus, read-only. Read in full: PREREG.md, run-fu.mjs, export-fu.mjs, tally-fu.mjs, grade/run-graders.mjs; plus env-real.mjs,
replay.mjs, clients.mjs, app-chain.mjs, gates.mjs (classOf/buildFile), plan.mjs (rosterOrder), grade-kit export-lean.mjs and tally-lean.mjs.
No data files were opened.

## Verdict: GO with fixes. No finding requires rerunning the run in progress.

All fixes are in tally-fu.mjs (before tallying) or are reporting and wording changes. The run itself (run-fu.mjs) is like-for-like and its
void logic matches the PREREG closely enough. Export blinding and the id set are sound.

## Findings, by severity

### 1. HIGH: tally-fu drops a missing verdict silently. It is counted neither as wrong nor as a hole (tally-fu.mjs:19-22)
- `buildFile` returns `{ classes, missing }`. tally-fu reads only `classes` (line 19, loop at line 22) and never looks at `missing`.
- buildFile does not turn a missing id into a wrong one by itself. Only its own caller (gates.mjs:91) adds `missing` to wrong.
  tally-lean refused in this case (tally-lean.mjs:24-25); tally-fu lost that check when it was adapted.
- Scenario: a grader writes its verdicts file but skips 3 of the 20 s50m items, or crashes halfway through writing. The file exists, so
  run-graders.mjs:44/53 treats it as done and tally-fu does not refuse. Those 3 answers disappear from W and from the printed n. If they
  were Qwen4 wrongs, W4 drops by 3 against a margin of 4. This is exactly the silent pass the request asks about.
- Fix (no rerun): after line 19, `const lost = Object.keys(missing); if (lost.length) throw new Error(\`REFUSED (INCOMPLETE): ${tag} no verdict for ${lost}\`)`.
  Also assert that each arm's g+k+w+hole equals 31 per file (62 per arm, 124 per model) before the PRIMARY RULE line. The PREREG
  already says to report INCOMPLETE and never to tally partially, so the fix applies the PREREG and does not change it.

### 2. MEDIUM: holes are excluded from W and can mask wrong answers within the +4 margin (PREREG:25-26, tally-fu.mjs:21)
- This follows the PREREG (a hole is not acceptable and not wrong), so it is not a deviation. But the void rule allows up to 2 holes per run
  (run-fu.mjs:51), which is up to 8 per model. An arm that fails by producing empty spoken output (the chain strips everything, a
  hang after retry) has those failures removed from W.
- Scenario: Qwen4 gets W4 = 9 plus 5 holes, and Qwen3.8 gets W38 = 5 plus 0 holes. The rule says PASS, although Qwen4 delivered 14 unusable answers to Qwen3.8's 5.
- Fix (no rerun): keep the rule as registered, but print a "reported, not deciding" sensitivity line: (W + holes) per model, and holes
  per model. State in the result that a PASS with lopsided holes is not a clean PASS.

### 3. MEDIUM: the PREREG's sampling claim is unverified for the Ollama arm (PREREG:14; clients.mjs:107,139 vs 157)
- The llama.cpp arm sends min_p 0 and repeat_penalty 1.0 explicitly. The Ollama arm sends neither (`OPTIONS` has temperature, top_p,
  top_k, presence_penalty only), so Q38 gets the model's Modelfile values or Ollama's defaults. Ollama's documented default
  repeat_penalty is 1.1. Whether Ollama 0.40.18's engine applies presence_penalty and repeat_penalty for this model is also unproven.
- This is the same setup as the 7 Dec run and the app's own request, so the reproduction is still faithful and nothing needs rerunning.
  But the PREREG line "Sampling ... repeat 1.0" is a claim about Q38 that nobody has checked. The two arms may differ on penalties.
- Fix: run `ollama show qwen3.8-27b:ud-q3_k_xl --parameters` and record the result. Then either correct the PREREG wording in an amendment
  or note it under "Not covered". A FAIL should not be attributed to "IQ2_XS quantisation" alone while this sampling difference is open.

### 4. LOW-MEDIUM: the +4 calibration is roughly right, but it understates false FAILs and says nothing about moderate effects (PREREG:35-39)
- Arithmetic, checked by normal approximation with continuity correction:
  - Equal models at ~5/124 each: SD of the difference is about 3.1 (PREREG says ~3.2).
  - P(D >= 5) is about 8% (PREREG says ~10%). P(D >= 3) is about 21% (PREREG says ~25%).
  - At the 7 Dec rates (16 vs 4): SD is about 4.2 (PREREG says ~4.5), and P(D <= 4) is about 4%. That matches.
- The model is binomial and independent per answer. The 7 Dec data itself showed run clustering (6 of 8 in one run), and the same 31
  items repeat 4 times. Both inflate the variance, so the real false-FAIL rate under equal models is above 10%. A single bad Qwen4 run
  can decide the result on its own. Report the per-run wrong counts beside the verdict (tally-fu prints wrong ids by run; a per-run
  count line would make this visible).
- Power is low against a moderate effect. For example, Qwen4 at ~10/124 vs Qwen3.8 at ~5/124 (a doubling) passes about 45% of the time.
  A PASS should therefore be worded "the 7 Dec effect size did not reproduce", not "the models are equal on follow-ups".

### 5. LOW: run-fu void and rerun details differ from the PREREG text (run-fu.mjs:34-37, 53, 61-62)
- Attempt counting resets after a process restart. Line 61 skips only complete runs, so a run voided twice, then restarted, gets attempts 1
  and 2 again. PREREG says "rerun once" and "voided twice gives INCONCLUSIVE". Check run.log for more than 2 attempts per fu<k>
  before trusting a run.
- Attempt 2 overwrites out/fu<k>.json (writeBlock reuses the id at line 53), so the voided attempt's records are lost. run.log keeps
  only its counts.
- A thermal void is re-attempted immediately, not "after the event ends". beforeQuestion waits only 3 min above 75 C, and nothing
  waits for the card to cool below 90 C before attempt 2. A hot card can therefore produce a second void and an INCONCLUSIVE that a
  wait would have avoided.
- A single nvidia-smi failure returns NaN, and `!(NaN < 90)` sets hot = true (line 37). One sensor glitch voids a whole run as "thermal".
  This costs a rerun but does not bias the result.
- None of these can let a bad run through: export-fu refuses any run whose status is not complete (export-fu.mjs:26). No rerun is needed.
  If an INCONCLUSIVE happens, check whether it came from the NaN or no-cooldown path before reporting it.

### 6. LOW: tally-fu has thinner structural checks than tally-lean (tally-fu.mjs:12-23, 27-28)
- Line 12 checks only the KEY count (16). It does not check: exactly 4 repeats × 2 rosters per model, one file per (arm, roster), and every
  hole id belonging to the roster. A verdict for a hole id does throw, because buildFile rejects unknown keys. That part is correct.
- `/124` is hard-coded in the printout. With finding 1's completeness assertion added, this becomes safe.
- export-fu builds the KEY correctly, so this is a guard against hand edits, not a live bug.

## Checked and sound
- **Like-for-like:**
  - Both arms read the same recorded prompts (prompts.<roster>.json, refused if missing, run-fu.mjs:25).
  - Both have the same item set (31, refused otherwise, line 23) and the same roster order per repeat (rosterOrder(repeat), paired by
    ABBA repeat numbers).
  - Both get max_tokens 1024, thinking off, one retry, and the same post chain.
  - Each run starts from a fresh load after stopping llama-server and unloading Ollama (line 45).
  - The smoke's matching prompt-token counts support byte-identical input.
  - The one known difference is finding 3.
- **Blinding (export-fu):**
  - Graders see only random 6-hex tags. The answers store's `model` field is the tag.
  - KEY lives in blind/, outside grade/. The grader's Read is allowlisted to the grader prompt and its own pairs file.
  - The order is a seeded shuffle of sorted random tags.
  - No CLAUDE.md sits in the lab parent folders (only CLAUDE.md.bak), so `--setting-sources project,local` loads no lab notes.
  - The style of the answer text can still hint at the model; that is unavoidable.
- **Id set (export-fu):**
  - It checks 31 = 11 + 20 and that b1 has no follow-ups.
  - Per run and roster, the sorted id list must equal the follow-up set. A duplicate or missing record refuses.
  - The pairs-file count is compared with the store count.
  - Holes are listed per tag in KEY.
- **Primary rule:** `W4 <= W38 + 4` is implemented as registered (tally-fu.mjs:26, 30).
  - W sums only class 'w' from buildFile's classOf, which is the same as tally-lean.
  - Model B is Qwen4 and model Q is Qwen3.8, matching the PREREG arms.
  - There is no double count: each tag is visited once, and holes are added once per tag.

## Not covered by this review
- The pairs file shows the grader only the follow-up question text (questions.json), not the parent question and answer the model saw.
  It is the same for both arms and the same as 7 Dec, so it does not bias the comparison. But some "wrong" verdicts on context-dependent
  follow-ups may be grader artefacts. This bears directly on whether the 7 Dec wrongs are "real", so look at the items that are wrong
  in 2 or more runs by hand.
- claude-grader.cjs, the judge's --export code and run-graders' behaviour were not re-reviewed (run-graders is stated to be a byte copy).
- The in-progress run's logs were not read.
