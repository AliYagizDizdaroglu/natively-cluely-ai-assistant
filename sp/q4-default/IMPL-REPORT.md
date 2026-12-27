# q4-default IMPL-REPORT (Sonnet implementer, 2026-12-19)

Status: DONE_WITH_CONCERNS. Worktree C:\Users\sotka\natively-wt\q4-default, branch feat/q4-default, from 0f3a9867.

## Commit
- 2228e914 feat(llama): Qwen4 on llama-server is the default local backup, Ollama the ungated fallback (one commit, 11 files; no push, no merge).

## Gates
| Gate | Before | After |
|---|---|---|
| (a) root `tsc --noEmit` | 0 errors | 0 errors |
| (b) `tsc -p electron/tsconfig.json` | 6 errors | the same 6 (diff of the two lists empty) |
| (c) full vitest | 3074 pass / 10 skipped / 0 failed tests, 1 suite not loaded | 3109 pass / 10 skipped / 0 failed tests, the same 1 suite not loaded |

The 6 pre-existing electron errors: GeminiLiveRouter.ts(143,44) TS2339; ipcHandlers.ts(3497,18), (3497,38), (3500,31) TS2339; KnowledgeOrchestrator.ts(349,35), (351,25) TS2322.

Vitest note (concern 1): the expected baseline 3086 is not reachable in this worktree. `electron/test/golden/interview60.prompts.test.ts` cannot load because `dist-electron/electron/llm/promptCapture.js` is not built here (gitignored build output, a failing import, identical before and after). Its 12 tests are the difference: 3074 + 12 = 3086. After: 3109 + 12 = 3121 = 3086 + 35 new tests. Skipped stays 10. (An earlier full run after my changes showed 6 failures in main.answerQueueWiring.test.ts. Cause: my Python edits had rewritten LF files as CRLF and that test slices main.ts by "\n  }\n". I normalised every changed file back to LF; `git ls-files --eol` shows i/lf w/lf; the full run above is the one after the fix. So the full suite ran twice, not once.)

## C-items (file:line in the commit)
| Item | Where | What |
|---|---|---|
| C1 | llamaServer.ts:59 `localLlamaEnabled` | unset/''/'1' on, '0' off, other value throws (checked before the fallback test), off whenever fallback '0' |
| C2 | llamaServer.ts:104 `describeLocalLlamaAtStartup`; header comment lines 1-6; `llamaStartupCleanup` doc ~339 | raw explicit '1' + fallback '0' throws BEFORE `localLlamaEnabled`; `off`, `off (qwen fallback off)`, `on (default) ...`, `on ...` |
| C3 | qwenFallback.ts:296 `qwenMeetingStart`, :278 `chooseBackup`, :268 `backupSettled` | the section 3 rule, meeting generation, `local backup:` line plus a `local backup resources:` line |
| C4 | qwenFallback.ts:305 `qwenMeetingEnd` | bumps generation, resets backend, `stopLlama()` always, releases Ollama when a warm-up was started (flag '0': release as today) |
| C5 | qwenFallback.ts:327 `qwenQuitRelease` | bumps generation, resets backend, `killLlamaSync()` always; holds the quit only when a warm-up was started |
| C6 | LLMHelper.ts:3637 `qwenGate` | 'none' -> `backup-none`; 'llama' -> `llama-<state>` unless ready; 'ollama' passes |
| C7 | LLMHelper.ts:3731 | `backupBackend() === 'llama'`; the unused `localLlamaEnabled` import removed |
| C8 | main.ts:2129 (every meeting start) and llamaServer.ts:172 `meetingResourcesLine`; comments edited at llamaServer.ts startup-cleanup doc and main.ts ~3859 | `[Main] meeting resources: commit u/l MB (p%) vram free N MiB` or `probe failed <msg>`; never throws |
| C9 | vitest.setup.ts:13-32 | pins `NATIVELY_LOCAL_LLAMA='0'`; partial child_process guard (N1) |
| C10 | see the classification below | |
| C11 | qwenFallback.ts:219 `warmQwen` | returns `{ok:true,ms,vram}` or `{ok:false,msg}`; log lines unchanged |
| extra | llamaServer.ts:252-254 `llamaWhy()` | last log line of the latest start, quoted in the backup line (plan section 3.5 needs the reason; llamaState alone has none) |

