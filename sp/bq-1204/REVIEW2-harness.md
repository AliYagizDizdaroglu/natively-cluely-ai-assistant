# REVIEW2-harness (Opus, 2026-12-04 ~23:10): scoped re-review of fix round 1

**Verdict: GO for the night.** B1-B3 and SF1-SF7 are real fixes, and each one has a test that fails when the fix is removed.
**One tally-side fix (T1) is required before `node tally.mjs`.** It is not needed before launch: it changes no data the night collects.
N1-N3 are cheap, optional fixes before launch.

## Evidence (run by me)
- `node --test test/*.test.mjs`: **147/147 pass**.
- `node dry-run.mjs`: NIGHT DONE, 14 complete / 0 voided, 14 blocks written, 26 pairs files, every gate PASS, SWITCH-WORTHY.
- Mutation check, on a scratch copy of lib/ and test/. Each fix was reverted on its own, then fix1 (+ runner) tests were run.
  **Every one of these 15 reverts was killed**: B1 window = startedAtMs; B2 fwOf ignores firstAttempt; B2 firstAttempt taken from the retry;
  B3 rethrow; B3 tally ignores `exceptions`; B3 probe unwrapped; B3 version throws through; SF2 plan computed after preflight (2 fails);
  SF3 no unload before the wait; SF3 wait not capped; SF4 baseline taken once; SF5 OVL cache_prompt:false; SF1 Bonsai picked by image name;
  SF1 runner = any ollama.exe.
- Sampler timing: `nvidia-smi -l 1` piped from Node delivers **one line per second, about 110 ms after nvidia-smi's own timestamp**
  (7 lines in 7 s). It is not block-buffered, so stamping a sample with its arrival time cannot pull the previous model's samples into
  the window after `loadStartMs`. B1 holds on the real sampler.
- Process selectors were run on THIS machine's real `Win32_Process` list (435 processes, read-only). The only ollama/llama process is
  `ollama.exe` PID 33456 `serve`. The tray app is not running, and no runner is up (no model loaded).
  `selectOllamaRunnerPids = []`, `selectBonsaiPids = []`. Neither selects `serve`. The fixture test covers the tray app.
  The CIM JSON is 246 KB, under spawnSync's 1 MB default maxBuffer. If it ever went over, the result would be `[]`: the unload check
  then falls back to memory and STOPs, which is the safe direction.
- PREREG.frozen.md SHA256 = E719E8F9... = `plan.mjs` FROZEN_SHA256.

## (1) Fixes verified in code
| Item | Where | Verdict |
|---|---|---|
| B1 | runner.mjs:105 `loadStartMs` is set after the verified unloadAll (:92), Broadcast/baseline and the version wait. :122 `gpuPeakMB(loadStartMs)`. env-real.mjs:129 returns null when there are no samples. tally :73 skips null peaks; gates :212 returns UNDECIDED on NaN. | OK |
| B2 | replay.mjs:161 keeps `firstAttempt` from the first call. tally-core.mjs:8 maps a failed first attempt to +inf. COLD validity uses the same `fwOf` (+inf = valid, §2.2). | OK |
| B3 | runner.mjs:137-144 turns a block exception into `void-error` with `exceptions:1`. It re-throws StopNight, and re-throws anything once `finish` has run. The block is re-queued (:152). The version helper never throws (:64); Q blocks only (:100), which matches §5 "at a Q block start or end". The probe is wrapped (:169) and has a 180 s timeout (probes.mjs:236). `parseSmiNumber` returns NaN on bad output. | OK |
| SF1 | real-helpers.mjs:214-217. Bonsai = handle PID or an exe under natively-models. The runner is killed by command line or by the lib/ollama path. | OK |
| SF2 | runner.mjs:162 computes the plan right after the WoW wait. | OK |
| SF3 | runner.mjs:69-74: unload first, memory compared against baseline +1000, wait capped at stop-at. | OK |
| SF4 | runner.mjs:97 retakes the baseline while it is < 24. **The tally side is not OK: see T1.** | runner OK |
| SF5-SF7 | replay.mjs:202; fix1 SF6 brute-force bootstrap; raw request bodies pinned. | OK |

## (2) Gate semantics vs PREREG.frozen.md
These are unchanged: Q1/W1/W2/cat, G1, S1-S3 bands, C1, M1 threshold, L1, F1, the fails34 thresholds and `decide` precedence.
B2's +inf for a failed first attempt is the stricter reading of §2.2: the first word really came more than 10 s after the first send.
M1 null → UNDECIDED is a case PREREG does not cover, and it can never KEEP. One fix does move a gate:

**T1 (REQUIRED before tally): S4 falls back to block 8's baseline.** tally-core.mjs:67 uses
`[Q.baselineFps, B.baselineFps].find(x => x >= 24)`.
- PREREG §2.2 (line 246) fixes the baseline as block 7's 30 s no-model window. Ruling 10 says a baseline < 24 → INCONCLUSIVE (camera).
- The fallback is also anti-conservative. When block 7's reader gave ~0 fps, block 7's Qwen LOAD fps are ~0 too: a reader that stays
  alive at 0 fps does not trip the camera guard. Then "B p10 >= Q p10 - 2" passes trivially, which biases S4 toward PASS.
- Fix: `const baseline = load.Q.header.baselineFps;` (block 7 only). Keep the runner's retake; it is harmless and reported.
  Change the SF4 tally assertion in fix1.test.mjs:113 to expect UNDECIDED.

## (3) Left-as-is items
- **(a) env-real never run on hardware.** Accepted; the same caveat as before. The selectors and the sampler are now checked on this
  machine. Watch run.log's first 10 minutes: `baseline mb=`, `launch-cut`, block 1 `loadMs`/`onGpu`, the first `block-end`.
- **(b) A throwing block loses its records. Acceptable for tonight; it is neither a crash escape nor a wrong-count escape.**
  - `clients.chat` never throws (clients.mjs:12-29 catches everything). A model crash, an HTTP 5xx, a refused connection, a hang or a
    dead llama-server all come back as `error`/`hang` *records*. Three of them → void-request, which keeps its records and sets
    restarts=1 → §3.4 KEEP.
  - Exceptions can only come from harness code: post/checks (the app's own filter chain), detectors, env probes.
  - Wrong count: void blocks are never graded (the KEY needs a completed block). The re-run replaces the block. With no re-run, the
    matched-R rule drops the repeat for both models, and R < 3 gives UNDECIDED (never SWITCH).
  - Residual: a harness exception in the same B block as k already-recorded errors gives §3.4 a count of 1 instead of k+1. With k = 1,
    that could miss a KEEP. Low probability.
  - **N1 (optional, about 4 lines):** hoist `const sink = []` above the try in runOne and pass `ctx.records = sink`. In replay
    `runBlock`, use `const records = ctx.records ?? []`. In the catch, `finish('void-error', {...}, sink)`, so the block's reqErrors count.
- **(c) +1,500 MB unload allowance while Broadcast is alive.** Acceptable. It loosens only the memory leg of the unload check; ps-empty and
  process-gone are still required. With idle-on, the baseline already includes Broadcast, so the allowance double-counts.
  **N2 (optional, 1 line):** runner.mjs:18 `env.broadcastAlive() && !S.idleOn ? bcAllowanceMB : 0`.
- **(d) §3.4 counts every failed attempt; Qwen "restart" = unload only.** Acceptable. The bias is toward KEEP (the status quo), never
  toward SWITCH. Records keep `status`, `reqErrors`, `firstAttempt`, `erStatus` and `flushStatus`, so the morning report can also give
  the per-request count PREREG's narrower reading would use. It should show both if (d) decides a KEEP.

## Minor (no change needed tonight)
- **N3:** a single unreadable temperature (nvidia-smi NaN, runner.mjs:41) STOPs the night as `thermal` without a re-read. Before the fix
  it also ended the night (night-error), so this is no regression. A 3x re-read 5 s apart would make it recoverable.
- The sampler is never restarted. If `nvidia-smi -l 1` exits, the later blocks get peak = null, and M1 is decided only on the earlier
  blocks (tally :73 skips nulls). It does not bias toward one side; the report should list the per-block peaks.
- REPORT says SF4 "camera restarted first". runner.mjs:97 does not restart a reader that is alive but at 0 fps. Moot once T1 is applied.
- runner.mjs:32 `.catch((e) => { throw e; })` is a no-op.
- A Q load that hits an Ollama restart after the version check: 2 load-fails → Q skipped for the night → INCONCLUSIVE. This is
  pre-existing and a narrow window.

Not shown: nothing ran on the GPU. No real kill path, load, Broadcast or ffmpeg was exercised. The runner selector cannot be tested
against a live `ollama runner` until Qwen is loaded (the user, at launch: `tasklist | findstr /i "ollama llama"`).
