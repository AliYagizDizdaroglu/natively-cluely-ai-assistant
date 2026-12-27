# REVIEW-harness (Opus, 2026-12-04, before the unattended night)

**Verdict: FIX FIRST.** Three blocking defects. One of them (B1) would make M1 fire KEEP QWEN on any real night. The other two make the
night die on a recoverable event (B3) or hide a Bonsai deadline miss (B2). Each fix is small. The rest of the harness is faithful to
PREREG r3.1 + A1/A2.

Evidence I ran myself: `node --test test/*.test.mjs` passes 127/127. `node dry-run.mjs` ends NIGHT DONE with 14 blocks, 26 pairs files,
SWITCH-WORTHY, and every gate PASS. `tasklist` shows `ollama.exe`, `Wow.exe` (WoW is running now, 5.3 GB) and `WowVoiceProxy.exe`.
`ollama --version` is 0.40.18. All of these paths exist: the Ollama install dir (`ollama.exe`, `ollama app.exe`, `lib\ollama\llama-server.exe`;
there is **no `ollama_llama_server.exe`**), the llama-server exe, the GGUF, the Broadcast exe, ffmpeg and nvidia-smi.
`llama-server --help`: `--reasoning` defaults to `auto` (so `reasoning_effort:"none"` works without a flag, as in 12-04).
In the real Broadcast client-core log, the line `EffectCombinationUpdate | end | ... count=1 effects=[EC:1]` / `count=0 effects=[]`
matches `effectStateFromLog`. With the real `data/roster.json`, the category sizes are 20/9/46/30/13/15/43/44/39 = PREREG §2.3.
Not run: anything on the GPU, Ollama load/unload, llama-server spawn, Broadcast/camera, graders.

## Blocking

**B1. M1 footprint includes the PREVIOUS model's memory, so M1 fires KEEP for certain on a real night.** `lib/runner.mjs:70` sets
`header.startedAtMs = env.now()` *before* `await unloadAll()` (:80). `:106` then takes `header.peakMB = env.gpuPeakMB(header.startedAtMs)`.
`env-real.mjs:62` returns the max over every 1 s sampler line since that time. At the start of every B block, the preceding Q block's
Qwen (~13.5 GB+) is still resident while `/api/generate keep_alive:0` and the ps polls run. The sampler will log at least one such
sample, so footprint_B ≈ footprint_Q, `fB <= fQ - 3000` fails, and `gateM1` returns KEEP (`gates.mjs:213`), so the verdict is KEEP QWEN.
The fake env hides this: `env-fake.mjs:39` resets `S.peak = idle()` at load, and `env-dry.mjs` resets it per block.
Fix: after `unloadAll()` and before `loadWithRetry`, record `header.loadStartMs = env.now()` and use `env.gpuPeakMB(header.loadStartMs)`.
In `env-real.mjs:62`, return `null` when there are no samples since then (sampler dead), not `Math.max(0)` = 0. Otherwise a dead
sampler gives a negative footprint. Add a runner test where the fake env keeps the previous model's memory until unload, and a fake
`gpuPeakMB(since)` that honours `since`. It must fail on today's code.

**B2. A retried request hides its own first-word miss (PREREG §2.2: "no first word = +infinity ... never dropped").**
`replay.mjs:36-39 real()` retries after 10 s, and the record's `ttft` (:51) is the retry's. `tally-core.mjs:7 fwOf` then uses it.
Example: a Bonsai ER request that hangs 30 s and succeeds on retry in 0.9 s enters S1 as 900 ms. S1 then sees B misses = 0 and can PASS,
when PREREG says +inf → miss → KEEP. The same applies to S3, S2 and S4's FW part. With a single such event, §3.4 (>= 2 errors) does
not catch it. This bias points toward SWITCH.
Fix: in `real()`, keep `firstAttempt: { status, ttft }` on the record. In `fwOf`, return `Infinity` when `r.firstAttempt?.status !== 'ok'`
(the ER read / flush side errors stay out of this; they are not the real request). Add a replay+tally test: hang, then a fast retry →
FW = +inf.

**B3. Any non-StopNight exception kills the rest of the night (no void-and-continue).** `runner.mjs:163-165` logs `night-error` and
rethrows. `finally` unloads, and `night.mjs:28` exits 2. `runOne` has no try/catch. These calls can throw mid-night:
- `env.ollamaVersion()` (`env-real.mjs:58`, plain `getJson`), called at the start (:87) and end (:108) of **every** block, B blocks
  included. It throws while Ollama restarts for an auto-update. PREREG §5/§7 expects that event and says void + re-queue.
- `smi()` (`env-real.mjs:28`): `.stdout.trim()` on a null stdout if a nvidia-smi spawn fails. It is called at every question start
  (temperature + memory).
- `presenceProbe` (`probes.mjs:19-24`): no timeout, and it throws on non-200. It runs in preflight and is "reported, never gating"
  (§1.8), yet it can stop the night before block 1.

