# q4-1210 step 2 PLAN rev2: build DESIGN.md test-first (Sonnet implementer, Opus review)
rev1 = REVIEW-design.md fixes (B3, H1, H2, H4, H6, M4-M6, L2, L6) and the controller's H2/H6 rulings. rev2 = RECHECK-rev1.md fixes (N5, N6,
N7, N8, L-c..L-i) and controller rulings 5-7.

## Night order (N7, controller ruling; same as PREREG rev2)
1. This plan: Tasks 0-8, unit tests, gates, then a fresh Opus code review + test-first fixes (CPU only, no model loaded).
2. PREREG step 1. 3. If step 1 PASSes: Task 10 (the `-lm none` flip), rebuild. 4. The DESIGN smoke. 5. PREREG step 3 runs. 6. Grading.
- **No build, test, tsc or agent work while a step 1 unit or a step 3 run is in its window** (the harness voids the unit if it sees
  node/tsc/vitest/esbuild from WT). The implementer stops at the end of Task 9; nothing from this plan runs after step 1 starts except
  Task 10, between units.
Branch **`feat/local-llama-answer-guard`** off MAIN `fix/coding-style-suffix-all-gemini` @ **54025643**, in its own nested worktree.
Commit per task, explicit paths only (never `git add -A`), no push, no merge, no `git stash`, no `npm install`. Never read/print .env.
Every task: write the test, run it and SEE it fail for the right reason, implement, run it green, run the task's suite, commit.

## Conventions
- WT = `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\.claude\worktrees\whole-turn\.claude\wt-llama`;
  MAIN = `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant` (read only: never its working tree or index).