## N-items
- N1 (vitest.setup.ts:19-32): `vi.mock` of both `child_process` and `node:child_process`; spawn, spawnSync, execFile, execFileSync throw only for the basename (path and .exe stripped) llama-server, taskkill, netstat, nvidia-smi, powershell; everything else calls the real function. Calibrated by T10 (below): it reaches llamaServer.ts's own `import * as cp`, and the `node:` id is covered. Watchdog tests and export-script tests pass unchanged.
- N2 (qwenFallback.ts:296-302, :305-312, :327-337): backend = 'llama' before the first await at start, and at end and quit. T7b plus mutation M1.
- N3 (qwenFallback.ts:219-241, :305-312): warm `ok` is decided by /api/generate alone (a /api/ps failure gives vram=unknown); release whenever a warm-up was started this meeting.
- N4: T10 red step uses `nvidia-smi --help` and `probeResources()` only (read-only); no real start in the test.
- N5: `meetingResourcesLine` in llamaServer.ts, tested directly; main.ts only calls it with `void`.
- N6, N7, N8: plan text, no code. N8 holds in code: with flag '0' a failed warm writes no `local backup:` line.

## Tests: red then green (right reason)
| Test | File | Red (message seen) | Green |
|---|---|---|---|
| T1 flag default / '0' / throws / fallback off / shadow | llamaServer.test.ts | `expected false to be true` (unset, '', fallback '1'), and for the shadow case | pass |
| T2 describe lines | llamaServer.test.ts | `expected [ '[Main] local llama: off' ] to deeply equal [...off (qwen fallback off)]`; `expected '[Main] local llama: off' to be '[Main] local llama: on (default) mode...'`; explicit '1' + fallback '0' still throws (existing, stayed green) | pass |
| T9 setup pin | vitest.setup.test.ts | `expected undefined to be '0'` | pass |
| T10 guard | vitest.setup.test.ts | `expected [Function] to throw an error` (x3), `promise resolved "{ commitUsedMB: 34178, ...}" instead of rejecting` (probeResources with no argument ran the real probe); "another binary passes through" stayed green on both sides on purpose | pass |
| T11 meetingResourcesLine | llamaServer.test.ts | `TypeError: meetingResourcesLine is not a function` | pass |
| C11 warmQwen outcome (ok / generate fails / ps throws) | qwenFallbackMeeting.test.ts | `expected undefined to deeply equal { ok: true, ... }` x3 | pass |
| T3 ready -> llama, zero Ollama requests, flag UNSET | qwenFallbackMeeting.llama.test.ts | `expected [] to deeply equal [ '[LLMHelper] local backup: llama' ]` | pass |
| T4 unavailable -> stop before the first Ollama request -> ollama | same | `expected [ 'start' ] to deeply equal [ 'start', 'stop', 'ollama:warm' ]` | pass |
| T5 down at warm-up -> kill before warmQwen | same | `expected -1 to be greater than 0` | pass |
| T6 Ollama absent -> none, NONE line names both reasons | same | `expected 'llama' to be 'none'` | pass |
| T6b generate ok, /api/ps throws -> ollama | same | `expected 'llama' to be 'ollama'` | pass |
| backend reset at start / flag '0' always ollama | same | `expected 'ollama' to be 'llama'` | pass |
| T8 end releases only what was loaded (llama: none; ollama: one; none after failed warm: one) | same | `expected [] to deeply equal [ 'ollama:release' ]`; `expected 'llama' to be 'none'` | pass |
| T8 quit holds for an Ollama release | same | `expected false to be true` | pass |
| T8b quit during the llama start | same | green on first correct run (its first run failed only because of a stale quit latch from a neighbour test; fixed with a latch reset in `setBackupForTest`); proved by mutation M4 | pass |
| T8c end then start during the first start | same | `expected [] to deeply equal [ '[LLMHelper] local backup: llama' ]` | pass |
| T8d stale start resolves READY after its end | same | added after mutation M2 survived; fails with M2 | pass |
| warm-up in flight at end: result dropped, release sent | same | `expected [ 'start' ] to include 'ollama:warm'` | pass |
| T7 gate: ollama passes, none -> backup-none | qwenFallback.hedge.llama.test.ts | `expected false to be true` x2 | pass |
| T7 gate: llama + down / loading | same | green before and after (existing behaviour, pinned) | pass |
| T7b stale 'ollama' + loading B -> llama-loading | same | green before C6 (vacuous, the gate ignored the backend then); proved by mutation M1 (2 failures with the reset removed) | pass |
| T9 flag unset, no meeting -> `llama-off`; `localLlamaEnabled({FALLBACK:'1'}) === true` | same | green after C1 (its second assertion is the T1 red) | pass |
| llamaWhy | llamaServer.test.ts | added after the code; not watched red | pass |

