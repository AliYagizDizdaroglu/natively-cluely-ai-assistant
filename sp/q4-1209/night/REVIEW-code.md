# q4-1209 night chain: independent code review (Opus, no dialogue, 2026-12-09)

Reviewed against PREREG rev1.1 + BRIEF.md + REPORT-build.md. Tests: `node --test test/*.test.mjs` -> 186/186 pass (1.49 s).
Read-only probes run (scratchpad, no model, no hog, no llama-server, no Ollama call):
- P1 Node on Windows: a child killed with `.kill()` ends with `exitCode null, signalCode 'SIGTERM'`.
- P2 A node process that drops 2 x 64 MB random-filled Buffers still holds 128 MB (arrayBuffers + RSS) 8 s later with no forced GC.
- P3 typeperf on this machine prints `"54.818477"` (dot decimal): the hog's commit regex and ram.mjs parse it.
- P4 PowerShell CIM CommandLine returns the `Masaüstü` path intact through spawnSync utf8 (stale-hog match works with backslash paths).
- P5 All four shards exist at the PREREG byte sizes (names carry the `Qwen4-35B-A3B-` prefix, config.mjs matches); llama-server b13016, Broadcast, ollama.exe, ffmpeg, claude-grader.cjs paths exist.

## Verdict: NO-GO as built; GO after fixes 1-6 (each is small). Finding 1 alone makes the night end INCONCLUSIVE; finding 2 is a safety defect on the user's machine.

## Findings

1. CRITICAL - GPU sampler dies after the first gate and is never restarted. fitgate.mjs:49 (`finally ... env.stopSampler()`), env-q4.mjs:50-55 (startSampler is a no-op while `S.smi.exitCode === null`; stopSampler only `.kill()`s), runs.mjs:56-69 (S3 never calls startSampler).
   Scenario: main starts nvidia-smi once; gate g2 runs, its finally kills it. P1: exitCode stays null after kill, so g3's startSampler does nothing -> no samples -> `peakMiB` null -> g3 INCONCLUSIVE twice -> excluded. In S3 every g2 run gets `gpuPeakMiB null` -> void "no VRAM reading (sampler)" twice -> INCONCLUSIVE -> outcome INCONCLUSIVE. The fake env (test/fake-env.mjs:18) always returns a peak, so no test sees it.
   Fix: never stop the sampler inside a unit (it is a night-long stream, shutdown stops it); make stopSampler set `S.smi = null` and startSampler check `S.smi && S.smi.exitCode === null && S.smi.signalCode === null`; call env.startSampler() before every G load in runs.mjs. Add a fake where stopSampler makes later gpuPeakMB return null and assert the gate/run still gets a peak.

2. HIGH (safety) - the hog's free-one / free-ALL do not free memory. hog.mjs:83 (`free: () => {}`, "dropping the last reference frees it"). P2: dropped Buffers stay resident with no GC; the hog process allocates little JS heap, so V8 has no reason to collect. Scenario: Available falls below 1,024 MB (Chrome/Natively need memory), hog pops all blocks, its status says 0 MB, but up to 12,288 MB stays committed until a GC happens or the 20-min lifetime / kill. The "free all < 1,024 MB" protection the user relied on is not real.
   Fix: spawn hog-child with `--expose-gc` (hog.mjs:63) and call `global.gc()` after any free (and assert `typeof gc === 'function'` at start, refuse to run otherwise). Re-run P2 with the fix (small blocks) as the live check. Status should report `process.memoryUsage().arrayBuffers`, not blocks x 256.