- Tests, from a temp cwd (diag logs land there):
  `cd %TEMP% && cmd /c "npx --prefix ""<MAIN>"" vitest run --root ""<WT>"" <files>"` (module resolution walks up into MAIN's node_modules).
  Delete `<WT>\node_modules\.vite` afterwards ONLY if `<WT>\node_modules` is a real folder; if it is a junction, leave it (it is MAIN's cache).
- Type gates, cwd = WT (N8, ruling 7: never `npx tsc`, which resolves the unrelated registry stub from WT):
  `node "<MAIN>\node_modules\typescript\bin\tsc" --noEmit -p .` AND `node "<MAIN>\node_modules\typescript\bin\tsc" --noEmit -p
  electron/tsconfig.json`. electron/ carries 6 pre-existing errors (recorded by Task 0); "clean" = the same 6 and none in a touched file.
- Build, cwd = WT (build-cwd trap): `node scripts/build-electron.js --force`.
- Flags follow qwenFallback.ts: a pure `xxxEnabled(env = process.env)` that throws on junk; constants carry their provenance.
- **`hedgeBaseline.test.ts` and its fixture are never edited or re-recorded** (`HEDGE_BASELINE_RECORD` is never set). If it fails, the
  both-flags-off path is not byte-identical: fix the code, not the baseline.

## Task 0 (controller): nested worktree + baseline
- From this session's worktree: `git -C "<MAIN>\.claude\worktrees\whole-turn" worktree add -b feat/local-llama-answer-guard
  "<WT>" 54025643` (as wt-d1..d3 were made). No junction is needed. If one is ever created, removal order is fixed:
  `cmd /c rmdir "<WT>\node_modules"` (removes the link only) BEFORE `git worktree remove`; never `Remove-Item -Recurse` on WT (PowerShell
  5.1 follows junctions into MAIN).
- Baseline in WT: build; run `qwenFallback.test.ts qwenFallback.hedge.test.ts qwenFallbackMeeting.test.ts qwenLocal.test.ts
  qwenQuitRelease.test.ts main.qwenWiring.test.ts faultDrill.geminiFail.test.ts hedgeBaseline.test.ts` + the full suite; both tsc. Record
  pass/fail counts and the 6 electron errors in `q4-1210/BUILD-LOG.md`.

## Task 1: guard flag + `classifyHead` (answerGuard.ts, pure)
- Test `electron/llm/answerGuard.test.ts`: `answerGuardEnabled` unset/''/'1' true, '0' false, 'yes' throws; `describeAnswerGuardAtStartup`
  lines; the flag is read per call (a test flips `process.env` between two calls and sees both values, L-d); `classifyHead` table: 11 trip
  shapes (meta_subject x8 incl. `The user, in this follow-up, asks`, meta_thinking x2, error_object x2 incl. a ```` ```json ```` fence),
  the accepted false trip `The user table needs an index` -> meta_subject (L-f), 10 clean near-misses -> null, leading markdown stripped.
- Implement with the regexes copied verbatim from DESIGN; no import of electron, diagLog or any module that imports them.
- vitest.setup.ts: `process.env.NATIVELY_ANSWER_GUARD = '0'; delete process.env.NATIVELY_LOCAL_LLAMA;` (comment: existing suites run with
  both off; new tests opt in); extend the real-fetch backstop (today :11434 only) to :8091 and :8092 (L-h).
- Verify: green; commit `feat(guard): flag and head classifier for planning and error-object answers`.

## Task 2: `guardAnswerHead` stream stage
- Tests (same file): (a) clean `["Sure, ", "a hash..."]` yields on chunk 1, unchanged; (b) `["The", " cache"]` yields on chunk 2; (c)
  one-char chunks: first yield on the first char that rules out every trigger; (d) `The user table stores...` held to `.` then released
  whole; (e) trigger head without a sentence end releases at 160; (f) retry-mode trip throws `AnswerGuardTrip{kind, retry: true}`, nothing
  yielded; (g) strip, meta: paragraph 1 dropped, paragraph 2 streamed; (h) strip, 4 meta paragraphs -> `retry: false`; (i) strip,
  error_object -> `retry: false`; (j) stream end while holding; (k) `onDecision({action, kind, heldChars, heldMs})` exactly once.
- Verify: green; build; `node -e "require('<WT>/dist-electron/electron/llm/answerGuard.js')"` loads in plain node (M6; step 3 needs it);
  commit `feat(guard): hold only a trigger head; retry, strip or refuse on a trip`.

## Task 3: wire the guard into WhatToAnswerLLM
- Test `electron/llm/WhatToAnswerLLM.guard.test.ts` (fake-LLMHelper setup of `WhatToAnswerLLM.answeringModel.test.ts`), guard ON:
  (1) meta head -> exactly one redirect; delivered text = the retry's; (2) retry meta in two paragraphs -> strip, no third call; (3) retry =
  error object -> `NO_ANSWER_SENTINEL` + `answer guard: error_object`; (4) `__model_source:qwen-local (hedge)__` + meta -> `qwenTried` lacks the
  signal when the redirect starts; (3b, L-e) the final-trip output equals exactly
  `${NO_ANSWER_SENTINEL}answer guard: error_object — ask again]` (an `AnswerGuardTrip` branch in the catch, not the generic text);
  (3c, L-e) a trip after `ANSWER_RESTART` (`shown` = true) strips, and a final there appends that text after the partial answer;
  (5) clean Gemini -> no redirect, chunks and first-token tick identical to guard OFF; (6) one
  `[Answer] guard:` line per answer, no answer text, logged after the cues line; (7) H1: primary meta without a cue block, retry with a
  2-cue block -> onCues called once with the 2 cues; primary with a cue block + meta prose -> its cues never reach onCues; (8) M5 fake clock:
  Gemini stalls, local at 6 s trips, redirect, local again -> ends in an answer or the cap wording, never a hang; (9) guard '0' -> output
  and log lines identical to today.
- New `electron/llm/hedgeBaseline.guardOn.test.ts`: the 10 hedgeBaseline scenarios with `NATIVELY_ANSWER_GUARD='1'`: same delivered text,
  plus exactly one guard line each (assert by diff against the f5179279 fixture, read-only).
- Implement: flag check; stage after `stripCueBlock`; cue buffer (forward on pass, discard on trip); per-call state; `shown` from the
  tapFirstToken callback; final-trip rethrow in `withVerbalFallback`; qwenTried delete. L6: grep `electron/test/golden/*.mjs` and the
  metrics/flight parsers for `[Answer]` line adjacency; list each checked parser in BUILD-LOG.md, fix only if one breaks (test first).
- Verify: green + `hedgeBaseline.test.ts` UNCHANGED and green + existing WhatToAnswerLLM*.test.ts; commit
  `feat(guard): every verbal answer passes the head guard; one retry via the redirect`.

## Task 4: harness-only guard drill
- Test `electron/services/faultDrill.guard.test.ts`: `NATIVELY_DRILL_GUARD="meta@3"`, `meta2@2`, `error@4` parse; refused with reason
  packaged / not-harness / parse; consume returns the injection once for that ordinal; WhatToAnswerLLM test: the prefix arrives at the
  guard's INPUT (a stream headed by `__model_source:...(hedge)__` and a `__CUES__` block keeps both handled: sentinel not in prose, cues
  reported, prefix tripped).