Mutation checks on qwenFallback.ts (each reverted): M1 no backend reset at start -> 2 fail; M2 no generation check after startLlama -> 0 fail at first, T8d added, then 1 fail; M3 release only when backend is ollama -> 3 fail; M4 quit does not bump the generation -> 1 fail; M5 /api/ps failure fails the warm -> 2 fail.

## C10: NATIVELY_LOCAL_LLAMA / NATIVELY_QWEN_FALLBACK hits in electron/**/*.test.ts
Changed (an unset flag now means ON):
- qwenFallbackMeeting.test.ts ON env, and the `['unset = default ON', {}]` case (now `{NATIVELY_LOCAL_LLAMA:'0'}`; it tests the fallback default, not llama).
- qwenQuitRelease.test.ts ON env.
- qwenFallbackMeeting.llama.test.ts OLLAMA env (+ the `:79` use now `OLLAMA`); LLAMA env stays explicit '1'; added a DEFAULT env (flag unset) for T3-T8.
- qwenFallback.hedge.llama.test.ts: the two `delete process.env.NATIVELY_LOCAL_LLAMA` uses (flag-off test and the cue-rule `run(…, false)`) became '0'; new T7/T7b/T9 tests delete it on purpose.
- llamaServer.test.ts: `localLlamaEnabled({})` cases rewritten (T1); describe tests (T2); `llamaStartupCleanup({})` in two "flag OFF" tests now `{NATIVELY_LOCAL_LLAMA:'0'}` (plus a fallback-'0' call); `:549`-style '0' uses unchanged.
- vitest.setup.ts / vitest.setup.test.ts: pinned '0'.
No change needed, with reason:
- hedgeBaseline.test.ts, hedgeBaseline.guardOn.test.ts, qwenBreaker.test.ts, qwenDrill.hedge.test.ts, qwenFallback.hedge.test.ts, LLMHelper.qwenRunnerOptions.test.ts: set `process.env.NATIVELY_QWEN_FALLBACK` only; the setup's '0' pin stays, so they stay on the Ollama path. The `[undefined]` fallback cases (qwenBreaker FR1, hedge T9) delete only the fallback flag; the llama flag is still '0'.
- qwenFallback.test.ts, qwenShadow.test.ts: test `qwenFallbackEnabled`, `qwenShadowEnabled` and `describeQwenFallbackAtStartup`; none reads the llama flag.
- qwenQuitRelease.test.ts OFF env: fallback '0', nothing runs.

