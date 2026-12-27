# CODE-REVIEW of feat/q4-default 2228e914 (over 0f3a9867), Opus, read-only, 2026-12-19

Verdict: the diff does what PLAN §3 + REVIEW-r1 N1-N3 ask. There is one new "both loaded" leak, which I reproduced in a scratch test (R1). Everything else is a small gap or a nit. The 7 touched test files pass here: 160 pass, 1 skipped.

## Findings

### R1. A second meeting start without an end leaks Qwen3.8 next to llama. Severity: correctness (low likelihood, fix is about 2 lines)
- Where: `electron/llm/qwenFallback.ts:301` (`backend = 'llama'; warmStarted = false;` in `qwenMeetingStart`).
- What is wrong: a start does not abort an Ollama warm-up that is still in flight, and it clears `warmStarted`. The first coroutine's warm then finishes; its result is dropped by the generation check, but the model IS loaded with keep_alive -1. No later end or quit releases it, because `warmStarted` is now false.
- How it is reachable: `AppState.startMeeting` (main.ts:2068) has no `isMeetingActive` guard. The calendar `start-meeting-requested` handler (main.ts:4060) and the `start-meeting` IPC can call it during a meeting.
- Failure scenario: meeting A finds llama unavailable and starts a cold Qwen3.8 load (up to 228 s). During that load meeting B starts. B's llama gate probes VRAM while Ollama is only part-loaded, so it can pass, and llama gets READY. A's warm then completes. Result: Qwen3.8 is held in Ollama AND llama-server is loaded. This breaks the PLAN §1 rule "never both loaded", and the Ollama model is never unloaded.
- Evidence: scratch test `C:\Users\sotka\AppData\Local\Temp\claude\e4380f4ecde0232f\9c5886c7-cdbd-48af-b8bc-e9275012ec64\scratchpad\cr\dbl.test.ts`, run against the real qwenFallback.ts with llamaServer mocked (unavailable, then ready). Output: `backend after B: llama llama state: ready`, then `qwen warm: ok`, then the end's fetches `ORDER ["warm","ps"]`. There is no release.
- Fix: in the flag-on branch of `qwenMeetingStart`, call `warmCtl?.abort()` before `++meetingGen`, and drop `warmStarted = false` from line 301. That leaves `warmStarted` sticky until an end or quit releases it (`releaseQwen` is idempotent). Add a test like the scratch one: start -> start during the warm -> end must send `ollama:release`.

### R2. Ending the meeting and then quitting quickly can leave Qwen3.8 held. Severity: missing (low)
- Where: `qwenFallback.ts:313` together with `:333`.
- What is wrong: the end clears `warmStarted` and sends the release fire-and-forget (main.ts:2634 `void qwenMeetingEnd()`). A quit right after that therefore does not hold (`warmed` is false, so the quit returns false). On the old flag-'0' path, every quit held for a release.
- Failure scenario: the user ends an 'ollama' meeting and quits from the tray at once. The process exits before the keep_alive-0 POST lands. Qwen3.8 stays loaded until Ollama restarts. Every later meeting then finds llama VRAM-refused and falls back to Ollama, so the user is silently off Qwen4.
- Fix (smallest): keep the end's release promise in a module variable `releasing`. In the flag-on quit branch, hold on `releasing` too: `if (!warmed && !releasing) return false; release = warmed ? releaseQwen(...) : releasing`. The 3 s cap is unchanged. Add one T8 case: end, then quit before the release resolves -> returns true.

### R3. The main.ts C8 call site is not pinned, though a pin is cheap. Severity: missing (nit-sized)
- Where: `electron/main.ts:2129`, plus `electron/main.qwenWiring.test.ts:16`.
- What is wrong: `main.qwenWiring.test.ts` already pins main.ts wiring by its source text. The new `void meetingResourcesLine().then((line) => console.log(line));` has no pin. A refactor that drops it, or adds `await`, which would put the probe on the critical path, passes every test. Separately, the four inserted lines push `void qwenMeetingStart();` to `s+7`, the very last slot of the existing `slice(s + 1, s + 8)` window. One more comment line there turns that test red for no real reason.
- Fix: in that test, assert `count(/^void meetingResourcesLine\(\)\.then\(\(line\) => console\.log\(line\)\);$/) === 1` and `count(/await meetingResourcesLine/) === 0`, and widen the window to `s + 10`.

### R4. The child_process guard leaves some entry points open. No test today can reach them. Severity: nit
- Where: `electron/vitest.setup.ts:26-32`.
- Q3 answer: no unit run can kill a real llama-server.
  - Every kill path in llamaServer.ts goes through a guarded call and throws before any process starts: `killPid` (taskkill via `realRun` -> `cp.execFile`), the stop's watchdog kill, and `killLlamaSync` (`cp.spawnSync` taskkill).
  - `netstat` and the `powershell` command-line lookup are guarded too, so `isOurs` can never match a live server.
  - The watchdog (`node`, which passes the guard) is spawned only after a `llama-server` spawn has succeeded, and that spawn is guarded.
  - The REAL watchdog tests (llamaServer.test.ts:861-883) kill only their own node children, by pid.