3. HIGH - llama-server is not stopped after S3 G runs, nor at shutdown or on a crash. runs.mjs:74 (finally stops only the RAM sampler), env-q4.mjs:102 (shutdown: timers, nvidia-smi, keep-awake; no llama-server, no Ollama unload), no exit handler for S.proc. run-q4.mjs:75's comment "stopped by every unit's own finally" is false for S3.
   Scenario: a crash or error during/after a G run, or a resume where the last executed run is G (q38 slot already complete), leaves llama-server resident (~13-14 GB VRAM; R0 working set 14-15.5 GB RAM) through hours of grading and into the morning with the user's apps open. In the normal order the last run is q38-fu4 loaded with keep_alive -1, so qwen3.8 (~13.5 GB VRAM) stays resident after the night.
   Fix: `await env.stopBonsai()` in attemptRun's finally for G runs; shutdown stops llama-server (by S.proc pid + path) and unloads Ollama; `process.on('exit', () => S.proc && spawnSync('taskkill',['/F','/T','/PID',S.proc.pid]))`.

4. HIGH - an INCONCLUSIVE-twice gate is not final, so every resume reruns GPU work. fitgate.mjs:13 (`gateFinal` = PASS|FAIL), run-q4.mjs:28,33 (markers s2-*, s3 use it). PREREG S2: "FAIL or INCONCLUSIVE twice = arm excluded".
   Scenario: g3 INCONCLUSIVE (e.g. via finding 1); grading stops on usage limit or auth loss; the heartbeat or the morning resume reruns gate g3 (two fresh loads while the user may be using the machine). If it now PASSes, S3 runs six new g3 runs, s4-export is marker-skipped (KEY.json exists), and the tally REFUSES forever (g3 answers 0 vs records 376).
   Fix: final = PASS | FAIL | (INCONCLUSIVE with attempts.length >= GATE_ATTEMPTS) for markers and runGate's skip; s4-export (or the tally) should refuse loudly if a complete run is absent from KEY.

5. MEDIUM - tally classifies raw verdict values with strict equality. tally-q4.mjs:43 calls `classOf(verdicts[tag][id])`; validate (line 24) accepts `"0"`/`"2"` via Number(), but classOf (gates.mjs:11) uses `=== 0`/`=== 2`, so a string-typed wrong becomes 'k' (weak) silently. PREREG S4 says the tally calls buildFile, which coerces with Number first.
   Fix: `classOf({ correctness: Number(v.correctness), on_topic: Number(v.on_topic) })` (or buildFile per file with its sent ids); add a test with string scores.

6. MEDIUM - F* can differ between gate and S3 after a resume. If the s1 step errors twice in one process (no s1.json), gates run with R0 (flags.mjs:16); a later resume reruns s1 (marker false), may pick R1/R2, and S3 G runs then use flags the gate never tested.
   Fix: write the flags into gate-<arm>.json and make S3 use the gate's flags (or make the s1 marker true once any gate file exists and record "S1 not run").

7. MEDIUM (risk, frozen rule, untested live) - thermal void at >= 90 C read right after an answer (ctx.mjs:8-12, the while exits immediately at >= 90). bc-1202 measured 89-91 C for Qwen + Broadcast eye contact; night-q2/night gpu.jsonl max 77.9 C (no q38). q38 runs could void twice -> q38 INCONCLUSIVE -> night INCONCLUSIVE. Not a code change (PREREG rule); controller should watch the first q38 run's events and amend before it, not after, if needed.

8. MEDIUM (risk, untested) - Broadcast start from inside the Claude MSIX sandbox (REPORT: launch via Start-Process from the session) was never exercised; memory note: apps started from a Claude session see shadow AppData. Also s0.mjs:17 checks/starts Broadcast BEFORE unloading Ollama (line 19), so Broadcast may start with the app's qwen3.8 resident (the unproven reverse order of bc-1202). Fix: unload Ollama before the S0 eye check; prefer Broadcast started by the user before launch, or launch through a scheduled task.

9. LOW - processes left behind on a crash: ram.mjs:121-125 PowerShell `while ($true)` loop has no parent check (plus its typeperf); the camera ffmpeg is never stopped (env-q4.mjs shutdown), so Broadcast effects keep running on the GPU after the night. Fix: parent-pid check in PROC_PS (as keepawake.mjs does); stop the camera reader in shutdown.

