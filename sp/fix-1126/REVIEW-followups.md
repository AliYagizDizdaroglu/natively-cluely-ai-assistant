# Review: Qwen-fallback follow-ups (fix/qwen-followups-1126, 9525accb..94655f40)

Reviewer: Opus (read-only). Inputs: BRIEF-followups.md, followups-report.md, review-package.diff, the branch worktree
(agent-abcb66e451580952d), the lab files for D and E, REVIEW-warm-and-qfflight.md items 2-5.

**VERDICT: READY_WITH_FIXES**

Finding 1 should be fixed before merge. It is a 2-line change plus one test, on a path the brief named ("streaming variants").
Finding 2 is a lab and harness interaction to settle before the qwen-warm task is armed again. The rest are low or informational.

## What I checked and confirmed
- **A**: `qwenRunnerOptionsFor` is derived from `OPTIONS` (no copied numbers). `callOllama` keeps `temperature 0.7, top_p 0.9` and spreads `{}` for other models, so the serialized body for another model is byte-identical to before. `warmUpOllamaModel` adds `options` only when the helper returns a non-empty object, so another model's body stays exactly `{model, keep_alive}`. Every non-streaming Ollama answer path (LLMHelper.ts:1042, 1228, 1472, 1991, 2190, 2301) goes through `callOllama`, so all of them are covered. `testConnection` also uses `callOllama("Hello")`, so it is covered. `OllamaDetectionClient` is not wired (the detector is Groq, IntelligenceManager.ts:83). The safety net (llama3.1:8b) and embeddings never target the fallback model.
- **B**: both the main path and the catch path use `preferredOllamaModel`. With the flag off it returns `available[0]`, which is unchanged. `switchToOllama()` with no model goes through `initializeOllamaModel`, so it is covered. Start-up order: `loadStoredCredentials()` → `setModel(default)` runs synchronously (main.ts:3867-3870) before `/api/tags` resolves. So `useOllama` is already false, and the start-up `unloadOllamaModel` targets the env or "gemma:latest" model, never Qwen. A malformed flag makes the app refuse to start (main.ts:3842), so `preferredOllamaModel` cannot throw at run time.
- **C2**: the flag is off → `qwenMeetingEnd` returns undefined → `false` → the handler runs exactly as before, minus a no-op call. The module flag stops the second before-quit from looping, and the wait is capped at 3000 ms. `OllamaManager.stop()` now runs AFTER the release; before this change it ran right after a fire-and-forget POST, so the release could never land. "Held = flag on" is acceptable: when nothing is loaded, Ollama answers an empty keep_alive-0 request at once, and with Ollama down the connection is refused quickly. Only Ollama hanging costs the full 3 s. The CropperWindowHelper's own before-quit listener still runs on the held pass. It was already disposed twice before this change, so this is not a regression.
- **C1**: the release runs after the tree kill and the cue-scheduler kill, synchronously. It is wrapped in try/catch with `--max-time 5` and `timeout: 5000`, and logs the exact line the brief asked for. It runs in the 'exit' listener (run.mjs:576) and in `app:stop`.
- **D**: `qwen-warm.cjs` sends the exact OPTIONS set, with a comment naming the source file and "keep them equal". `node --check` passes (re-run by me).
- **E**: I re-ran `guard-qf-cal.mjs --dist <MAIN>/dist-electron` (offline): 44 ok. The only BAD is the "no --main given" row, as the report says. The flight rows match the brief one for one. The two built-code flight rows calibrate each other: the same check passes the flight line and refuses the smoke line. If the flight branch of `qfBuiltProblem` were deleted, the "clean flight env" row would turn BAD.
- **Tests**: I re-ran the 3 touched files: 17/17 pass. Would each test fail if its fix were reverted?
  - A callOllama on the fallback model: yes.
  - A warm-up on the fallback model: yes.
  - The "other model unchanged" cases: no, by design. They guard against regressions and do not discriminate the fix.
  - B "flag on + Qwen second": yes.
  - B catch path: yes. It relies on `vi.waitFor` polling after the chain settles: if the catch path were reverted to `models[0]`, the final value would be Inkling and the test would time out.
  - C2: all 4 tests discriminate: no cap → the hang test fails; no module flag → the second-quit test fails.
  - Wiring: the gate text and its position before `setQuitting(true)` are pinned.

## Findings