- Residual, not reachable by any current test:
  - (a) `exec`, `execSync` and `fork` are not wrapped, and `require('child_process')` bypasses `vi.mock`.
  - (b) The guard does not cover fs. A future test that calls `llamaStartupCleanup()` with real deps and the flag on would reach `cleanStale` and unlink the REAL `~/.natively/llama-server.pid` (llamaServer.ts:330). A live flight would then lose its orphan record; the watchdog still covers a hard kill.
- Fix: optional. Wrap `exec` and `execSync` on their first token, at one line each. Say (b) in the guard comment.

### R5. Leftover `unavailable` state makes the between-meetings skip reason `llama-unavailable`, not §3.7's `llama-off`. Severity: nit
- Where: `llamaServer.ts` `stopLlama` with no session: the state is unchanged when there is no session and no run.
- What is wrong: after a meeting where llama was refused before a session existed (missing file, commit, VRAM, probe, not win32), the end leaves the state at `unavailable`. Legs outside a meeting then log `skipped reason=llama-unavailable`. The behaviour is the same (the leg declines); only the reason string differs from PLAN §3.7.
- Fix: accept it and say so in the plan, or `setState('off')` in that branch (pre-existing code, so only if the user wants the string exact).

### R6. The llamaWhy test title claims more than the test checks. Severity: nit
- Where: `llamaServer.test.ts:324`.
- What is wrong: the title says "a new start clears it", but the test asserts that `resetLlamaForTest()` clears it. The `why = ''` at llamaServer.ts:366 is never exercised. Removing it changes nothing here, because a later start's lines overwrite `why` anyway, so the line is close to dead.
- Fix: drop line 366 and fix the title, or keep the line and assert, without the reset, that a second start's `llamaWhy()` is no longer the first start's reason.

## The §3 states: code and the test that fails without it
| State | Code | Test, and whether it fails without the code |
|---|---|---|
| ready -> llama, 0 Ollama | qwenFallback.ts chooseBackup | T3 (red seen, flag UNSET) |
| unavailable -> stop before warm -> ollama | same | T4 order assertion |
| down -> kill before warm | same | T5 |
| ollama ok / failed -> ollama / none, NONE names both reasons | same | T4, T6, T6b (M5) |
| generation token: end / quit / newer start after an end | meetingGen at :301/:310/:332 | T8c, T8d (M2), T8b (M4), warm-in-flight test |
| newer start WITHOUT an end | not handled | **none; leaks (R1)** |
| backend reset to 'llama' at start, end and quit (N2) | :301, :310, :332 | T7b (M1), the "llama the moment a meeting starts" test, T8 "back to llama" |
| release after any started warm (N3) | :312-314, :333-336 | T8 none/ollama cases (M3); **end then quit not held (R2)** |
| mid-meeting crash: no switch | no switching code exists | T7 llama+down gives `llama-down` (pins the gate) |
| flag '0': always ollama | backupBackend `localLlamaEnabled ? backend : 'ollama'` | "flag 0 is always ollama" assertion (returns 'none' without it) |
| flag on outside a meeting: llama-off | backend 'llama' + state off | T9 (fails without C1); R5 for the leftover-unavailable case |
| quit | :330-337 | T8 quit-holds test, T8b |

## Q2 "never both loaded"
These paths hold:
- unavailable or down: `stopLlama` (taskkill /T /F, awaited) runs before `warmQwen`.
- An end during the warm-up: the abort plus the release.
- A quit during the warm-up: the abort plus a held release.
- A stale 'ollama' at the next start: the reset (N2).
- Flag '0': llama is never started.
- The shadow (fallback '0') turns llama off through C1.
- Two models loaded at once from a crash-left Qwen3.8 are prevented in practice by llama's VRAM gate (13,900 MiB).

These do not hold:
- R1, a double start during a cold warm, reproduced.
- R2, end then quit, from reading the code, not run.
- N6, VRAM still being freed after taskkill, is a plan risk line, not code.

## Q4 flag parsing (C1/C2)
Correct.
- localLlamaEnabled:
  - '0' or ' 0 ' gives off.
  - Any other non-empty value except '1' throws, and it throws BEFORE the fallback test, so 'yes' plus fallback '0' still throws.
  - Unset, '' and '1' give on unless the fallback is '0'.