- Implement in faultDrill.ts; arm in main.ts beside the Gemini-fail drill; extend main.qwenWiring.test.ts (source-text pin).
- Verify: green; commit `test(guard): harness-only drills meta, meta2 and error at the guard input`.

## Task 5: `llamaChatStream` (llamaLocal.ts)
- Test `electron/llm/llamaLocal.test.ts`, injected fetch with SSE bodies: body pins (url `:8092/v1/chat/completions`, `stream`,
  `chat_template_kwargs {enable_thinking:false, reasoning_effort:'off'}`, temperature 0.7, top_p 0.8, top_k 20, presence_penalty 1.5, min_p 0,
  repeat_penalty 1.0, max_tokens 1024, cache_prompt true, two messages); pieces in order; empty deltas skipped; `reasoning_content` never
  yielded; `[DONE]`; timings -> onDone; server error line throws; malformed throws; 8,333 ms -> QwenDeadlineError; 60 s ->
  QwenTotalTimeoutError (fake timers); aborted in finally on `.return()` and on the parent signal.
- Implement mirroring qwenLocal.ts (reuse its errors and constants; never AbortSignal.any).
- Verify: green; commit `feat(llama): the local leg's streamed chat against llama-server`.

## Task 6: llama flag, config, args, startup lines (llamaServer.ts part 1)
- Test `electron/llm/llamaServer.test.ts` "config": `localLlamaEnabled` unset/''/'0' false, '1' true, 'yes' throws; ON with
  `NATIVELY_QWEN_FALLBACK=0` throws at describe time; defaults from an injected homedir; env overrides; port 8092; `llamaArgs()` exact
  array for `LLAMA_LOAD_MODE_NONE` false and true; startup lines off / on / UNAVAILABLE missing exe|model; pid file path
  `<home>\.natively\llama-server.pid`.
- Implement. `LLAMA_LOAD_MODE_NONE` = the controller's value from PREREG step 1 (PASS -> true); until then **false**, comment citing q4-1209
  REPORT and q4-1210 PREREG step 1.
- Verify: green; commit `feat(llama): flag, config and the q4-1209 command line`.

## Task 7: server lifecycle (llamaServer.ts part 2)
- Tests "lifecycle", injected spawn/fetch/clock/kill/fs/netstat: `spawned`; health 503 x3 then 200 -> `ready`; warm-up (system ===
  VERBAL_WHAT_TO_ANSWER_PROMPT, max_tokens 16, same sampling) -> `warm ok`; health cap 240 s -> down; child exit during load -> down +
  `exited code`; spawn `'error'` ENOENT -> `spawn error`, down, no throw (L2); port listener with our cmdline -> killed (`stale killed`), a
  foreign one -> UNAVAILABLE, not killed (H4); N6: the command line is read through `powershell -NoProfile -Command "(Get-CimInstance
  Win32_Process -Filter 'ProcessId=<n>').CommandLine"` (injected runner, async, 10 s timeout); a failed or timed-out lookup = foreign, not
  killed; startup cleanup with the flag OFF and no pid file spawns NO child process; pid-file pid with our cmdline -> killed; stop during
  warm-up aborts and kills; stop deletes the pid file; `killSync()`; second start while running = no-op; N5: the watchdog is spawned as
  `spawn(process.execPath, ['-e', src, electronPid, serverPid], {env: {..., ELECTRON_RUN_AS_NODE: '1'}, detached: true, windowsHide: true,
  stdio: 'ignore'})` + `unref()`, its spawn `'error'` is handled (`watchdog spawn error`), and `src` re-checks that the server pid's image is
  llama-server.exe before `taskkill` (unit-test the extracted check function); `llamaState()` exposed.