1. **Medium: A is incomplete. `streamWithOllama` sends to the fallback model without the runner options.**
   `electron/LLMHelper.ts:4234-4245` (vision, `/api/chat`, `options: { temperature: 0.2 }`) and `:4248-4257` (text, `/api/generate`, `options: { temperature: 0.7 }`) post to `this.ollamaModel` with default num_ctx/num_batch.
   - This is the streaming answer path (`streamChat` → LLMHelper.ts:2600) whenever `useOllama` is true.
   - It is reached when the user picks `ollama-<fallback model>` in the selector (set-model IPC, ipcHandlers.ts:2171). The warm-up then loads Qwen with the legs' options (A), and the first streamed answer reloads it with the defaults. Any Qwen leg after that reloads it again: the reload/abort loop the brief is about.
   - The brief listed "streaming variants" explicitly.
   - Fix: add `...qwenRunnerOptionsFor(this.ollamaModel)` to both `options` objects. Add one test in `LLMHelper.qwenRunnerOptions.test.ts`: drive `streamWithOllama` (or `streamChat` with useOllama) on the fallback model and assert num_ctx/num_batch; check that another model's options keys are unchanged.

2. **Medium (latent): C1's release also runs in the OPENING `appStop()` of `auto()`, so it unloads a pre-warmed Qwen.**
   `electron/test/golden/interview60.run.mjs:570` (`auto()` calls `appStop()` first) together with the new block at `:242-251`.
   - A QF flight sets `NATIVELY_QWEN_FALLBACK=1` before `interview60.flight.mjs` → `run.mjs auto`. So a Qwen loaded by `qwen-warm.cjs` (item D: the task Natively-qwen-warm, which runs before the flight) is released at the very start of the run.
   - The app's meeting-start `warmQwen` then has to cold-load the model (up to 228 s, spike SP1), which is exactly what the pre-warm exists to avoid.
   - This is not live today: REVIEW-warm-and-qfflight item 5 says the task's next run is N/A. But D is being fixed precisely so that the task can be armed again.
   - Fix (pick one):
     - (a) Release only when ending: give `appStop` a parameter, e.g. `appStop({ releaseQwen: false })` at run.mjs:570, and keep the release for the 'exit' listener and `app:stop`.
     - (b) Record in the qwen-warm task and launcher notes that the pre-warm must not precede `auto`.
   - (a) is about 3 lines and keeps both items' intent.

3. **Low (info): B's start-up "Hello" now loads Qwen (13.5 GB) at every flag-on start with `USE_OLLAMA=true`, even if no meeting follows.**
   `electron/LLMHelper.ts:599-605, 614-619`.
   - Because A also applies, the Hello uses the legs' runner options. A Qwen pinned by the pre-warm therefore is not reloaded, and a later `warmQwen` joins the same runner, so this is what the brief intended.
   - Residual risk: `callOllama` has no timeout and no `num_predict` cap, so a long Hello generation occupies the runner. Only a leg arriving in the first seconds after start-up would queue behind it.
   - No change needed. Mention it in the report as not exercised live.

4. **Low: a second quit DURING the 3 s hold runs the full cleanup and quits at once. The pending `finally` then calls `app.quit()` again.**
   `electron/llm/qwenFallback.ts:247-256`, main.ts:4101.
   - If the process is still alive at that point, before-quit runs the cleanup a second time: `saveActiveMeetingOnQuit`, cropper dispose, `OllamaManager.stop`, and the credential scrub.
   - Most likely the process is already gone, so this is low.
   - Optional fix: in the `.finally`, skip `quit()` when the app is already quitting. For example, pass `() => { if (!appState.isQuitting()) app.quit(); }` from main.ts; the second pass sets `setQuitting(true)` before the timer fires.
   - Related and accepted: `quitReleaseStarted` never resets. If a quit is ever cancelled after the hold, a later quit does not release again.

5. **Low (accepted): the app is fully live during the hold, up to 3 s.**
   The meeting, audio and answers continue. A Qwen leg that starts in that window (breaker OPEN) sends `keep_alive: -1` and can hold or re-load Qwen after the release. This is narrow and acceptable. A one-line note in the comment at qwenFallback.ts:243-246 would record it.

6. **Low: tests can be broken by the shell environment.**
   `electron/LLMHelper.qwenRunnerOptions.test.ts:36` computes `QWEN = qwenFallbackModel({})`, while the code under test reads `process.env`. A shell with `NATIVELY_QWEN_FALLBACK_MODEL` set therefore breaks the A/B tests, and one with `NATIVELY_QWEN_FALLBACK=1` changes the A tests' model pick. Suggested fix: `vi.stubEnv('NATIVELY_QWEN_FALLBACK_MODEL', '')` in `beforeEach`.

