# REREVIEW: q4-1207 night chain fix round (Opus, read-only, 8 Dec)

**Verdict: GO after one small fix (F1).** Fixes 1-7 are in the code and match the claims. M1, M2, S1, S2, S3 and L2 are closed. One narrow false-PASS path remains in gate 0: a sampler that stops logging mid-run. It is a 2-3 line fix. Everything else below is low or report-only.

Evidence: `node --test test/*.test.mjs` gave 85/85 pass, with no files left in NIGHT. I checked the real Broadcast client-core logs (Grep, read-only) against `effectStateFromLog`. I also checked the q4-1206 `bonsai-load-check` events. Nothing was run against the GPU, models, Broadcast or the scheduled task.

## Claims checked

| # | Claim | Status | Where |
|---|---|---|---|
| 1 | Camera starts before the load. The guard checks Broadcast, camera and effect. PASS needs `'on'` | OK | run-g.mjs:73, 79, 93; test run-g:99, 169 |
| 2 | s3-wait has no deps | OK | night.mjs:33; test night:136-145 |
| 3 | PASS/FAIL/INCONCLUSIVE; INCONCLUSIVE is retried once; only PASS/FAIL are final | OK | run-g.mjs:105, 110-127; night.mjs:99 |
| 4 | baselineMiB is read before the load | OK | run-g.mjs:82; it is only recorded and never decides |
| 5 | Each graders step reruns once on non-zero | OK | night.mjs:31, 38, 72-75; only the grader steps |
| 6 | Load check uses 14,030,000,000 B | OK | env-g.mjs:95 (see the threshold section) |
| 7 | Step-5 cross-batch note; S3 poll log | OK | tally-g.mjs:105 (always printed); night.mjs:58 |

## Fix needed

**F1. A sampler that dies or stalls mid-run can give a false PASS** (run-g.mjs:81, 87, 91-92; env-g.mjs:73, 75)
- `gpuPeakMB(since)` takes the max of whatever samples exist after `since`. It returns null only when there are none.
- Suppose `nvidia-smi -l 1` logs a few pre-load samples and then exits or stalls. That can happen on a driver hiccup, and nothing watches the process.
- In that case the peak is roughly the baseline, a few GB, and it passes the 15,360 limit.
- `onGpu` is decided by separate one-shot `smi` calls in loadModel, so it still reads true. The verdict would be PASS.
- Fix (cheap, and either one is enough):
  - Plausibility check: the peak must be at least the post-load reading. For example, record `postLoadMiB = env.gpuMemMB()` after `loadModel`. If `peakMiB < postLoadMiB`, or `peakMiB < baselineMiB + 0.9 × 13,380`, mark it INCONCLUSIVE ('sampler did not cover the run').
  - Or a coverage check: the newest sample is within ~10 s of the block end, and the sample count is at least half the block's seconds. This needs a sample-count accessor; env-g exposes none, so the first option is simpler.
- Add one test: samples stop after the load, so peak equals baseline, and the verdict must not be PASS.

## Questions asked, answered

**Can effect `'unknown'` count as on?**
- No. The guard voids only on `'off'` (run-g.mjs:73).
- The end check requires `=== 'on'` (run-g.mjs:93). `'unknown'` makes the attempt INCONCLUSIVE, and after the retry it is not PASS. Test run-g:169 covers this.

**Sampler NaN?**
- `parseSmiLine` drops non-finite lines, so stored samples are always finite (real-helpers.mjs:35-37).
- No samples gives null, which is INCONCLUSIVE (run-g.mjs:91).
- NaN cannot reach the comparison at :92. The only gap is partial coverage (F1).

**Does a retry reuse stale peak samples?**
- No. `S.samples` is never cleared, but each attempt takes a fresh `since = env.now()` after its own `startSampler`, and `gpuPeakMB` filters `t >= since` (run-g.mjs:81-83).
- Attempt 1's sampler is killed in its finally (:101), so it cannot add late samples.
- `reset()` clears the thermal flag for each attempt.

**Is the state clean between attempts?**
- Attempt 1's finally stops, in order: llama-server (stopBonsai), the sampler, the camera (if `cameraStarted`, which is set before the call, so a throwing `cameraStart` is still cleaned up), and then Broadcast, only if that attempt started it (:99-104).
- Attempt 2 runs stopBonsai and unloadQwen again, and restarts Broadcast if it is not alive (:77-78). That restart includes the 45 s settle.
- Side effect: `stopSampler` also clears env's `refreshPs` and cpu timers (env-g.mjs:74). This is harmless here: `unloadQwen` calls `refreshPs` itself, and `cpuPct` is only reported.
- `stopBroadcast` (:103) is outside a try. A throw there would escape `runGate0`, and no gate0.json would be written. `taskkill` goes through spawnSync, so this is practically impossible. If it happened, the night would log `s4-gate0 failed exit=2`, which is loud.