- Implement (win32: `taskkill /PID <pid> /T /F`; spawn `windowsHide: true`; log `<home>\.natively\llama-server.log`).
- Verify: green; commit `feat(llama): meeting-scoped llama-server with health, warm-up, stale cleanup and a watchdog`.

## Task 8: wire it (qwenFallback.ts, LLMHelper.ts, main.ts)
- Tests: qwenFallbackMeeting — llama ON: start calls the llama start with NO Ollama request; end stops; quit kills and `qwenQuitRelease`
  returns false; OFF: existing expectations unchanged. qwenFallback.hedge — llama ON + ready: leg uses llamaChatStream, logs the gguf basename;
  not ready -> `skipped reason=llama-loading`; **B3:** breaker OPEN + loading -> back = 3.1-lite with `skipped reason=llama-loading
  want=breaker-back`; state flips to down between entry and back start -> 3.1 back, `backIsQwen` false, the line `verbal hedge: back declined late reason=llama-down
  back=gemini-3.1-flash-lite` (L-c), no TypeError.
  main.qwenWiring — two startup lines, startup stale cleanup, `process.on('exit')` kill, each present once.
- Implement: `qwenGate` llama states; 3799 `startQwen('breaker-back') ?? start(BACK)`; `startQwen` client choice; meeting/quit branches;
  main.ts lines.
- Verify: green; commit `feat(llama): the fallback leg runs on llama-server when NATIVELY_LOCAL_LLAMA=1`.

## Task 9: gates and hand-off (implementer), then review and smoke (controller)
- Implementer: full suite vs the Task 0 baseline (no new failures; hedgeBaseline.test.ts byte-unchanged: `git diff 54025643 -- electron/llm/
  hedgeBaseline.test.ts electron/llm/hedgeBaseline.f5179279.json` empty); both tsc; build; the plain-node require of answerGuard.js;
  `git log --oneline 54025643..HEAD` and `git diff --stat 54025643..HEAD` into BUILD-LOG.md; every state of each new unit with the test that
  exercises it; what was NOT exercised.
- Controller: fresh Opus code review against DESIGN + BRIEF (what is missing); fixes test-first; then PREREG step 1; then (Task 10 if PASS) the DESIGN smoke (8 observations,
  quoted). Lab (L-g): `q4-1210/cal-guard-built.cjs` = cal-guard.cjs with its PATTERNS replaced by `require(<WT>/dist-electron/electron/
  llm/answerGuard.js).classifyHead`; calibrate it first on one known id (g2-full1 S1Q08 -> error_object) and one clean id, then the full
  run must give 11 of 11 and 0 of 6,218 before step 3 uses the module.

## Task 10 (after step 1, only on PASS; L-i): flip `LLAMA_LOAD_MODE_NONE`
- Test first: llamaServer.test.ts expects `-lm none` in `llamaArgs()` -> fails; set the constant true, comment citing the step 1 result file;
  green; rebuild; both tsc; commit `feat(llama): ship -lm none after q4-1210 step 1 PASS`. Runs between step 1 and the smoke, never during a
  measurement unit. FAIL/INCONCLUSIVE: no commit; the constant stays false.
- Never: push, merge, touch MAIN's tree or index, `npm install`, `Remove-Item -Recurse` on WT.

## Review response (REVIEW-design.md)
Adopted: B3 (Task 8), H1 (Task 3 #7), H2 (Tasks 1, 3, 9; baseline frozen), H4 (Task 7), H6 (Task 0, controller layout), M4 (Task 4), M5
(Task 3 #8), M6 (Tasks 1-2), L2 (Task 7), L6 (Task 3). Rejected: none.

rev2 (RECHECK-rev1.md): N5 + N6 (Task 7, ruling 5), N7 (night order, ruling 6), N8 (tsc via MAIN's typescript, ruling 7), L-c (Task 8),
L-d + L-f + L-h (Task 1), L-e (Task 3), L-g (Task 9), L-i (Task 10). Rejected: none.