7. **Low (process): C1 has no committed test.**
   The calibration was a throwaway script in the scratchpad. That is acceptable for a harness script with import side effects, but the evidence is not durable. Suggest copying `rel.mjs` and its output into `natively-lab\sp\fix-1126\`.

## Not checked here
- Nothing ran against real Ollama or the running app: whether a keep_alive-0 empty request to an unloaded model really loads nothing (the brief asserts it), and Electron's real before-quit and app.quit behaviour.
- I did not run the full suite or tsc. I relied on the report's counts: 195/1 failed, the failure being environmental (no dist-electron); root tsc 0 errors; electron tsc 6 errors.
- I did not run the end-to-end rows of `guard-qf-cal.mjs` (`--main`). The flight launcher's own `set` lines are not calibrated end to end; the existing end-to-end row reads the smoke launcher only.

## Re-review 8cb419a5

Reviewer: Opus (read-only, scoped to F1, F2, F4, F6, F7). Inputs: review-package-r1.diff (94655f40..8cb419a5), followups-report.md "Fix round 1",
the branch worktree, c1-release-cal.mjs + .out.txt, and the lab launchers. I re-ran the 2 touched test files: 17/17 pass.

**VERDICT: READY_WITH_FIXES**: one new problem (N1) breaks every current flight and smoke launcher once this merges. The code fixes are correct.

| Finding | Addressed? | New problem? |
|---|---|---|
| F1 streamWithOllama options | Yes. Both bodies spread `qwenRunnerOptionsFor(this.ollamaModel)` after `temperature`, and the helper adds no temperature key, so 0.2/0.7 are kept. The other Ollama posts (LLMHelper.ts:429/439/495) were already covered; :571 is the llama3.1 safety net. The 3 new tests discriminate: 2 red before the fix (report). | None. |
| F2 opening stop releases Qwen | Yes. `auto()` calls `appStop(false)`. The 'exit' listener `() => appStop()` releases, and wrapping it is correct: a bare `appStop` would get exit code 0 as its argument and turn the release off. `app:stop` (run.mjs:646) calls `appStop()` with no argument, so it releases. interview60.calibrate-detector.mjs:18 runs `app:stop`, so it releases too (gated by the flag). run.mjs has no SIGINT/SIGTERM handlers, and appStop has no other callers. | **Yes: N1 below.** |
| F4 second quit during the hold | Yes. main.ts:4101 still calls `qwenQuitRelease(event, () => app.quit())`, and the fix is inside that helper. The second before-quit hits `quitReleaseStarted`, sets `quitSeenDuringHold`, and returns false. main.ts then runs the cleanup once, and the pending `.finally` skips `quit()`. The normal path also sets the flag, but only after `.finally` has already run, so it changes nothing. No other before-quit listener calls preventDefault (CropperWindowHelper only removes its IPC listeners), so a cancelled second quit is not reachable today. The test discriminates: 1 red before the fix. | None. Cosmetic only: the doc comment at qwenFallback.ts:244-247 does not describe the new skip. |
| F6 test env leak | Yes. `vi.stubEnv` of both names to '' in the file-level beforeEach; `unstubAllEnvs` in afterEach. | None. |
| F7 C1 evidence | Yes. c1-release-cal.mjs and its .out.txt are in fix-1126. The curl result is ok against a local server and failed on a closed port. The source gate passes on the real file and reports BAD on a copy whose opening call is `appStop()`. | None. |

### N1 (new, Medium, blocking the next flight): the `'exit'` listener edit breaks the launchers' harness guard
- Every live launcher refuses to run unless the checkout contains the literal `process.on('exit', appStop)`:
  - the generator bundle-1\smoke\gen-launchers-b1.mjs:80
  - bundle-1\smoke\launch-b1-smoke*.cmd
  - bundle-1\flight\launch-b1-flight*.cmd
  - fix-1125\smoke\launch-qf-smoke.cmd:30
  - fix-1125\smoke\launch-qf-flight.cmd:24
- The guard is `findstr /C:"process.on('exit', appStop)"`. The new text `process.on('exit', () => appStop())` does not contain that literal. After this merges to MAIN, every one of these launchers exits with `/b 6` ("the harness does not stop the app when a run ends"), including the QF flight that F2 is meant to protect.
- Pick one:
  - (a) Keep the literal and make the argument safe against the exit code. Use `function appStop(opts) { ... if (opts?.releaseQwen !== false && ...) }`, call `appStop({ releaseQwen: false })` in auto(), and keep `process.on('exit', appStop)`. A numeric exit code has no `releaseQwen`, so the listener still releases. Then update the regexes in c1-release-cal.mjs.
  - (b) Change the findstr text in gen-launchers-b1.mjs. Then regenerate all the launchers that derive from it: gen-launchers-b1.mjs, then make-launcher-qf.mjs and make-launcher-qf-flight.mjs. Re-run guard-qf-cal.
  - (a) touches no lab launcher.
- Either way, verify it by running the findstr line from a launcher against the branch's run.mjs: it must exit 0.

### Not checked
- Nothing was run against Ollama or Electron. The real before-quit sequence and the real appStop curl were not exercised.
- I did not run the full suite or tsc; I used the report's counts.
- The lab grep for the guard literal hit its time limit. The launchers listed above are the ones it reached, so another launcher that carries the literal may exist.
