# q4-1209 night: fix log, round 1 (REVIEW-code.md)

Each fix: a failing test first (test/fix1.test.mjs unless noted), then the change. PREREG numbers untouched.

| # | Finding | Test (failed first) | Change |
|---|---|---|---|
| 1 | CRITICAL GPU sampler dead after the first gate | fake sampler where a stop leaves it dead; gate g2 + g3 + a g2 run all need a peak; sampler.mjs state test (killed child keeps exitCode null) | new `sampler.mjs` (explicit running state, idempotent start); `fitgate.mjs` no longer stops it; `runs.mjs` calls `startSampler()` before every G load; `env-q4.mjs` uses it, only shutdown stops it |
| 2 | HIGH hog does not free | gc after free-one / free-all at the action tick; live-safe probe 4 x 16 MB: arrayBuffers up >= 64 MB, down >= 48 MB after free + gc; child args contain `--expose-gc`; refuses without gc | `hog.mjs`: `--expose-gc` child (`HOG_NODE_ARGS`), `realMemory()` (refuses without gc), gc after every free and in the exit path, status `heldMB` = `process.memoryUsage().arrayBuffers` |
| 3 | HIGH llama-server / Ollama left resident | stopBonsai after a G run (also when it throws), unloadOllama after a q38 run; cleanup idempotent | `runs.mjs` finally stops llama-server (G) / unloads Ollama (q38); `env-q4.mjs` async `shutdown()` (llama, Ollama, camera, sampler); new `cleanup.mjs`: process exit / SIGINT / SIGTERM / uncaughtException kill S.proc, the camera and our llama-server by pid with `taskkill /F /T` |
| 4 | HIGH INCONCLUSIVE-twice gate re-gated | gateFinal cases, no load on a persisted INCONCLUSIVE x2, S3 refuses once KEY.json exists, markers | `gateFinal` = PASS / FAIL / INCONCLUSIVE with 2 attempts; `runSchedule({ keyFile })` refuses; run-q4 passes blind/KEY.json |
| 5 | MED tally strict equality on scores | string scores "0"/"2" classify as numbers (tally.test.mjs) | `Number()` before `classOf` |
| 6 | MED F* can change between gate and S3 | persist / first-decision-wins / s1.json fallback / R0 + reason | `flags.mjs` `persistStar`, `loadStar`, `starFromS1` (out/fstar.json); run-q4: S1 persists on decision, a second S1 failure persists R0 with the reason; gates and S3 use the persisted flags; the s1 marker is "F* persisted" |
| 7 | MED thermal void at >= 90 C | none | left as is (frozen PREREG rule). Controller: watch the first q38 run's events and amend before it if q38 voids |
| 8 | MED S0 order | `unloadOllama` index < `startBroadcast` index | `s0.mjs`: Ollama restart/unload block now runs BEFORE the Broadcast / eye check. Broadcast start from the Claude sandbox is still unproven live (start Broadcast yourself before launching if in doubt) |
| 9 | LOW leftover processes | RAM PowerShell loop text ends on parent; camera reader stopped at the end of S3 | `ram.mjs` `procPs(parentPid)` loop `while (Get-Process -Id <pid>)`; `runSchedule` finally `cameraStop()` (also in shutdown); Broadcast never stopped |
| 10 | LOW absoluteCaps | first-word 8,334 fails and says so | message added |
| 11 | LOW per-run sys cost null | none | left as is (reported-not-deciding in PREREG S3); noted |
| 12 | LOW graders | usage limit after a partial write keeps the regrade; model rule; timeout kills the tree (detached grandchild must not write) | `spawnTree` (async spawn, timeout = `taskkill /F /T`); usage branch checked first and moves a partial verdict aside without using the regrade; `modelOk(models, tokens)`: the PIN MUST BE PRESENT, helper models are tolerated only if the pin produced the most output tokens (token counts unreadable = invalid) |
| 13 | LOW second model during the last question | guard fires once after the last question | `guard.mjs` final `ctx.guard()` check |

## Mutation check (touched rules re-run, whole suite each)
See the final message for the table. Honest notes:
- `sampler.mjs` alive = `exitCode === null` only: SURVIVES because `stop()` also drops the child (two redundant guards; the explicit state is the fix, both are kept).
- The first spawnTree test could not tell a plain kill from a tree kill here (this environment kills orphans of a plain-killed parent); the grandchild is now `detached` and the plain-kill mutant is killed.
- The first gc tests counted the exit-path gc and let "free without gc" survive; replaced by action-tick counting.

# Round 2 (re-review appended to REVIEW-code.md)

| Item | Test (failed first) | Change |
|---|---|---|
| A REQUIRED gc at the start of every tick | fake gc counter: the hold tick after a free-all must show a new gc; the first idle tick collects; live-safe `hog-gc-probe.mjs runhog`: 4 x 32 MB through `runHog`, free-all, two idle ticks -> heldMB 0 (both failed before the fix) | `hog.mjs` runHog: `gc()` at the start of every tick, plus after each free and in the exit path (the free-one / free-all tests now count start + post-free gc) |
| B exit kill list | `sampler.pid()`, `startRamSampler().pids()` (1 s live-safe), `ourPids()` | `cleanup.mjs ourPids`; exit list = our llama-server, camera, nvidia-smi sampler, RAM typeperf + PowerShell, bonsai pids; LIVE pids only (exitCode/signalCode null; RAM handle cleared on stop) so a reused pid is never killed; `taskkill /F /T` |
| C s3 refusal reason | `runsNote` | `run-q4.mjs runsNote(r)`: the s3 log note reads `refused: <path> exists: ...` |
| D q38 in progress at exit | exit handler sends the unload once; nothing when no q38 run | POSSIBLE inside 'exit': `spawnSync(node -e fetch ...)` POSTs `{model: qwen3.8, keep_alive: 0}` to `/api/generate` (6 s fetch cap, 8 s spawn cap, best effort). `S.qwenRun` is set at `loadModel('Q')` and cleared when `unloadOllama` sees /api/ps empty. Not exercised live; a hard kill of the process skips 'exit' handlers |

Suite: 221 tests, 221 pass. Mutants for the round-2 rules and the round-1 gc / cleanup / sampler rules re-run: all killed except the same redundant sampler `exitCode`-only mutant.
