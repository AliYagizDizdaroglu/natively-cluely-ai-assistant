# q4-1207 fu: follow-up-only check, Qwen4 IQ2_XS vs Qwen3.8 Q3_K_XL (written BEFORE any run; hash in ../LEDGER.md)

## Question
On 7 Dec, 8 of Qwen4's 12 wrong answers came from follow-up questions, which are only 31 of the 126 items (binomial p = 0.0025).
6 of those 8 were in a single run. Is the follow-up weakness real?

## Setup (identical to q4-1206 except the item set and the order)
- Items: the 31 follow-ups (ids ending in F) of the q4-1206 rosters. h40d has 11 and s50m has 20; b1 has none.
  The prompts are the recorded app prompts in q4-1206/harness/data. Each follow-up carries the app's recorded parent question and
  answer, so both models get byte-identical input.
- Arms:
  - Q4 (B): Qwen4-35B-A3B UD-IQ2_XS on llama.cpp b13016, with the q4-1206 LLAMA_ARGS.
  - Q38 (Q): qwen3.8-27b:ud-q3_k_xl on Ollama 0.40.18.
- Sampling: q4-1206 clients.mjs, unchanged. Temperature 0.7, top_p 0.8, top_k 20, presence 1.5, min_p 0, repeat 1.0,
  max_tokens 1024, thinking off.
- Mode: NAT, through the harness replayer, with one retry per failed request. Answers go through the app's spoken-answer chain
  (app-chain.mjs).
- Runs: 4 per model in ABBA order: B1 Q1 Q2 B2 B3 Q3 Q4 B4. Each run starts from a fresh load: the other model is stopped and
  unloaded first. Warm-up is the harness default ("Say OK"); it changes speed, not quality.
- Grading:
  - The q4-1207 grade-kit path: blind 6-hex tags, the judge's --answers --export, and run-graders.mjs.
  - Opus (claude-opus-5-5) through claude-grader.cjs with the frozen interview60.grader-prompt.md.
  - ONE AT A TIME, `--setting-sources project,local`, in a seeded shuffle.
  - 16 files: 8 runs x 2 rosters.
- Classes: g / k / w, exactly as gates.mjs buildFile classOf assigns them (the same as tally-lean). A missing or empty answer is a
  hole: it counts as not acceptable and is not counted as wrong.

## Primary rule (decides)
W4 = Qwen4 wrong answers over its 4 runs x 31 = 124 answers. W38 = the same for Qwen3.8.
- PASS if W4 <= W38 + 4: the follow-up weakness is not confirmed, and the next step is the Ollama upgrade + in-app smoke, after the
  user's go.
- FAIL if W4 > W38 + 4: the weakness is confirmed for IQ2_XS, and the next step is a bigger quant (IQ2_S, which needs the user's
  download permission).

Why +4, and not the +2 mentioned in chat (calibrated before the run):
- If the two models are truly equal on follow-ups (~5 wrong each), the SD of W4 - W38 is ~3.2. Then +2 would wrongly FAIL Qwen4
  ~25% of the time, while +4 does so ~10% of the time.
- If the 7 Dec rates are real (Qwen4 8/62 = 13% -> ~16, Qwen3.8 2/62 = 3% -> ~4, SD ~4.5), +4 wrongly PASSES Qwen4 only ~4% of
  the time.

## Void / rerun (decided now)
- If a run has more than 2 answers that are not status ok after the retry, or more than 2 holes, it is rerun once.
- A run voided by an external event (WoW starts, GPU at 90 C or above) is rerun once after the event ends.
- If the same run is voided twice, the result is reported as INCONCLUSIVE.
- Grader usage errors: the runner waits and retries (run-graders.mjs). If grading stops, the result is reported as INCOMPLETE,
  never partially tallied.

## Reported, not deciding
- Acceptable answers per arm and per run.
- Items wrong in 2 or more runs.
- Per-run wrong answers.
- Words per answer.
- First word (NAT, after a "Say OK" warm-up).

## Not covered
- Main questions.
- Speed inside the app or through Ollama.
- Parents answered by Qwen itself: the follow-ups carry the app's recorded parent answer.
