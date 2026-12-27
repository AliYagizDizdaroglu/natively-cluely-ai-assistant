# q4-1207 gsq: ISTA-DASLab Qwen4-35B-A3B GSQ-RCO IQ3_XXS + Q8_0 n-gram table (written 7 Dec, before any download or run; hash in ../LEDGER.md)

## Setup (same as fu/PREREG.md unless stated)
- Arm G:
  - Files: dl-1207gsq/Qwen4-35B-A3B-GSQ-RCO-IQ3_XXS-00001-of-00002.gguf, plus the Q8_0 n-gram table saved as -00002.
  - Server: llama.cpp b13016 with the q4-1206 LLAMA_ARGS. If b13016 cannot load the files, the newest official Windows CUDA release
    is used (the user allowed this), and the build is named in the result.
  - Client: the q4-1206 llama client, unchanged. Sampling 0.7/0.8/20/presence 1.5/min_p 0/repeat 1.0, thinking off via
    chat_template_kwargs, max_tokens 1024. No MTP / speculative decoding.
- Graders: the same as fu: Opus claude-opus-5-5 through claude-grader.cjs, the frozen grader prompt, one at a time,
  `--setting-sources project,local`, blind tags.

## Gate 0: load + fit (step 3-4; it decides whether 5-6 run)
- The model loads, and the load check finds no CPU-offloaded weights.
- Peak GPU memory with NVIDIA Broadcast running (eye contact on) during a 10-question NAT sample is <= 15,360 MiB. The card has
  16,384 MiB; this keeps 1 GB of headroom, and Qwen3.8 uses 14,058 MiB today.
- If either fails: STOP; steps 5-6 are skipped and reported.

## Step 5: follow-ups (decides "is the follow-up weakness fixed")
- 31 follow-ups x 4 runs of G. Compared against the 4 Qwen3.8 runs of fu step 2, flown the same night.
- WG = G's wrong answers over 124. PASS if WG <= W38 + 4 (same margin and calibration as fu/PREREG.md).

## Step 6: all 126 questions x 2 runs (decides "is it a candidate overall")
- NAT mode, 2 runs, 6 grader files.
- The reference is the 7 Dec graded numbers (q4-1207/REPORT.md): Qwen3.8 85.0 acceptable / 6 wrong; Qwen4 IQ2_XS 89.5 / 12.
- CANDIDATE if all of the following hold:
  - (a) Step 5 PASSes.
  - (b) G's wrong answers over the 2 runs are <= 10 (Qwen3.8's 6 + 4).
  - (c) G's mean acceptable is >= 78.0 (Qwen3.8's 85.0 - 7, the largest run-to-run noise seen).
  - (d) Every request is ok after a retry, and the first word p90 (NAT) is <= 8,333 ms (the app's Qwen slot).
- Otherwise NOT A CANDIDATE, with the failing condition named.
- Caveat fixed now: step 6 is graded in a different batch from the 7 Dec numbers (same grader model and prompt). Graders have
  differed by up to 8/110 between batches, so a margin under ~8 is reported as within batch noise.

## Reported, not deciding
- Acceptable answers / wrong answers / holes per run.
- First word p50/p90.
- Tokens/s.
- Load time.
- GPU memory with and without Broadcast.
- RAM working set.
- Answer length.

## Not covered
- Ollama.
- The app.
- The BF16 table (the publisher's measured setting).
- MTP speculative decoding.
- Vision.
- Thinking on.
