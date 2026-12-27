# REVIEW: q4-1207 night chain (Opus, read-only, 8 Dec)

**Verdict: GO with fixes.** Two items must be fixed (or pre-verified) before tonight: M1 and M2. The tally logic is sound. Nothing found lets a missing verdict, a hole or a failed W38 read come out as PASS or CANDIDATE. Arm G is like-for-like with the fu B arm. Blinding holds.

Evidence run: `node --test "test/*.test.mjs"` gave 77/77 pass and left no files in NIGHT. `night.mjs --dry` was NOT run: it writes `night-dry.log` and `DONE-dry.json` and does not clean them up.

## MUST FIX before tonight

**M1. Gate 0 never measures Broadcast with eye contact on, so a false PASS is possible** (run-g.mjs:70-76, 87-91)
- PREREG-gsq Gate 0 requires peak memory "with NVIDIA Broadcast running (eye contact on)".
- runGate0 only makes sure the process is alive. It never starts a camera reader (`env.cameraStart`).
- With no camera consumer, Broadcast idles its effects. The q4-1206 helper notes this: `effectStateFromLog` says "count = 0 means the effects were idled down".
- The predecessor runner handles this. It calls `cameraStart` in `ensureBroadcast` (runner.mjs:57). It voids a Broadcast block on `effectState() === 'off'`, on a dead camera reader, or on Broadcast dying (runner.mjs:116-119).
- In run-g, `effectState` is only recorded (concern 2 in REPORT-build) and never decides.
- Failure scenario: Broadcast is alive but idle and holds less VRAM. The peak reads under 15,360 MiB, so gate 0 PASSes. G is then run and judged as "fits beside Broadcast" when it was never measured that way.
- Fix:
  - After Broadcast is alive and before `loadModel`, call `await env.cameraStart()`.
  - Add a guard for the sample: Broadcast alive, camera alive, and `effectState() !== 'off'`.
  - At the end, require `effectState() === 'on'`. Record `'unknown'` as a reason; do not pass on it silently.
  - Call `env.cameraStop()` in the finally block, before `stopBroadcast`.
  - Add one test for "effect off → FAIL" and one for "camera started before load".

**M2. S3 depends on S1, so one unexercised PowerShell call can cancel the whole GSQ night** (night.mjs:33, `deps: ['s1-dl']`)
- S1 (`Enable-ScheduledTask` + `Start-ScheduledTask`) has never run. REPORT-build concern 1 says it may need elevation.
- If S1 exits non-zero, S3, S4, S5 and S6 are all `skipped-dep`. This happens even if the controller or the task itself got the download going.
- S3 needs no dependency: it already ends on `done==='FAILED'` or at the deadline.
- Fix: `deps: []` for `s3-wait`. Update the test "S1 failing ... skips the wait and everything after it".
- If you do not fix it, run S1's exact command by hand now and confirm the task is Running.

## SHOULD FIX (cheap; each one affects whether the morning has a usable answer)

**S1. Infrastructure failures in gate 0 are recorded as "gate 0 FAIL", and that is final for the night** (run-g.mjs:70, 80, 82, 86; night.mjs:93)
- These all set `pass:false`: "Broadcast did not start", "sampler logged nothing", a thrown load error (`llama-server exited` or a health timeout), and a wow/thermal void.
- The `s4-gate0` marker is "gate0.json exists", so the night never retries.
- PREREG says STOP only when load or fit fails. A Broadcast or sampler glitch is neither, but it reads as "G does not fit".
- Fix options:
  - Add `verdict: 'FAIL' | 'INCONCLUSIVE'` to gate0.json. FAIL is only for an onGpu false or a peak over the limit; a load error counts as FAIL(load).
  - Or retry gate 0 once on the INCONCLUSIVE reasons.
- At minimum, the morning report must quote `reasons`, not only `pass`.

**S2. No baseline GPU memory before the load in gate0.json** (run-g.mjs:69-73)
- The peak is the whole card. Leftover memory inflates it and can cause a false FAIL. Examples: an Ollama runner that has not unloaded yet (`unloadQwen` waits only 20 s and never force-kills), or any process the user starts.
- Record `env.gpuMemMB()` just before `loadModel` (`baselineMiB`) so the morning can tell "G is too big" from "something else held memory".

**S3. One flaky grader file is never retried, so the tally is skipped**
- In run-graders.mjs:55, a failure that is not a usage error is pushed to `failed`, and the script exits 1.
- `s2-grade-fu` then fails, which skips `s2-tally-fu`. In tally-g, W38 becomes INCOMPLETE.
- Likewise `s6-grade` fails, which skips `s6-tally`, so there is no verdict at all.
- Rerunning skips files that already have verdicts, so it is safe. Add a second graders step for each set (e.g. `s2-grade-fu-2`, `s6-grade-2`) that runs only if the first one exits non-zero, or simply always runs.

## LOW / report-only

- **L1. Load check slack (the 0.9 × file-1 rise in real-helpers.mjs:17).** The concern was a silent partial offload. It cannot happen here:
  - With an explicit `-ngl 99`, b13016's `--fit` aborts. llama-common.dll holds the string "n_gpu_layers already set by user … abort", and `--fit` only "adjust[s] unset arguments".
  - A WDDM sysmem spill would push the peak past 15,360 MiB.
  - Residual risk only. Note that file 1 alone is 14,818 MiB. With Broadcast, the KV cache and compute buffers on top, a gate 0 FAIL on fit is the likely outcome. That is a legitimate result, not a bug.
