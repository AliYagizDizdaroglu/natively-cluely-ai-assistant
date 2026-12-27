# REVIEW-hotfix (Opus, 2026-12-05 02:30 local) - ABORT1 fix: bonsaiOnGpu

## Verdict: ACT NOW (2 items, both before the relaunch) - the night-side fix itself is OK

State observed 02:28-02:30: the relaunched chain did NOT run the night. run.log `night-stop reason=calibration-missing`
(out/calibration.json had been moved to abort1 with the rest of out/); chain went on to vision.mjs, which logged
`vision-start-failed model=Q phase=A` 18 s in, although its llama-server log shows `model loaded` + `listening` and the GPU read
12,523 MiB. The controller has since moved this to abort2/ and restored out/calibration.json; at 02:30 nothing is running.

### ACT NOW 1 - vision still uses the broken check (would have failed BOTH models at ~08:00)
lib/vision-env.mjs:47 `onGpu: parseOffload(log).ok` - same b12854 default-verbosity log (verbosity = 3), no offload line ->
every startServer returns onGpu:false -> vision-run marks Q and B failed -> zero rows, summary DONE with failedModels [Q,B].
Proven tonight (abort2/vision/run.log + abort2/vision/logs/llama-1-Q.log). vision.mjs is a fresh child process after the night,
so editing the file before (or even during) the night takes effect. Exact fix in startServer:

```js
import { parseOffload, bonsaiOnGpu, parseSmiNumber, selectBonsaiPids, psEmpty } from './real-helpers.mjs';
// ... before S.proc = spawn(...):
const memBeforeMB = smi('memory.used');
// replace line 47 `return { ms, onGpu: parseOffload(...).ok };` with:
await sleep(3000);
const g = bonsaiOnGpu({ logText: fs.readFileSync(logf, 'utf8'), memBeforeMB, memAfterMB: smi('memory.used'),
  fileMB: fs.statSync(model === 'Q' ? S.qwenPath : BONSAI).size / 1048576 });
env.log(`${new Date().toISOString()} vision-load-check model=${model} proj=${withProjector} how=${g.how} rise=${g.riseMB ?? -1} need=${g.needMB ?? -1} ok=${g.ok}`);
return { ms: Date.now() - t0, onGpu: g.ok };
```
(fileMB = the model GGUF only; the projector only adds to the rise, so the threshold stays conservative.) A test like
loadcheck.test.mjs is not reachable here (vision-env is real-only); prove it with one real start of each model before relaunch,
or accept that vision's own log line will show it in the morning.

### ACT NOW 2 - relaunch prerequisites
- out/calibration.json must exist with pass:true before chain.mjs starts (restored now: 231 B, 2026-12-04 21:56; same file the
  night accepted at 01:37 - fine to reuse, the detectors did not change).
- Any future "move out/ to abortN" must leave calibration.json behind (or re-run `node calibrate-detectors.mjs`).
- Later start = smaller set via the frozen launch cut (full set needed start by ~02:08): expected outcome risk is
  INCONCLUSIVE, not a wrong verdict.

## (1) Correctness of bonsaiOnGpu in env-real.mjs - OK
- Units: nvidia-smi `memory.used` nounits = MiB; `size / 1048576` = MiB. Consistent. Bonsai 7,273 MiB -> need 6,545.
- memBefore timing: runner.runOne calls `unloadAll()` (line 94: verified = Qwen ps empty, no Bonsai process, mem <= baseline+600
  [+1,500 if Broadcast alive]) and then loadWithRetry -> loadModel, which reads memBefore immediately before spawn. The previous
  model is out of the reading. A retry also goes through unloadAll first.
- Late VRAM release of the previous model after memBefore lowers the rise by at most ~600 MiB: 8,621 - 600 = 8,021 >> 6,545. No
  false fail.
- Broadcast: LOAD blocks start Broadcast + camera + 30 s baseline BEFORE the load, so its allocation precedes memBefore. Growth
  during the 6-15 s load could only inflate the rise (false pass), and only matters together with a partial offload (below).
- Health 200 comes after `model loaded` (weights + KV + compute allocated); the 3 s settle is enough.
- NaN memory -> rise NaN -> ok:false -> safe direction (costs a retry; two transient smi failures would skip Bonsai for the night -
  acceptable, logged as load-fail + bonsai-load-check event).

## Threshold vs partial offload - should-fix, NOT blocking
0.9 x file does NOT catch a mild partial offload. Full load rise 8,621 = 7,273 weights + ~1,350 KV/compute. At 80 % of layers on
GPU: ~5,820 + ~1,100 = ~6,900 > 6,545 -> PASSES. The check only catches below ~70 % of layers. Realistic risk tonight: very low
(-ngl 99, 7.3 GB model, verified-empty 16,384 MiB GPU, Broadcast ~1-1.5 GB; the 01:37 load and the 12-04 Ollama check were fully on
GPU), and a partial offload would also show in M1 peakMB and decode speed. Tighter, still-safe threshold for the next code change:
`rise >= fileMB` (full load clears it by ~1,350 MiB; still >600 MiB after a late release). Not worth another restart.

## (2) Other users of parseOffload / onGpu
- lib/vision-env.mjs:47 - BROKEN (ACT NOW 1).
- runner.mjs:31 loadWithRetry, :111 header.onGpu = lm.onGpu -> now from bonsaiOnGpu for B, psFullyOnGpu for Q (Ollama /api/ps;
  unaffected). LOAD blocks use the same loadModel -> fixed.
- tally-core.mjs:74 bOnGpu = every complete B block header.onGpu === true -> correct with the fix.
- M1 (peakMB) comes from the nvidia-smi sampler since header.loadStartMs, independent of the offload check - unaffected.
- ollama-bonsai-check.mjs: Ollama path, not llama-server - unaffected. env-fake/vision-fake: fakes.

## (3) Wrong-verdict risks in the relaunched night
- None found from the hotfix. The abort1 Q blocks are excluded (no matched Bonsai) - correct.
- Tests run: `node --test test/loadcheck.test.mjs test/fix1-helpers.test.mjs` -> 7/7 pass. loadcheck uses the real abort1 log
  (no offload line confirmed: 9 lines, verbosity = 3).

Not shown: no real load was run by this review; the vision fix is untested (real-only path); Qwen-on-llama-server + F16 mmproj fit
in 16 GB under vision was not re-checked here.