## §3 states and the test that covers each
| State | Test |
|---|---|
| 1 start, await settle | T3-T6 |
| 2 generation check after every await (end, quit, newer start) | T8b, T8c, T8d, warm-in-flight test; M2 and M4 |
| 3 ready -> 'llama' | T3 |
| 4 unavailable -> stop, then warm: ok -> 'ollama' | T4 (order), T6b (ps fails) |
| 4 down -> kill before warm | T5 |
| 4 warm failed -> 'none' | T6 |
| 5 one settled line, NONE names both reasons | T3, T4, T5, T6 |
| 6 mid-meeting crash: no switch | no new test; `chooseBackup` reads state once and the gate returns `llama-down` (T7 llama + down) |
| 7 flag '0': always 'ollama' | "backend is llama the moment ..." test (`backupBackend` with '0' and fallback '0'), T7 ollama gate, existing llama OFF tests |
| 7 flag on, no meeting: `llama-off` | T9 |
| N2 stale 'ollama' | T7b + M1 |
| N3 release after any started warm-up | T8 (none, ollama), warm-in-flight, T6b |
| gate per backend | T7 |
| resources line | T11 (function); main.ts call site not unit-tested (see concerns) |

## Not done / concerns
1. Baseline and final vitest differ from the brief by one unloadable suite (dist-electron not built in the worktree); counts above account for it.
2. `llamaWhy()` (new export, not in the plan) carries the reason into the backup line; its test was written after the code and not watched red.
3. main.ts call site of `meetingResourcesLine` (line 2129) and the process-wide comment edits are not exercised by a test (main.ts cannot be imported); the function is.
4. The post-load `local backup resources:` line runs the real probe; in unit tests the child_process guard makes it print `probe failed ...` asynchronously (tests filter on `local backup: `). In the app it runs PowerShell + nvidia-smi once per settled meeting start.
5. `warm.msg` needs a cast in qwenFallback.ts because electron/tsconfig.json is not strict (no narrowing on `ok`).
6. Not exercised live (no llama-server, Ollama or app started, as instructed): the real seam from the env var to the process, the real `child_process` guard against a real start, the 3 'ollama' path timings. A start with a flag state mocked in unit tests is the only evidence for §3.
7. Not covered: the lab launchers (PLAN section 2 "Lab launchers" and sections 5-10 are not mine); the changes to `llamaStartupCleanup` now run netstat plus a CIM lookup at every default app start (named in the comments).

## Fix round 1 (CODE-REVIEW.md)
Commit: see `git log` on feat/q4-default (second commit after 2228e914; message "fix(llama): a second start aborts a cold Ollama warm-up; a quit waits for the end's release").

| Finding | Red message seen | Fix |
|---|---|---|
| R1 second start without an end leaks Qwen3.8 beside llama | `AssertionError: expected false to be true` (the first warm's signal was not aborted; no release followed) | qwenFallback.ts `qwenMeetingStart`: `warmCtl?.abort()` before `++meetingGen`; `warmStarted = false` dropped there (sticky until an end or quit releases) |
| R2 end then quick quit not held | `AssertionError: expected false to be true` (quit returned false) | module `releasing` promise kept by the end; the flag-on quit holds on it when no warm-up is pending |
| R3 main.ts resources line unpinned | pin written green; calibrated by mutation: `await` added -> 1 failed, line deleted -> 1 failed (main.ts restored) | main.qwenWiring.test.ts: exact-line count 1, no `await meetingResourcesLine`, window widened to s+11 |
| R6 llamaWhy test title | green (assertion fix) | title says "a later start replaces it"; asserts a second start with no reset changes the reason |

Parked, not done: R4 (guard entry points exec/execSync/fork, fs note), R5 (`llama-unavailable` vs `llama-off` between meetings), the setBackupForTest rename nit.

Gates: root tsc 0 errors; electron tsc the same 6; touched files 152 pass / 1 skipped before the full run; full vitest 3111 pass / 10 skipped / 0 failed tests (3109 + 2 new), the same one suite not loaded (dist-electron missing). `git diff --stat` showed 4 files, 54 insertions / 10 deletions (no whole-file rewrites; LF kept).
