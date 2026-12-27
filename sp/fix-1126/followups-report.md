# Qwen-fallback follow-ups (fix-1126) - report

Worktree: C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\.claude\worktrees\agent-abcb66e451580952d
Branch: fix/qwen-followups-1126 (from 9525accb). Status: DONE_WITH_CONCERNS (see Concerns).

## Commits
- aa5809eb  A + B
- 7eee4362  C2
- 94655f40  C1
- D and E are lab files, not committed.

## A. Runner options on the app's Ollama paths
- Files: electron/llm/qwenFallback.ts (new `qwenRunnerOptionsFor(model, env)`: `{num_ctx, num_batch}` from OPTIONS when model === qwenFallbackModel(), else `{}`); electron/LLMHelper.ts (`callOllama` spreads it into options after temperature/top_p; `warmUpOllamaModel` adds `options` only when non-empty, so other models' body is exactly `{model, keep_alive}`).
- Tests: electron/LLMHelper.qwenRunnerOptions.test.ts (fallback model: both fields equal OPTIONS'; other model: option keys exactly [temperature, top_p] / [model, keep_alive]; helper follows NATIVELY_QWEN_FALLBACK_MODEL).
- Red: 6 failed / 3 passed of 9 (helper missing; the 3 passing are the "unchanged" cases). Green: 9/9.

## B. Start-up "Hello" prefers Qwen
- Files: electron/LLMHelper.ts, new private `preferredOllamaModel(available)`: fallback model when `qwenFallbackEnabled()` and listed, else `available[0]`; used in the main path and the catch fallback.
- Tests (same file): flag on + Qwen listed second -> Hello goes to Qwen with num_ctx/num_batch; flag off -> first model; flag on, Qwen not listed -> first model; catch path -> Qwen. Same red/green run as A (one file).

## C1. Harness release
- electron/test/golden/interview60.run.mjs `appStop()`: after the tree kill, if NATIVELY_QWEN_FALLBACK === '1', `curl.exe` POST `{"model", "keep_alive":0}` to 127.0.0.1:11434/api/generate, 5 s timeout, try/catch; logs `APP STOP  qwen release model=<name> ok|failed`.
- No unit test (script with side effects at import). Calibrated with a throwaway script (scratchpad rel.mjs) running the same curl call: against a local HTTP server the server received exactly `{"model":"m:1","keep_alive":0}` and it returned ok; against a closed port it returned failed without throwing.
- `node --check` ok.

## C2. Quit release
- Files: electron/llm/qwenFallback.ts (`qwenQuitRelease(event, quit, env, fetch)`, `QWEN_QUIT_RELEASE_CAP_MS = 3000`, module flag so a second before-quit does not loop); electron/main.ts (gate is the first statement of the before-quit handler: `if (qwenQuitRelease(event, () => app.quit())) return;`; the old `void qwenMeetingEnd();` there is removed); electron/main.qwenWiring.test.ts updated (the old pin counted 2 `void qwenMeetingEnd();` lines).
- Tests: electron/llm/qwenQuitRelease.test.ts - release resolves -> one preventDefault then one quit; hang -> quit not at 2999 ms, quit at 3000 ms (fake timers); flag off -> no preventDefault/quit/fetch; second before-quit -> returns false, no second release.
- Red: 4/4 failed (function absent); wiring test red 2 failed before main.ts change. Green: 4/4 and 4/4.
- Size: ~18 lines in qwenFallback.ts, 3 in main.ts. Within the 40-line limit.
- Behaviour note: the rest of the before-quit cleanup (saveActiveMeetingOnQuit, Ollama stop, scrub) now runs on the second pass, up to 3 s later, and only once. "Held" = flag on (the meeting model is warmed/held for the whole flagged run; there is no separate held-state variable).

## D. qwen-warm.cjs (lab)
- natively-lab\sp\overnight-1111\qwen-shadow\qwen-warm.cjs: load POST now sends `options: OPTIONS` (the exact set from the brief, with a comment naming qwenShadow.ts and "keep them equal"). `node --check` ok.

## E. Flight-mode calibration rows (lab)
- natively-lab\sp\fix-1125\smoke\guard-qf-cal.mjs: added 14 env rows (clean passes; shadow empty passes; fallback unset and "0" fail; each of 6 forbidden vars fails naming it; the smoke arm in flight mode fails; shadow set fails) and 2 built-code rows (clean flight env reads the flight line -> pass; BREAKER_MIN=3 makes the built line the smoke line -> refused naming "QF flight").
- Run against MAIN's dist-electron (read only): every row gave its expected answer. The single remaining BAD is the existing "no --main given" row (--main not passed; end-to-end rows not run).
- Deliberate break: removed NATIVELY_QWEN_STALL_MS from the flight forbidden list in guard-qf-rows.mjs -> `BAD env flight: NATIVELY_QWEN_STALL_MS set  passes (want refusal ...)`; file restored from backup, rerun back to the single --main BAD.

## Gates
- Touched test files (5 files incl. qwenFallback, qwenFallbackMeeting): 37/37 pass.
- Full suite: 195 files passed, 1 failed, 4 skipped; 2520 tests passed, 80 skipped. The one failure: electron/test/golden/interview60.prompts.test.ts - cannot resolve `dist-electron/electron/llm/promptCapture.js` (no dist-electron in this worktree; environmental, unrelated to the changes). No flaky tests seen.
- `npx tsc --noEmit` root: 0 errors. `npx tsc --noEmit -p electron/tsconfig.json`: 6 errors (the pre-existing count; not itemised).

## Concerns
- interview60.prompts.test.ts fails in this worktree only for want of a dist-electron build.
- C1 is not unit-tested (calibrated by a throwaway script only); the live path into a real Ollama was not exercised (no real Ollama allowed).
- C2 and A/B were not exercised in the running app or against real Ollama; the quit hold is tested with injected fetch/timers and the wiring is pinned on source text.
- node_modules is a junction to MAIN's (untracked, not committed).

## Fix round 1 (commit 8cb419a5)
- F1: `streamWithOllama` spreads `qwenRunnerOptionsFor(this.ollamaModel)` into both option objects (image `/api/chat` {temperature 0.2}, text `/api/generate` {temperature 0.7}). Tests (LLMHelper.qwenRunnerOptions.test.ts): fallback model -> both requests carry num_ctx/num_batch; other model -> options exactly {temperature}. Red: 2 failed / 10 passed; green 12/12.
- F2: `appStop(releaseQwen = true)`; auto()'s opening call is `appStop(false)`; the 'exit' listener is now `() => appStop()` (a bare `appStop` would have received the exit code as its argument, and exit code 0 would have switched the release off); `app:stop` unchanged (releases).
- F4: `qwenQuitRelease` records a second before-quit that arrives during the hold; the pending callback then skips `quit()`. Test added to qwenQuitRelease.test.ts. Red: 1 failed / 4 passed; green 5/5. main.ts unchanged.
- F6: the A/B/F1 tests stub NATIVELY_QWEN_FALLBACK and NATIVELY_QWEN_FALLBACK_MODEL to '' in beforeEach (restored by unstubAllEnvs).
- F7: `natively-lab\sp\fix-1126\c1-release-cal.mjs` (+ `c1-release-cal.out.txt`): curl call ok against a local server / failed on a closed port; plus a source-text gate for the F2 change that passes on the real file and reports BAD on a copy whose opening call is `appStop()` again. The real appStop is not run (it would POST to the real Ollama).
- Gates: full suite 195 files passed + 1 failed (same environmental interview60.prompts.test.ts, no dist-electron), 2524 tests passed, 80 skipped; root tsc 0 errors; electron tsc 6 errors (unchanged).

## Fix round 2 (commit fba180aa)
- N1: `appStop(opts)` releases unless `opts?.releaseQwen === false` (the 'exit' listener's numeric exit code has no such field, so it still releases); auto()'s opening call is `appStop({ releaseQwen: false })`; the listener is again exactly `process.on('exit', appStop);`.
- Launcher check replicated (launch-qf-flight.cmd line 24): `findstr /C:"process.on('exit', appStop)" electron\test\golden\interview60.run.mjs` -> exit 0, finds `    process.on('exit', appStop);`.
- c1-release-cal.mjs updated to the new form (also requires the exact exit-listener text); real file ok; copy with the opening call back to plain `appStop()` -> BAD (expected). Output in c1-release-cal.out.txt.
- qwenFallback.ts comment now notes the skipped second quit.
- Gates: full suite 195 files passed + 1 failed (environmental interview60.prompts.test.ts), 2524 passed, 80 skipped; root tsc 0 errors; electron tsc 6 (unchanged). No app code behaviour changed, so no new unit test (the harness script is checked by the calibration).
