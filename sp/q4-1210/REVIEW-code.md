# q4-1210 REVIEW-code: feat/local-llama-answer-guard, 54025643..54039591 (fresh Opus review, read-only)

**Verdict: GO-with-fixes.** No blocker. 1 high, 4 medium, 6 low. Neither flag changes behaviour when off (checked below). The guard's
retry, strip and final paths and the llama lifecycle follow DESIGN rev2. What is missing sits in three race or ordering windows and in
one watchdog path that has never run.

Evidence run (temp cwd, MAIN's node_modules, `--root WT`): the 11 touched or new test files gave **183/183 passed**, including
`hedgeBaseline.test.ts` (T1 f5179279) and `hedgeBaseline.guardOn.test.ts`. `git diff --stat 54025643 -- hedgeBaseline.test.ts
hedgeBaseline.f5179279.json` is **empty**. Not re-run: the full suite, both tsc gates and the build (BUILD-LOG reports 205 files and
2,728 tests passing, root tsc 0, electron tsc at its 6-error baseline). `git status` in WT shows ` M electron/services/faultDrill.ts`
with an empty `git diff`, most likely a line-ending or stat difference. Check it before the next commit (L6).

## Must-check answers
1. **Both flags off: the same behaviour as the base.**
   - The guard-off chain is the same expression in the same order: `outer(stripCueBlock(stripModelSentinel(raw), onCuesOnce))`.
   - `qwenGate` reads `localLlamaEnabled()` only after the other gates return null. Off gives false, so the gate result is unchanged.
   - `startQwen` keeps `qwenFallbackModel()` and Ollama. The meeting, end and quit branches are gated on `localLlamaEnabled(env)`.
   - `llamaStartupCleanup` returns before running anything when the flag is off and no pid file exists. `process.on('exit')` is a
     no-op without a session.
   - Remaining differences, all by design: two new startup lines (`answer guard: off`, `local llama: off`) and one `existsSync` of the
     pid file. Line 3808 behaves differently only where the old code threw a TypeError.
   - **Guard on (the default):** a clean Gemini answer is decided on chunk 1 unless that first chunk is a strict prefix of a trigger.
     Examples: `The`, `I`, `In`, `Use`, `Us`, `J`, `{`, `[`. That case waits for one more chunk, one inter-chunk gap (tens of ms on
     Gemini, about one token on the local leg). A real trigger head (`The user table...`, `JSON...`, `[`) is held until the first
     `. ? ! : \n` or 160 characters. DESIGN measured this on 9,628 answers: 0.04% held, at most 94 characters.
   - Test (5) pins "same number of source chunks before the first visible one" only for chunk-1 decisions. The real delay has not
     been measured live; that is smoke item 4 (`held=` p50).
2. **Guard on the Gemini path.** The hold rule, retry, strip and final follow DESIGN. Cues: a tripped stream's buffer is discarded and
   the retry's cues are reported once (tests 7a and 7b). `__MORE__` is never reached on a tripped stream because nothing is yielded
   past the guard. One guard line per decided stream, logged after the cues line, with no answer text.
   - **Gap: M1.** A redirect that follows a NON-guard failure still gets retry mode, so a meta answer there ends in the no-answer
     text instead of being stripped.
   - After `ANSWER_RESTART`, strip mode and the appended final are covered by test 3c.
3. **llama lifecycle.**
   - The args match q4-1209 `config.mjs R0_FLAGS` + `flags.mjs buildArgs` exactly, with only the port moved to 8092.
     `LLAMA_LOAD_MODE_NONE=false`.
   - The sampling and `chat_template_kwargs` match q4-1206 `clients.mjs` arm B.
   - Problems found: the startup-cleanup race (**H1**), the stop/start race (**M2**), the watchdog kill path that has never run
     (**M3**), and warm-up failure going to `ready` (**M4**).
   - netstat failing leads to a spawn. That is safe enough: a busy port makes the child exit and the state goes to `down`. See L2
     for a health-probe race.
   - The CimInstance lookup has a 10 s timeout; a failed lookup is treated as foreign (tested).
   - B3 null-safety holds (tested; the old `!` mutation would throw).
   - before-quit and exit kill synchronously.
   - VRAM and RAM: nothing is checked at runtime (M5, a process item).
4. **Do the tests catch broken code?** See the mutation spot-checks at the end. Most would fail under a mutation. Two would not: the
   watchdog tests are text checks, and the startup gate is shadowed by the inner no-op.

## Findings

### H1 (high): at app start, the cleanup can kill the server the autostart meeting just spawned
- **Where:** `electron/main.ts:3859` (`void llamaStartupCleanup()`) runs concurrently with the meeting's `startLlama`, which
  `NATIVELY_AUTOSTART_MEETING` fires at about +1.5 s (`main.ts:3945`). Both call `cleanStale` in `electron/llm/llamaServer.ts:234`.
- **Failure scenario:** a crashed run left a pid file (smoke 8's next launch, and any real crash), so the startup cleanup first runs a
  cold `powershell Get-CimInstance` (1-3 s) and a taskkill. Only then does it run `netstat`. Meanwhile the meeting's `runStart` has
  spawned the new server, which binds 8092 within about a second.
  - The startup netstat then finds the NEW pid. Its command line is "ours", so it logs `stale killed pid=<new>` and kills it. The child
    exit sets state `down`, and the meeting has no backup.
  - Second effect: the startup cleanup's `unlinkSync(pidFile)` (`llamaServer.ts:247`) runs after its awaits and can delete the pid
    file `runStart` just wrote, which weakens the next crash recovery.
- **Fix:** keep the startup cleanup's promise at module level. `runStart` awaits it before its own `cleanStale`, and a startup cleanup
  still running when a start begins never kills `session?.pid`. Simplest: `startLlama` chains on `startupCleanupDone`.
- **Test:** startup cleanup with a pid file and a runner whose CimInstance resolves after the meeting's spawn. Assert that `taskkill`
  never receives the new pid and that the new pid file survives.

### M1 (medium): a meta answer on a redirect after a real failure ends in "no answer" instead of a strip
- **Where:** `electron/llm/WhatToAnswerLLM.ts:491` (`mode: trips === 0 && !shown ? 'retry' : 'strip'`) and `:94-101`.
- **Failure scenario:**
  1. The primary throws before its first token for a non-guard reason: the hedge's legs all failed, a 503, or the local leg was
     declined `llama-warming`.
  2. `withVerbalFallback` redirects; its sentinel does not set `shown` (`streamTaps.ts:26`).
  3. The redirect stream (Gemini, or the hedge won by `qwen-local`) opens with meta while `trips` is still 0, so the guard throws a
     **retry** trip from inside `catch { yield* makeFallback() }`. No second redirect exists, so the trip escapes.
  4. `generateStream` yields `[No answer — answer guard: meta_subject — ask again]`.
  - Strip mode would have kept the later paragraphs. This hits the local backup's own scenario (Gemini down).
- **Fix:** mark the redirect as spent when `pickFallback` runs (`gst.trips++` or `gst.redirected = true`) and make `mode()` return
  `'strip'` once it is set.
- **Test:** primary `throw new Error('503')` before its first token; redirect = `'The user is asking x.\n\nHash by id.'`. Expect
  `Hash by id.` and an `action=strip` line, not the guard no-answer text.

### M2 (medium): stopLlama leaves the state at `ready` while it awaits, so a quick new meeting gets no server
- **Where:** `electron/llm/llamaServer.ts:391-401` (`setState('off')` only after two awaited taskkills, up to 10 s each) and
  `:279` (`if (state === 'ready') return Promise.resolve()`).
- **Failure scenario:**
  - Meeting ends, then a new meeting starts within the taskkill window: `startLlama` sees `ready` and returns, then stop sets `off`.
    The whole meeting has no backup; the only trace is `skipped reason=llama-off` per answer.
  - A variant: stop during load, then a start after `starting` cleared. The new session reaches `loading`, the old stop's late
    `setState('off')` and `unlinkSync(pidFile)` overwrite the new state, and the new pid file is lost.
- **Fix:** set the state to `off` synchronously at the start of `stopLlama` and keep a module `stopping` promise that `startLlama`
  awaits. The pid-file unlink should only delete a file whose pid equals `s.pid`.
- **Test:** start to ready, then `const p = stopLlama(d); await startLlama(env, d); await p`. Expect 2 spawns, final state `ready`,
  and the pid file holding the second pid.

### M3 (medium): the watchdog's kill path has never run, and no unit test would catch a broken one
- **Where:** `electron/llm/llamaServer.ts:190-204`; tests `llamaServer.test.ts:478-485` only check that strings exist in the source
  and that it parses.
- **Failure scenario:** swap `argv[1]` and `argv[2]`, or break `alive(ep)`, and every unit test still passes. The orphan from a hard
  kill (H4's whole purpose) would survive.
  - BUILD-LOG's real-boundary exercise cannot tell the two apart: a fake "server" that is not llama-server.exe is left alive by both
    the correct and the swapped code.
  - `ELECTRON_RUN_AS_NODE` through electron.exe was never run. That one is fine today: no Electron fuses in the repo.
- **Fix:** make the image name a third argv (default `llama-server.exe`). Then an executable test runs `WATCHDOG_SRC` under
  `process.execPath` with a node "electron" that exits and a node "server" whose image name is passed as `node.exe`. Assert the
  server dies within 3 s, and that a non-matching image survives.
- Smoke item 8 stays the only live proof with the real exe.

### M4 (medium/low): a failed warm-up still goes to `ready`
- **Where:** `electron/llm/llamaServer.ts:338-339, 382-384` (BUILD-LOG decision a).
- **Failure scenario:** a warm-up that hit the **240 s timeout** means the server is wedged or spilled to shared memory (VRAM short).
  `ready` lets every Gemini-failure answer wait the leg's full 8,333 ms before it fails. That is safe (the deadline and the 30 s cap
  hold) but wasted, and nothing in the log says "this backup is unusable".
  - An HTTP 4xx/5xx warm-up is fast. Keeping `ready` after one is defensible.
- **Fix:** a timeout goes to `down`, kills the server and logs `warm failed ... -> down`. An HTTP error keeps `ready`.
- **Test:** the existing "hung warm-up" test, flipped to expect `down` and a taskkill.

### M5 (medium, process): no runtime VRAM or RAM gate, and the shipped load mode is the one q4-1209 says must not ship
- **Where:** `LLAMA_LOAD_MODE_NONE=false` (`electron/llm/llamaServer.ts:45`); there is no VRAM check before the spawn.
- **Failure scenario:**
  - With the flag on today, the app runs the default load mode, the one where Available RAM fell to 208-472 MB (BRIEF).
  - With WoW or a video call holding VRAM, `-ngl 99` either fails (the child exits, state `down`: fine) or spills into shared memory.
    With a spill, `/health` is 200 while every leg misses 8.3 s, and Broadcast or the game can stall.
- **Fix:** none needed in code for a flag-off branch. Record in the morning report that the flag must not be enabled before Task 10
  (step 1 PASS). A runtime VRAM gate (nvidia-smi free >= 13,410 MiB) is a follow-up.

### L1 (low): a held Gemini head delays the first word
This repeats the must-check 1 numbers, for the record: one inter-chunk gap for a strict trigger prefix, up to one sentence for a real
trigger head (0.04%). Smoke item 4 must quote held p50 and the maximum.

### L2 (low): the health poll has no per-request timeout, and it does not prove the 200 came from our child
- **Where:** `electron/llm/llamaServer.ts:330`.
- With no per-request timeout, a hung `/health` postpones the 240 s cap check until undici gives up (about 300 s). The lab used
  `AbortSignal.timeout(2000)`.
- After a netstat failure, the first poll at t≈0 can reach a foreign server already on 8092 and start the warm-up against it. The
  child's bind failure then sets `down`, so the end state is correct.
- **Fix:** `AbortSignal.timeout(2000)` combined with the session signal (two listeners, not `AbortSignal.any`).

### L3 (low): `listenerOn` parses `netstat` text for the word `LISTENING`
- **Where:** `electron/llm/llamaServer.ts:223`.
- That word is localised on some Windows display languages. This machine prints `LISTENING` (checked).
- The q4-1209 lab used `Get-NetTCPConnection -State Listen`, which does not depend on the display language. Consider it if the app
  ever runs on another machine.

### L4 (low): the guard misses some real head shapes
- `The user, in this follow-up, asks` is a known miss (BUILD-LOG Task 1; the comma right after `user`).
- An offers block (`__MORE__`) that comes **before** the answer, the shape d83fdfe1 just fixed, is not caught either. After `LEAD`
  strips the underscores the head reads `MORE__...` and passes, so meta that follows the block goes through.
- Both need a recalibration run before any change. Record them as known misses.

### L5 (low): the drill and the logs can mislead
- **Where:** `electron/main.ts:2134`; `WhatToAnswerLLM.ts:509`.
- With `NATIVELY_ANSWER_GUARD=0`, `NATIVELY_DRILL_GUARD` still logs `armed` but never injects.
- Each `ANSWER_RESTART` segment calls `guardDrillConsume` again, so `meta2` also hits a restarted segment.
- An empty stream logs `guard: pass held=0c` (BUILD-LOG).
- Suggested: refuse to arm the drill with the guard off (`refused reason=guard-off`).

### L6 (low): housekeeping
- `faultDrill.ts` shows as modified with an empty diff (see above).
- `qwenQuitRelease`'s llama branch skips `qwenBreakerWindowAtEnd()`, so a quit during a meeting does not log the breaker window
  (logging only).
- A second Natively instance with a different userData (a shadow AppData) has its own instance lock. With the flag on, its startup
  cleanup would kill the first instance's server: same pid file, "ours" on 8092. That only happens in dev.

## States of each new unit, and whether a test covers them
| Unit | State or branch | Test |
|---|---|---|
| answerGuardEnabled / describe | unset, '', '1', '0', junk throws, per-call flip | yes (answerGuard.test) |
| classifyHead | 12 trips, accepted false trip, 11 clean, lead strip, 160 window | yes |
| guardAnswerHead | clean on chunk 1, prefix hold, char-by-char, trigger to sentence end, to 160, end while holding, empty stream, retry, strip of 1-3 paragraphs, 4 = final, error = final, early close | yes. CRLF blank line: regex only, no test |
| WhatToAnswerLLM guard | retry then pass; second trip strips; error retry, then final text; local trip deletes qwenTried; restart strips and appends final; cues 7a-c; cap 8a/8b; off; junk | yes |
| | **non-guard primary failure, then meta on the redirect** | **no (M1)** |
| faultDrill guard | parse, refuse order, ordinals, meta, meta2, error | yes. Drill with the guard off: no (L5) |
| llamaChatStream | body, SSE, errors, both deadlines, abort paths | yes, fakes only. Real server SSE: no |
| llamaServer config | flag, overrides, ports, args with and without -lm, startup lines | yes |
| llamaServer lifecycle | loading to ready, warm ok or failed, load cap, exit, spawn error, foreign, failed lookup, stale ours, pid file, stop at each phase, killSync | yes |
| | **startup cleanup concurrent with a start** | **no (H1)** |
| | **stop concurrent with a start** | **no (M2)** |
| | **watchdog kill** | **no, text checks only (M3)** |
| | real netstat, CimInstance or taskkill output | no (smoke) |
| LLMHelper gate / B3 | llama states decline, the breaker back falls back, late-decline line | yes |
| qwenFallback | start, end and quit with llama on and off; fallback off wins | yes |
| main.ts | lines, cleanup, exit hook, drill arming | source-text pins only |

## Would the tests fail under a mutation? (3+ spot-checks)
1. **`answerGuard.test` (b), `["The", " cache"]` yields on chunk 2.** Mutate `triggerState` so it never returns `prefix`. `The` would
   be released on chunk 1 and the test fails. **Meaningful.**
2. **`WhatToAnswerLLM.guard.test` (4).** Delete the `qwenTried.delete` line. `triedAtCall` is recorded when the redirect calls the
   helper, so it would read true and the test fails. **Meaningful.**
3. **`qwenFallback.hedge.llama` B3 "flips to down".** Restore the old `startQwen('breaker-back')!`. `back` becomes null, a TypeError
   follows, and the test fails. **Meaningful.**
4. **`llamaServer` watchdog tests.** Swap argv indices or break `alive()` inside `WATCHDOG_SRC`. All tests still pass.
   **Not meaningful (M3).**
5. **"flag OFF and no pid file: no child process".** Remove the startup gate. The test still passes because the inner `cleanStale`
   is already a no-op without a pid file; BUILD-LOG says so too. The property holds, but this test does not pin the gate.

## Not shown
- No live run: the real llama-server, its SSE field names, netstat, CimInstance and taskkill output, the watchdog through electron.exe,
  and the first-word delay on real Gemini are all unproven until the DESIGN smoke.
- I did not re-run the full suite, tsc or the build.
- M1 was not reproduced: no probe test, because the branch must not be edited. It rests on reading `withVerbalFallback` and
  `streamTaps.ts:26`.
- H1 and M2 are timing races I reasoned out from the code. Their real probability depends on how fast PowerShell and taskkill run on
  this machine.
- Scope (DESIGN M8): typed, coding and screenshot answers are not guarded. BRIEF 3 says "EVERY model", so this stays the first
  morning-report item.

## Re-review (fix round 1)
Scope: 54039591..HEAD (912de6fb, 9a05cb71, f457abe9), fresh Opus, read-only git. **Verdict: fixes needed (one, small).** Every
finding below is fixed, and each new test fails on the pre-fix code. One new medium regression comes from the H1/M2 fix itself (N1).

Evidence:
- HEAD, 8 touched/related files (llamaServer, WhatToAnswerLLM.guard, qwenFallbackMeeting.llama, qwenFallback.hedge.llama, hedgeBaseline,
  hedgeBaseline.guardOn, answerGuard, llamaLocal): **172/172 passed**.
- Pre-fix run: the HEAD test files run against the 54039591 sources for llamaServer.ts, WhatToAnswerLLM.ts and qwenFallback.ts, in a
  scratch copy (git archive + git show; WT untouched): **12 of 88 failed**, the 12 new or flipped tests.
  - The two REAL watchdog tests failed there by 30 s timeouts, an artefact: the L2 test timed out on old code and leaked fake timers.
  - So I calibrated M3 separately: on HEAD, swapping `argv[1]`/`argv[2]` in WATCHDOG_SRC fails the positive REAL test (1 failed, 1 passed).

| Finding | Status | Test fails on old code? | Notes |
|---|---|---|---|
| H1 startup cleanup kills the new server | **verified** | yes (both H1 tests) | `startupCleanup` is set synchronously before the first await, so a start that follows always sees it. `own = session?.pid` guards the pid-file and listener kills and the unlink. |
| M1 meta on a redirect after a real failure | **verified** | yes (2b) | `pickFallback` runs only in withVerbalFallback's pre-token catch, so `redirected` is set only on a real redirect. The normal guard retry path is unchanged: `trips` was already 1 there. Gemini strip vs refuse is correct: retry on the first stream, strip on the redirect, final when nothing is left. |
| M2 stop leaves `ready` | **verified** | yes | The state goes to `off` synchronously. The start awaits `stopping`. `unlinkPidFileOf` deletes only the owner's file. **But see N1.** |
| M3 watchdog never run | **verified** | yes (decision + positive REAL; argv-swap mutation fails it) | Not run: electron.exe as node, the real llama-server.exe image. Smoke 8 is still the only proof. |
| M4 failed warm-up goes to `ready` | **verified** | yes (both) | `s.exited = true` is set before `killPid`, so the child's exit handler stays silent (one line). A stop during warm-up is guarded by `!s.stopping`. A server that crashes mid-warm-up logs both `exited code=` and `warm failed ... -> down` and sends one taskkill to a dead pid: cosmetic. Any HTTP error now goes to down (the coordinator's choice; the review would have kept `ready`). |
| M5 load mode | **verified (comment)** | n/a | Typo in the new comment: `alse is the load mode` (lost the `` `f``). |
| L2 health request timeout | **verified** | yes | Two listeners, both removed in `finally`. |
| L6 quit breaker window | **verified** | yes | |
| L1, L3, L4, L5, L6 (second instance, faultDrill stat) | not fixed, as declared | — | `faultDrill.ts` still shows ` M` in `git status`. |

### N1 (new, medium): a meeting end during the start's new wait is ignored, and a server loads with no meeting
- **Where:** `startLlama` now does `await startupCleanup; await stopping;` before `runStart` creates `session`, and
  `stopLlama` returns at once when `!session`. Before the fix, `runStart` set `session` synchronously, so a stop always saw it.
- **Probe:** a scratch test, run on both trees.
  - Probe 1: startup cleanup slow (pid file present), then `startLlama`, then `await stopLlama`.
    - HEAD: state after the stop = `loading`, final = `ready`, **1 spawn**.
    - Pre-fix: `off`, `off`, 0 spawns.
  - Probe 2: stop A, start B (waiting on `stopping`), stop B.
    - HEAD: B still spawns and ends `ready`.
- **Effect:** about 13 GB of VRAM stays held by a server with no meeting until the next meeting end or app quit. That is the
  Broadcast/game contention M5 warns about.
- **Window:** the startup cleanup's CimInstance (1-3 s, capped at 10 s) when a pid file exists, or one taskkill. Rare, but it is the
  crash-recovery launch.
- **Fix (about 5 lines):** a start generation or cancel flag. `stopLlama` with no session but `starting` set bumps it and sets `off`.
  The start wrapper re-checks it after the two awaits and returns without `runStart`.
- **Test:** the two probes above, expecting 0 and 1 server spawns.

### N2 (new, low): a stop during the first start's `cleanStale`, followed by a second start, can race the old run
- `stopLlama` clears `starting`, but the stopped `runStart` may still be inside `cleanStale` (a slow CimInstance).
- A second start awaits only `stopping`. That promise resolves at once when the stopped session had no pid yet.
- The old `cleanStale` captured `own = undefined`. It can then see B's new listener on 8092, judge it "ours" and kill it. On a
  `foreign` result it runs `session = null` plus `unavailable(...)` over B's session.
- The window is the same as H1's original one, now reached through a start, a stop and a start within seconds after a crash.
- **Fix:** have the next start also await the previous run (keep the old `starting` promise in a separate `prevRun`), or check
  `session === s` before the foreign branch and before any kill.

Not shown: no live run, no full suite, no tsc. The N1/N2 timings are reasoned from fakes; the real probability depends on PowerShell and
taskkill speed on this machine.

## Re-review (fix round 2)
Scope: 96d32b42 only (N1, N2, the M5 typo), fresh Opus, read-only git. **Verdict: GO.** Both fixed; each new test fails on the pre-fix file; no hang found.

Evidence:
- HEAD, `llamaServer.test.ts` (temp cwd, MAIN's vitest, `--root` WT): **63/63 passed**.
- Pre-fix: the HEAD test file run against `96d32b42^:llamaServer.ts` in a scratch copy (git archive; junction removed with `cmd /c rmdir`; WT untouched): **3 failed, 60 passed**, exactly the 3 new tests (N1a `loading` not `off`; N1b 2 spawns not 1; N2 B spawned before A unwound).
- Mutants on HEAD, one part of the fix removed at a time:
  - no `await waitPrev` -> the N2 test fails (B spawns while A is still in `cleanStale`);
  - no `gen !== myGen` check -> both N1 tests fail (1 and 2 spawns);
  - no `if (s.stopping) return` after `cleanStale` -> the N2 test fails (`killed` = [777, 4242]: A kills B's server).

| Item | Status | Notes |
|---|---|---|
| N1 stop during a start's waits | **fixed** | `stopLlama` bumps `gen`, clears `starting`, sets `off` when there is no session. The start re-checks `gen` after its 3 awaits. No window: `runStart` runs synchronously from the check to `session = s`. |
| N2 stopped run acts on the newer session | **fixed** | The next start awaits `prevRun`, read before its own promise exists, so it can never wait on itself; the chain is acyclic. The `s.stopping` check now comes before the foreign branch. |
| M5 typo | fixed | |

Hang check (by reasoning): a cancelled run never rejects (try/catch), and every await in it is bounded. `d.run` has a 10 s execFile timeout; the health fetch and sleep and the warm-up abort on `s.ctl`. So `prevRun` always settles. Worst-case wait for a next start: a stopped `cleanStale` with 5 lookups capped at 10 s = 50 s, typically 1-3 s, with the state `loading`. A stop without a session does not wait for the run, so a meeting end never hangs.

Low notes (not blocking):
- The reordered foreign branch is not tested. The N2 fake returns `clear`. Without the reorder, a stopped run that sees `foreign` sets `unavailable` over B's `loading`, briefly; B's own run then overwrites it.
- Quit while a start is in its waits (pre-existing, not from this commit): `killLlamaSync` neither bumps `gen` nor clears `starting`. A start can still spawn between before-quit and `exit`. The `exit` handler's `killLlamaSync` then kills it, and the watchdog covers a hard kill. A one-line `gen++` in `killLlamaSync` would close it.
- `resetLlamaForTest` does not reset `gen`. Harmless, because only a change is compared.

Not shown: no live run, no tsc, no full suite. The timings come from fakes.