10. LOW - ram.mjs:146 `absoluteCaps` never reports a max-first-word failure (`? [] : []`). Masked today because noRegression's limit is already min(..., 8,333). Fix the else branch.

11. LOW - S3 per-run sys cost is always null: runs.mjs:49-53 start the RAM sampler right before the spawn, ramRunSummary needs >= 3 pre rows. Reported-not-deciding (PREREG S3). Fix: wait ~10 s after startRam or keep one sampler running.

12. LOW - grading: spawnSync timeout (run-graders.mjs:85) kills only the node wrapper, a surviving claude child can write verdicts during the regrade; a usage limit hit after a partial verdict write burns the one regrade (line 90 branch runs before the usage branch). modelOk (line 46) requires EVERY modelUsage key = pin: any auxiliary model entry fails all files (safe direction, INCOMPLETE); verified on one 8 Dec result only.

13. LOW - second-model check runs only before each question (guard.mjs:15); a model loaded during a unit's last question is not caught. Add one check at unit end.

## Checked and correct
- S5 (tally-q4.mjs): W <= W38+2, grey 3-4 eligible-only (KEEP), A >= A38-13, eligibility (holes, hang/error, VRAM peak / fit not held, p90 <= 8,333 with guard fire = Inf), rule 3 order and bands 5/13/100 ms then gate peak (g2 on exact tie), REPLACE/KEEP/INCONCLUSIVE incl. S0 STOP, gate-INCONCLUSIVE and q38-incomplete; refuses on missing file / missing or extra verdict / answers != records / != 376.
- S1 selection + S1-P (ram.mjs, s1.mjs): order R0 R1 R2 R0b, unstable rules, 2,048 vs min(R0,R0b) for sys AND proc, both references, F* chain rule, paired median, max fw, cache-hit slack 2, tok/s 0.95, load rule, R0-P only when F* = R0, validity 80% <= 3,584, rerun once then UNTESTED -> R0, no-regression vs R0-P without RAM.
- Hog bounds/ticks (hogTick), commit >= 85% and missing counter = no growth, cap 12,288, kill paths: inner + outer finally, process 'exit' handler, parent-pid check each 1 s tick, 20-min lifetime, stale pid file + command-line match in S0 (apart from finding 2).
- Eye contact: checked after stopBonsai/unloadOllama and before every load in S1, each gate attempt and each S3 attempt (q38 included); restore once; never stopped; 'off' at end voids.
- llama flags: R0 exact, R1 `-lm none`, R2 + `--cache-ram 2048`, g3 `-ub 512`; Ollama load options = clients.mjs OPTIONS (no reload on the first request).
- Blindness: answers/pairs carry only the 6-hex tag; KEY in blind/; grader allowed-tools limited to the prompt, its pairs and its verdict file.

## Untested live (first exercised tonight)
Every env-q4 function (load, health, port parse, Ollama restart, Broadcast start, camera reader), sampler restart, the hog under real pressure, keep-awake, typeperf startup inside the 60 s pre window (90% of 30 samples = 27 needed), the MAIN judge export on mixed-roster answer files, the grader usage-limit and exit-3 paths, the tally on real verdict files, resume after a crash mid-S3.

## Re-review fix 1 (Opus, scoped, no dialogue, 2026-12-09)

Read FIXLOG-1.md and the changed code on the REAL env path (env-q4, run-q4, runs, fitgate, sampler, cleanup, hog, s0, s1, ram, tally, guard, flags, grade/run-graders). `node --test test/*.test.mjs` -> 214/214 pass (5.1 s). Probes (scratchpad, small blocks only; no model, llama-server, Ollama call or grader): `node test/hog-gc-probe.mjs` without the flag refuses (exit 1, names --expose-gc); with it `{"before":64,"after":0}`; the real `runHog` loop driven with 4 x 32 MB blocks, and a bare free + gc, see 2.