- describeLocalLlamaAtStartup:
  - It checks the RAW explicit '1' plus fallback '0' first and throws.
  - Unset (or '') plus fallback '0' gives `off (qwen fallback off)`; '0' gives `off`.
  - `on (default)` is used only for an unset or whitespace-only flag.
  - It runs inside main.ts's refusing try (main.ts:3842), so a junk value can never reach the runtime `backupBackend()` call in the gate.
- Untested but harmless: '' plus fallback '0' (it takes the same branch as unset).

## Q5 C8 off the critical path
Yes, it is off the critical path and cannot throw into meeting start:
- `meetingResourcesLine` is `async`, so it has no synchronous throw.
- The whole probe sits inside its try/catch, including a malformed snapshot, which is a TypeError inside the try.
- main.ts calls it with `void ... .then(console.log)` and does not await it.

Cost: a meeting start now runs three PowerShell + nvidia-smi probes: main's line, llama's own gate, and the post-settle `local backup resources:` line. That is about 1 s each, concurrent, off the answer path. On macOS and Linux it logs `probe failed ... ENOENT` at every meeting start, which PLAN §10 accepted.

## Q6 implementer's extras
| Extra | Keep? | Why |
|---|---|---|
| `llamaWhy()` | keep | §3.5 and the P5 bar need `<why>` (`ollama (llama UNAVAILABLE missing model)`). `llamaState` carries no reason, and the 3-line log wrapper is the smallest carrier. Fix its test (R6) |
| `local backup resources:` line | keep | §3.5 asks for "the post-load commit/VRAM", and it reuses `meetingResourcesLine` through a `tag` argument with no new code. Folding it into the backup line would delay that line by the probe (~1 s); two lines is the simpler choice |
| `setBackupForTest` clears the quit latch | keep, nit | 1 line, and the latch is otherwise permanent per module. The name hides it: rename to `resetBackupForTest(b)` or say it in the doc comment (the comment already does) |
| the `(warm as {msg})` cast | keep, nit | correct, commented; `if (!warm.ok)` with `'msg' in warm` would avoid it, but that is not worth a change |
| main.ts call site untested | add the pin | R3 |

Nothing in the diff is over-engineered: no new abstraction, no new dependency, and every new export has one caller plus its tests.

## Not shown
- R2 comes from reading the code; I did not run it. R1 ran in a scratch test with llamaServer mocked; it was not run against a real Ollama or llama-server.
- Neither tsc gate nor the full suite was re-run. I ran only the 7 touched test files (160 pass, 1 skipped).
- How likely R1 is depends on how often a calendar or IPC start lands during an active meeting. I did not measure it.
- The guard's coverage of `require()` and external packages is from reading the code. Only the vitest-transformed `import` path is proven (T10).

MERGEABLE-AFTER-FIXES: yes (R1 required, R2 and R3 recommended, R4-R6 optional)

## Re-check of fix round 1 (34f6ae6f, fix1.diff), Opus, 2026-12-19
Baseline: the 3 touched test files pass, 115 pass + 1 skipped. Each mutation below was run, then restored by copy; `git status` was clean after.
- R1 FIXED. The start now calls `warmCtl?.abort()` before `++meetingGen` and no longer clears `warmStarted`, so the end still releases. Its test fails both ways: drop the abort -> red; put back `warmStarted = false` -> red.
- R2 FIXED. The end keeps its release in `releasing` (cleared in `finally` only if it is still the same promise), and the quit holds on it under the same 3 s cap. Make the quit check only `!warmed` -> the R2 test goes red.
- R3 FIXED. The pin and the no-await count were added and the window widened to s+10. Change main.ts:2129 to `await meetingResourcesLine()` -> red.
- R6 FIXED, by the title route. The title now claims only "a later start replaces it", and the test checks that, with no reset between the starts. The `why = ''` line at llamaServer.ts:366 stays and stays untested, as the title now admits.
- No new correctness bug:
  - Hang: none. `releasing` is a `releaseQwen` promise, and that function catches everything, so it never rejects. The quit races it against the 3 s cap.
  - Double release: none harmful. End then quit waits on the SAME promise and sends no second POST. If a warm started after that end, the quit sends one more `keep_alive 0`. That is idempotent.
  - Abort: an abort with no warm in flight is a no-op. warmQwen's `finally` nulls only its own controller, so B's later warm is never aborted by A's cleanup.
- Residual (nit, not a regression): if A's warm has already FINISHED when B starts (Qwen3.8 loaded, nothing left to abort), B's llama gate still decides. If VRAM lets llama pass, both stay loaded until B's end, which now releases Qwen. Before this fix it was never released. The gate's 13,900 MiB VRAM check makes this unlikely.
- Not shown: the abort cancelling a cold Ollama load rests on spike SP1, not on this run. Not run: the tsc gates and the full suite.

MERGEABLE: yes