Fix (about 10 lines): (a) wrap the body of `runOne` after `block-start` in try/catch. A non-StopNight error writes
`finish('void-error', {cause: e.name})`: not external, so its errors still count in §3.4, and the block is re-queued like void-request.
(b) Make `ollamaVersion` return `null` on failure. In runOne, treat null or a different version as `void-external` cause
`ollama-version` (wait up to 5 min for the server first). (c) Wrap `presenceProbe` in try/catch and log `presence-probe verdict=failed`.
(d) In `smi()`, return NaN on a missing stdout. A NaN memory reading then fails `memOk` and STOPs, which is the safe direction. Log the
memory value and the baseline at `unload-unverified`, so a morning reader can tell a VRAM-creep STOP from a real one.

## Should-fix

1. **Ollama force-kill targets a process that does not exist.** `env-real.mjs:67` runs `taskkill /F /IM ollama_llama_server.exe`.
   Ollama 0.40.18 ships no such exe. Its runner is either an `ollama.exe runner ...` child or the bundled `lib\ollama\llama-server.exe`.
   In the first case the Qwen force path is a no-op, so a stuck unload → STOP (safe, but it ends the night). In the second case
   `bonsaiRunning()` (`:64`, image name `llama-server.exe`) is also true while Qwen is loaded, and `stopBonsai`'s `/IM llama-server.exe`
   kills Ollama's runner too. Today that is harmless, because these are only called after `unloadQwen`.
   Fix: once Qwen is loaded (the user, before launch), run `tasklist | findstr /i "ollama llama"` and record the runner image. In code,
   match Bonsai by `S.proc.pid` (or by ExecutablePath under `natively-models`), not by image name. Force-kill the Ollama runner by
   command line: `Get-CimInstance Win32_Process -Filter "Name='ollama.exe'"` where CommandLine contains ` runner`, or kill the bundled
   llama-server path only.
2. **The launch cut double-counts the preflight.** `runner.mjs:141` computes `T` *after* the WoW wait, Broadcast stop, baseline and
   presence probe. `planLaunch` still adds block 0 (16.5 min, `plan.mjs:38`), so ~15 min of preflight is counted twice. Example: WoW
   exits around 03:00, so T ≈ 325 and E(0-12) = 328, and the 11+12 pair is dropped (R = 4 → 3) when the real need is ~311. Fix: compute
   `planLaunch` right after the WoW wait (before the preflight work, with 0 included, as PREREG's numbers do), or drop 0 from the set
   when computing after it.
3. **`waitQuiet` holds the model on the GPU for up to 90 min.** It runs after a void-external (`runner.mjs:114`, `:61-65`) and does not
   respect stop-at. If the user starts WoW in the morning, Qwen (13.5 GB) stays loaded while they play, and the night can overrun 08:30
   by up to 90 min. Fix: `unloadAll()` before waiting (compare memory against `S.baselineMB + 1000`, not `postWarm`), and cap the wait
   at `stopAt`.
4. **The camera baseline is taken once and never re-validated.** `runner.mjs:84`: if ffmpeg failed to open `Camera (NVIDIA Broadcast)`
   in block 7, the 30 s baseline is ~0 and is stored for block 8 and the re-runs, so S4 is UNDECIDED for the night. Fix: check
   `env.cameraAlive()` before the baseline, and retake it while `S.baselineFps == null || < 24` (at most once per LOAD block).
5. **OVL's real request sends `cache_prompt:false` for Bonsai** (`replay.mjs:64`, `:76`; the dry-run shows B/OVL fullRead 1). In OVL
   the real request is meant to ride on the in-flight read. With cache_prompt false, llama.cpp re-reads everything, while Qwen's real
   request reuses the cache. OVL is report-only, so this does not change the verdict, but the B-vs-Q OVL numbers are not comparable.
   PREREG says "as COLD's flush, then ER at t0, real at t0 + 1,000 ms, max 8 tokens". cache_prompt:false is specified only for the COLD
   target. Fix: in OVL, call `real(p, { maxTokens: 8 })` with no `cachePrompt: false`.
6. **The tests cannot detect a wrong bootstrap.** In every `computeQuality` test the CI has zero spread (all-equal or a deterministic
   −15), so `p30` = `p05` = `p95`. A mutation of `ci()` to `0.10`/`0.05`, of the repeat resampling (`rb`), or of the pairing (different
   question index for B and Q) passes all 127 tests. `parity.test.mjs` covers only the threshold logic, given a CI. Fix: add one test with
   a random per-question/per-repeat pattern and small nboot. Compare `q.ci.p30/p95` with an independent brute-force implementation
   written in the test (same mulberry32 seed, nearest rank), and assert `p05 < p30 < p95`.
7. **No test pins the app's Qwen body bytes.** `clients.test.mjs:18` uses `deepEqual`, which ignores key order. I checked by hand:
   `JSON.stringify` order equals `qwenLocal.ts:56-58` + `qwenShadow.ts:19` (model, stream, think, keep_alive, options{temperature, top_p,
   top_k, presence_penalty, num_ctx, num_batch, num_predict}, messages). Add an `assert.equal` on the raw body string, so a refactor
   cannot silently change it. The llama body adds `timings_per_token:false` beyond PREREG §1.1's list (harmless, as in 12-04 qsmall;
   mention it in the report).