- **L2. Wrong noise text on the step-5 line** (tally-g.mjs:101, 105).
  - It prints "(…step 6 is graded in a different batch than the 7 Dec numbers)".
  - The real step-5 caveat is different: WG (NIGHT batch) and W38 (fu batch) are graded in different batches. Grader batch noise (up to 8/110) is larger than the margin of 4, so the note will always print.
  - The morning report must say this in words: step 5 is a cross-batch comparison that the PREREG did not anticipate.
- **L3. (d) counts `empty` (a hole) as a request that is not ok** (tally-g.mjs:91, `status==='ok'`). This is a defensible reading of "every request is ok", but one empty answer in 252 makes G NOT A CANDIDATE (d). Name it in the report if (d) is the only failing condition.
- **L4. PREREG "reported" items not implemented:** GPU memory without Broadcast, and the RAM working set (REPORT-build concern 3). A cheap partial fix: put `postWarmMiB: env.gpuMemMB()` and `broadcastAlive` in the runSet header (run-g.mjs:106).
- **L5. `runSet` records `onGpu` but never acts on it** (run-g.mjs:106, 110). This matches run-fu, so it is like-for-like. A spilled load would surface only as a slow (d). The morning should check that `onGpu` is true in every g-*.json header.
- **L6. One load throw ends the whole step.** A throw from `loadModel` in `runOnce` (e.g. a health timeout) propagates: there is no attempt 2 and no later runs, and the child exits 2. It is loud and recoverable by a rerun. It matches run-fu.
- **L7. No heartbeat while S3 waits for hours, and no per-child wall clock.**
  - The only unbounded wait is the intended `wowRunning` loop.
  - The client times out after 30 s to the first token and 60 s in total. The llama health check gives up after 300 s. Each grader attempt times out after 45 min.
  - Debuggability is adequate: night.log, logs/<step>.{out,err}.txt, NIGHT/run.log, out/events.jsonl, out/llama-N.log, out/gpu.jsonl and grade/grading/*.
- **L8. The newer llama.cpp fallback from PREREG is not implemented.** It needs a download, which is not allowed unattended. A load failure on b13016 appears as gate 0 FAIL with an `error: llama-server …` reason. To retry, delete out/gate0.json in the morning.
- **L9.** The tests leave temp dirs in %TEMP%, and the `--dry` outputs are not cleaned up.

## Checked and OK

- **Tally, gate 0 and steps 5-6:**
  - WG counts only `w` (correctness 0 or on_topic 0). Holes are excluded, the same way as in tally-fu.
  - W38 is parsed from tally-fu's `Qwen38:` line. A refusing tally-fu gives INCOMPLETE, and INCOMPLETE can never be CANDIDATE.
  - The tally refuses when a verdict file is missing, an answered id has no verdict, a hole has a verdict, the KEY shape is wrong, or block records are short.
  - All boundaries are inclusive: (b) ≤ 10, (c) ≥ 78.0 on the mean of the 2 run totals out of 126 (the 7 Dec unit), (d) p90 ≤ 8333 over the 252 records with first-attempt misses counted as +Infinity.
  - The night runs S4 → S5 only on `pass === true`.
- **Like-for-like:**
  - env-g differs from env-real only in the GGUF line and the import specifiers (diffed).
  - LLAMA_EXE (b13016), LLAMA_ARGS and port 8091 are identical. Both arms use the same `makeLlamaClient` (sampling 0.7/0.8/20/1.5/0/1.0, thinking off, 1024 tokens), the same replayer and `loadAppChain`, and the same rosterOrder by repeat (fu r1-4; full r1 and r3).
  - `block.no` is unused by the replayer.
  - The load check uses `fs.statSync(GGUF).size`, which is file 1 = 15,537,914,144 B, the size download.mjs pins.
  - File 1 is published as a 2-way split, so llama.cpp loads -00002 itself.
- **Blinding:**
  - Graders see random 6-hex tags only. KEY is in NIGHT\blind, outside grade\.
  - The grader may read only the frozen prompt and its own pairs file, and may write only its own verdict file.
  - The fu and NIGHT roots (export, verdicts, order.json, KEY) are fully separate, so tags cannot collide or overwrite each other.
- **Clean-up:**
  - run-fu unloads Qwen at the end, and run-g's `main` finally stops llama-server.
  - Gate 0 stops Broadcast only if it started it.
  - Every child calls `process.exit`, and the night exits 0 or 1 after writing DONE.json in a finally.
- **GPU contention:** the download (network and disk) overlaps only S2 (the fu runs), whose deciding numbers are not timing. S3 blocks all G GPU work until the download and both SHA256 checks are done.

## Pre-flight (operational, not code)

- **Download ETA:**
  - 37.30 GB still to fetch (52 MB are present) at curl's 1500K cap (1,536,000 B/s) takes about 6.75 h.
  - If the night starts at about 02:30, the download is OK at about 09:15 at the earliest. The 12:00 deadline fails if the average rate drops below about 1.1 MB/s.
  - So gate 0, the fu/full runs and 14 grader files will run in DAYTIME, roughly 09:30-13:00.
  - Until DONE.json exists, the PC must stay awake (check the sleep settings and Windows Update restarts). The user must not use the GPU, the Natively app (its Qwen fallback loads Ollama), WoW or Broadcast.
- **Scheduled task:** confirm Natively-gsq-download can be enabled without elevation (see M2). Check its conditions: AC power, idle, execution time limit. Check that no trigger re-runs it later: a re-run re-hashes 37 GB during the G runs.
- **Grader token:** confirm claude-grader.cjs's token is visible to the detached night process. Exit 3 means the token is missing, and grading stops.