### Verdict: GO-with-fixes (A required; B, C recommended). None needs a model load to verify.

Per finding (fixed in the real path?):
- 1 FIXED. env-q4 uses makeGpuSampler (alive = child && exitCode null && signalCode null; stop drops the child); run-q4 starts it once, fitgate and runs call the idempotent start before every G load, only shutdown stops it. A sampler that dies on its own restarts at the next start().
- 2 PARTLY. Child spawned `node --expose-gc hog-child.mjs ...`, realMemory refuses without gc, gc after every free. BUT one synchronous gc() does not release the last freed Buffer: measured 4 x 32 MB -> free-all + gc -> 96 MB still counted (RSS unchanged); 1 s later 32 MB (one block) still held; a SECOND gc -> 0. In runHog the next gc only comes with the next free, so after free-all (blocks = 0, every later tick 'hold') up to one 256 MB block stays committed until exit. Status heldMB read right after the gc overstates (safe direction). The fix1 probe passes only because it calls gc twice 100 ms apart, which runHog never does.
- 3 FIXED. runs.mjs finally stops llama-server after every G attempt (also on throw and onGpu false) and unloads Ollama after every q38 attempt; run-q4 finally awaits env.shutdown (llama, Ollama unload, camera, sampler, timers, keep-awake). exit/SIGINT/SIGTERM/SIGBREAK/uncaughtException kill only S.proc, S.cam and llama-server.exe under /natively-models/ (taskkill /F /T by pid): never Broadcast, never `ollama serve`, never an Ollama model by name. Note: that path rule would also kill a llama-server the user started from natively-models (same rule stopBonsai already applies before each unit).
- 4 FIXED. gateFinal includes INCONCLUSIVE with >= 2 attempts (runGate writes only after both attempts, so a 1-attempt INCONCLUSIVE never persists); markers and runGate's skip use it; runSchedule refuses once blind/KEY.json exists. The refusal does NOT block a resume of S4/S5: the s3 step still returns ok, s4-export is marker-skipped, grading resumes per verdict file, the tally always runs.
- 5 FIXED (Number() before classOf; string-score test).
- 6 FIXED. out/fstar.json, first decision wins; s1 marker = F* persisted; a second S1 failure persists R0 with the reason; gates and S3 read the persisted flags; an s1.json without fstar.json (crash between the two writes) is adopted.
- 8 FIXED (Ollama unload before the eye check). Broadcast start from the sandbox still unproven live.
- 9 FIXED as asked (PowerShell loop ends with its parent; camera stopped at S3 end and in shutdown). Two orphans it does not cover: B.
- 10 FIXED. 13 FIXED (one guard check after the last question).
- 12 FIXED (tree-kill timeout; usage branch first, partial verdict moved aside, regrade kept). modelOk is now LOOSER (helper models tolerated if the pin out-produced them): a rule change, not only a fix; record it as an amendment note.

Required:
A. hog.mjs runHog: call gc() at the START of every tick (before readAvail) as well as after a free, so a freed block returns within one 1 s tick. Test: a fake gc counter fires on the tick after a free-all even when that tick's action is 'hold'; live check = 4 x 32 MB through runHog, free-all, two hold ticks -> heldMB 0.

Recommended (LOW):
B. cleanup pid list: add the GPU sampler's nvidia-smi pid (expose pid() on makeGpuSampler) and the RAM sampler's typeperf pid; a crash today leaves `nvidia-smi -l 1` and `typeperf -si 2` running indefinitely.
C. run-q4 `runs` note: include r.refused when runSchedule refuses, so the log does not read "arms none" for a refusal.

Residual (accepted unless the controller says otherwise): Ctrl+C or a crash during a q38 run leaves qwen3.8 resident in Ollama (keep_alive -1; the sync exit path cannot unload); a signal exit skips DONE.json; findings 7 and 11 unchanged by design.