## Notes (no change needed tonight)

- **Fidelity OK:**
  - Ollama request equals the app byte for byte: `think:false`, `keep_alive:-1`, OPTIONS incl. num_ctx/num_batch on every request.
  - llama: `reasoning_effort:"none"`, temperature 0.7, top_p 0.8, top_k 20, presence_penalty 1.5, `min_p 0`, `repeat_penalty 1.0`,
    max_tokens 1024, `cache_prompt:true`.
  - ER = the identical request with num_predict/max_tokens 1, never awaited before the real send at t0 + 6,000 ms, never cancelled,
    for both runtimes.
  - COLD = flush (1 token, A1 perturbed prefix asserted < 200 chars), then the target with 8 tokens (+ `cache_prompt:false` on llama).
  - LOAD = ER + fps, with a 30 s period.
  - Load request: same options (no reload). Thinking is checked per answer (thinking / reasoning_content chars + `<think>`).
- **Windows OK:**
  - `tasklist /fo csv /nh` regexes `^"Wow\.exe"` and `^"NVIDIA Broadcast\.exe"` match the real lines (`WowVoiceProxy.exe` does not).
  - spawn/taskkill use no shell, and args with spaces are quoted by Node.
  - "Masaüstü" appears only in fs paths and ffmpeg's `-progress` arg. The same ffmpeg pattern ran in warm-1204 from the same lab tree.
    llama-server and the GGUF are ASCII paths.
  - nvidia-smi `-l 1` lines parse (timestamp, MB, C).
  - llama-server: stdout/stderr go to `out/llama-N.log`. Health is polled for up to 300 s, with an early exit if the process dies.
    Offload is read from `offloaded N/N layers to GPU`. Kill = `proc.kill()` + `taskkill /F /IM`.
  - Request timeouts: AbortController, 30 s first token / 60 s total; `getJson` 10 s; unload 30 s; Qwen load 300 s.
- **Thermal and time:** a thermal STOP, a WoW wait to stop-at, a partial block at stop-at and the per-block time rule behave as PREREG
  says (runner tests cover them on the fake clock). `parseStopAt` picks the next 08:30: launching after 08:30 by mistake means a ~24 h
  night.
- **Grading:**
  - Flags are identical to `qsmall-1204/grade/run-graders.cjs:43-44`: `--model claude-opus-5-5`, `--setting-sources project,local`,
    `--strict-mcp-config`, tools Read/Write/Edit limited to the prompt, pairs and verdicts. Dispatch text is identical, with a fresh cwd
    per attempt.
  - Graders are sequential (spawnSync); usage errors wait 30 min × 3, then stop.json.
  - Blinding: 6-hex crypto tags; KEY in `blind/`, outside every allowed read; a key-set assert across pairs; seeded order. Calibration
    copies get fresh tags.
  - Missing answers: export skips empty answers, and the tally joins verdicts to the full roster ids → wrong, with a
    `missing:<hang|error|empty|other>` reason, refusing on a count mismatch. An item the grader skips also becomes `missing:other` =
    wrong (stricter; the same for both arms).
- **Gates spot-checked against the PREREG text:**
  - Q1: KEEP p95 < −3, else PASS p30 ≥ −3.
  - W1: KEEP binom P < .05 takes precedence over the +5 PASS.
  - W2: +2 KEEP / ≤ +1 PASS.
  - S1–S4: bands, misses, S2's ≥ 35 valid samples; COLD validity (hang = valid +inf); S4 UNDECIDED on C1 fail / no start / effect ≠ on /
    baseline < 24; decode ref = B's NAT median on the same 15 items.
  - M1: max over non-LOAD, non-voided blocks, plus fully on GPU.
  - L1: empty = budget fail; median over non-empty answers only.
  - Precedence: KEEP > all PASS > L1-only conditional > INCONCLUSIVE; UNDECIDED never KEEPs; R < 3 / G1 fail → UNDECIDED.
  - §3.4: externally voided blocks excused, request-voided blocks counted, load-fail events counted.
  - Every rule matches.
- **Assumptions to keep in the report:**
  - The +1,500 MB unload allowance while Broadcast is alive is not in PREREG (with idle-on the baseline already includes Broadcast, so
    the allowance is double).
  - §3.4 counts every failed attempt, including flush and ER-read failures. That is stricter than PREREG.
  - Qwen's "runtime restart" = unload only.
- **Residual risk:** env-real has never run on this machine. Watch the first 10 minutes of `run.log` (baseline MB, `launch-cut`,
  block 1 `loadMs`/`onGpu`, the first `block-end`). B1–B3 must be fixed and re-tested before that.