**Does env-real's effectState/cameraStart behave as run-g assumes?**
- Yes, and the real logs confirm it.
- Session 2026-12-06 13:48:37:
  - `count=1 effects=[EC:1]` at +11 s after launch, without a consumer;
  - `count=0 effects=[]` at +41 s (idled);
  - `count=1 [EC:1]` at +46 s, when a consumer appeared.
- The 12-07 session shows the same on-then-idle pattern.
- `startBroadcast` waits 45 s (env-g.mjs:63), so the idle line has already been written before `cameraStart`. The final `'on'` therefore reflects run-g's own reader, not the startup burst.
- The parser regex matches all 22 lines in the 10 logs on this machine.
- `cameraStart` only spawns ffmpeg and sleeps 5 s. `cameraAlive` is process-alive, not frames-flowing (runner.mjs checks fps ≥ 24; run-g does not). Because the effect log goes to `count=0` without a consumer, a reader that is alive but not consuming should end in `'off'` or a void, not PASS. See L-a.

**Is the 14.03e9 threshold consistent with bonsaiOnGpu?**
- Yes. `bonsaiOnGpu` uses the log path only when "offloaded N/N layers" is printed. b13016 never prints it: there are 0 matches in any q4-1206 llama-*.log. So the mem path decides.
- The threshold is rise ≥ 0.9 × fileMB, with `fileMB = 14,030,000,000 / 1,048,576 = 13,380.0 MiB`, so it needs 12,042 MiB. The units are MiB against nvidia-smi MiB, which is consistent.
- Calibration from q4-1206 (IQ2_XS on the same build and the same args): rise 12,573 MiB against shard 1 of 12,355 MiB, that is file + 218 MiB. KV and compute buffers more than offset the CPU-held parts.
- By analogy, a correct GSQ load should rise to about 13,380 + overhead, about 13.4-14.8 GB. That is 10-20 % above the need.
- The old file-size threshold, 0.9 × 14,818 = 13,336 MiB, would have been marginal. The change removes a false-FAIL risk, so it is the right direction.
- Residual risks:
  - The 1.02 GB / 0.49 GB split comes from the model card ("per the controller"), not from a measurement. If it is wrong in the high direction, the check is only more permissive.
  - A partial offload of up to ~1.3 GB plus overhead would pass the rise check. As in L1, `-ngl 99` makes llama.cpp abort rather than partially offload, and a WDDM spill would breach the peak limit.
  - Morning check: `riseMB` in out/events.jsonl should be ≥ ~13,380.

## Low / report-only

- **L-a. Camera frames are not checked** (run-g.mjs:79). Recording `env.cameraBaseline(10000)` (fps) in gate0.json would give the morning direct evidence that the reader consumed frames. Optional; the effect state already covers it.
- **L-b. The gate 0 reasons never reach night.log in a real run** (night.mjs:71-80; run-g.mjs:180).
  - run-g exits 1 whenever the verdict is not PASS. night.mjs records `failed exit=1` at :74 and `continue`s before the gate branch reads gate0.json.
  - The verdict and reasons therefore appear only in out/gate0.json (and run.log), and only on a later rerun through the skip path.
  - Test night:165 fakes exit 0 with `pass:false`, which the real child never does.
  - Fix: read gate0.json for gate steps before the exit check, or have `--gate0` exit 0 when it wrote a verdict. The morning report must read out/gate0.json `verdict`/`reasons`/`attempts` in any case.
- **L-c. A NaN load check reads as FAIL, which is final** (env-g.mjs:88, 95; run-g.mjs:90).
  - If either one-shot `smi('memory.used')` fails, `riseMB` is NaN and `onGpu` is false. That gives verdict FAIL, which is final for the night.
  - This is a measurement failure recorded as a measured FAIL. It is the safe direction (no false PASS), but it would cost the night.
  - `loadModel` returns only `onGpu`, so run-g cannot tell the two apart. Fixing it means also returning `riseMB` (an env-g change, so the env-g diff test must be updated). Optional.
- **L-d. A request that is not ok is a FAIL** (run-g.mjs:96). This is a gate-0 criterion that PREREG-gsq does not state (PREREG names load and fit only). It is defensible, because a timeout at the memory limit is a fit symptom. Name it in the report if it is the reason.
- **L-e. A load throw is INCONCLUSIVE, not FAIL(load)** (run-g.mjs:98). PREREG says a failed load means STOP. After 2 throws, gate0.json says INCONCLUSIVE with an `error: llama-server ...` reason, and pass is false, so the GSQ steps still stop. Only the label differs. A morning rerun would retry, and L8 (no newer build unattended) still applies.
- Earlier lows L3-L9 are unchanged and were not re-checked.

## Not covered

- No live exercise of gate 0, Broadcast, the camera or the scheduled task. The proofs above are code reading, fakes (85 tests) and old logs.
- Did not run `night.mjs --dry`, because it writes night-dry.log and DONE-dry.json.
