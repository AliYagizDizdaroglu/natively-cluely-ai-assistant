# PLAN: Qwen early read (implements er-1205/SPEC.md)

Executed with superpowers:subagent-driven-development (a fresh Sonnet implementer per task, test first; an Opus reviewer per task and a
final Opus review of the whole diff against SPEC.md). Each task: write the test -> watch it FAIL for the stated reason -> implement ->
watch it pass -> run the task's mutation and watch the test go red -> restore -> commit.

## Global constraints (bind every task)
- Base: MAIN `fix/coding-style-suffix-all-gemini` @ **54025643**. Branch **`feat/qwen-early-read`** in its own git worktree:
  `git worktree add -b feat/qwen-early-read <MAIN>\.claude\worktrees\qwen-early-read 54025643`.
  - Never build, commit or test inside MAIN's working tree: peers share it (tooling_build_captures_concurrent_edits, tooling_commit_shared_index).
  - On removal, unlink any node_modules junction FIRST (tooling_worktree_remove_junction).
- Fixed decisions 1-7 (SPEC section 2) are not reopened. Above all: **never abort an early read** except by its own 240 s safety timer, and
  **never read the response body partially**.
- Exactly one body builder (`qwenChatBody`). No second `JSON.stringify` of a Qwen chat body anywhere.
- No prompt text in any log line. Never print or read `.env`, credentials or tokens.
- Never `AbortSignal.any` (it leaks under Electron 33). No new dependency.
- Existing log lines are unchanged byte for byte. The early-read lines use the prefix `[LLMHelper] qwen early-read:`.
- With `NATIVELY_QWEN_FALLBACK=0` nothing new runs or logs.
- The default stays OFF. The flip is a later, separate commit.
- Surgical: every changed line traces to SPEC.md. Unrelated issues are reported, not fixed.
- Paths below are relative to the worktree root `W`. `MAIN` = `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant`.
- Tests run from a temp cwd (tooling_vitest_temp_cwd, session-worktree variant):
  `cd %TEMP% && cmd /c "npx --prefix ""<MAIN>"" vitest run --root ""<W>"" <files>"`. Afterwards remove `<W>\node_modules\.vite\vitest\results.json`
  if it was created as a real folder.
- PowerShell scripts with non-ASCII paths are saved with a BOM (tooling_powershell_bom_nonascii). Backslash/heredoc content goes through
  files, not inline Bash (tooling_bash_escapes).
- Commits end with the session's attribution lines. No push. Merge into MAIN only after the final review, with the user's word
  (superpowers:finishing-a-development-branch); state exactly what rides along.

## Task 0 - setup and baseline (in session, no subagent)
1. Create the worktree and branch (above).
2. Baseline run of the files this plan touches:
   `electron/llm/qwenLocal.test.ts electron/llm/qwenFallback.test.ts electron/llm/qwenFallback.hedge.test.ts electron/llm/qwenBreaker.test.ts electron/llm/qwenDrill.hedge.test.ts electron/llm/qwenFallbackMeeting.test.ts electron/llm/qwenQuitRelease.test.ts electron/llm/qwenShadow.test.ts`.
   Record the pass counts.
3. Baseline full suite from the temp cwd. Record the failing files; the expected ones are `interviewerTurn.replay.test.ts` and
   `interview60.prompts.test.ts` until `dist-electron` exists.
4. Baseline `npx tsc --noEmit` and `npx tsc --noEmit -p electron/tsconfig.json`. Record the 6 known electron errors by file:line.
Verify: the three baselines are written into the run ledger `er-1205\LEDGER.md`.

## Task 1 - the shared builder (`qwenLocal.ts`, `hedgeTestKit.ts`)
Test first (`electron/llm/qwenLocal.test.ts`):
- (a) `qwenChatBody(R)` equals the string
  `JSON.stringify({ model, stream: true, think: false, keep_alive: -1, options: OPTIONS, messages: [...] })`.
  Today's exact bytes and key order.
- (b) `qwenChatBody(R, 1) === qwenChatBody(R).replace('"num_predict":1024', '"num_predict":1')`. The replaced substring occurs exactly once.
- (c) `ollamaChatStream` posts exactly `qwenChatBody(ARGS)`: compare the raw string, via the new `OllamaCall.raw`.
Kit: in `ollamaFetch`, record `raw: typeof init?.body === 'string' ? init.body : undefined` beside `body`. Add `raw` to the type.
Implement: export `QwenChatReq`, `qwenChatBody(r, numPredict = OPTIONS.num_predict)` using `options: { ...OPTIONS, num_predict: numPredict }`.
In `ollamaChatStream`, `body: qwenChatBody(a)`. Nothing else in the file changes.
Mutation: put `num_predict` last (`{ ...OPTIONS }` then assign), or change `keep_alive`; (a) or (b) must go red.
Verify: qwenLocal.test.ts fully green, including the existing structural test "posts the shadow's endpoint...".

## Task 2 - the flag and the startup line (`qwenFallback.ts`)
Test first (`electron/llm/qwenFallback.test.ts`):
- (a) `qwenEarlyReadEnabled`:
  - `{}`, `''`, `'  '`, `'0'`, `' 0 '` -> false.
  - `'1'`, `' 1 '` -> true.
  - `yes|true|2|on|off|false` throw `/NATIVELY_QWEN_EARLY_READ.*"1".*"0"/`.
- (b) `QWEN_EARLY_READ_ENV === 'NATIVELY_QWEN_EARLY_READ'`; `QWEN_EARLY_READ_TIMEOUT_MS === QWEN_WARMUP_TIMEOUT_MS`.
- (c) Startup with the fallback '0':
  - early unset -> exactly `['[Main] qwen fallback: off']`.
  - early `'yes'` -> throws.
- (d) Startup with the fallback on, a third line:
  - `[Main] qwen early read: off (default)` (unset).
  - `on (NATIVELY_QWEN_EARLY_READ=1)`.
  - `off (NATIVELY_QWEN_EARLY_READ=0)`.
  - Update the existing T21 `toEqual` arrays to include the third line. This is the only edit to existing expectations. Say so in the commit.
Implement: next to the other parsers; validate at the top of `describeQwenFallbackAtStartup` before the fallback-off return.
Mutation: treat unset as on. (a) and the default-off line go red.

## Task 3 - the early-read module (`electron/llm/qwenEarlyRead.ts`, new; `electron/llm/qwenEarlyRead.test.ts`, new)
API:
- `qwenEarlyReadSig(r: QwenChatReq): string`: sha256 of `qwenChatBody(r, 1)`, first 12 hex.
- `sendQwenEarlyRead(r: QwenChatReq, round: 'first' | 'redirect', fetchImpl = globalFetch): Promise<void>`.
  - If busy: log `skipped reason=busy` and return.
  - Otherwise set busy and the state `{ sig, state: 'pending' }`, then log `sent sig=<sig> round=<round>`.
  - POST `OLLAMA_CHAT` with headers `{ 'content-type': 'application/json' }` and body `qwenChatBody(r, 1)`, under a private
    AbortController plus a `setTimeout(abort, QWEN_EARLY_READ_TIMEOUT_MS)`.
  - Read the body to the end and parse the NDJSON lines. `ok` = HTTP ok, no error line, a done line seen. Take `promptTok`/`promptMs` from
    the done line.
  - Log `done ms=<n> ok=<b>[ promptTok=.. promptMs=..][ err=<=160 chars>]`, set state done, clear the timer and busy in `finally`.
  - Never throws or rejects.
- `noteQwenEarlyReadSkipped(reason: 'off' | 'images' | 'no-signal' | 'tried')`: logs the line.
- `qwenEarlyReadStatus(sig): 'hit' | 'pending' | 'none'`.
- `resetQwenEarlyReadForTest()`.
- `globalFetch` is looked up at call time (the `qwenFallback.ts` pattern), so `vi.stubGlobal('fetch', ...)` is honoured.
Tests first, using the kit's `ollamaFetch`/`ollamaPlan` and fake timers. Each `it` names its mutation.
- (a) Sends one call, logs `sent` then `done ok=true promptTok=100 promptMs=500`. Status goes pending -> hit.
- (b) Busy: a second call while a `delay: 3000` read runs -> `skipped reason=busy`, one chat call. After it settles, a third call sends.
  Mutation: no busy check.
- (c) Failures: `refused`, `{status:500}`, an error line, a malformed line. Each logs `done ... ok=false err=...`, resolves (no reject),
  clears busy, and the status is `none`. Mutation: busy cleared only on success.
- (d) Safety net: `neverEnds` -> at 239 999 ms the signal is not aborted; at 240 000 ms it is aborted, with `ok=false` and busy cleared.
- (e) Reads to the end: with `pieceGap` between the piece and the done line, the call's signal is never aborted and `done` appears only after the done line.
  Mutation: return after the first piece (cancel the reader).
- (f) No prompt text: no captured line contains the system or user string.
- (g) The sig equals `qwenEarlyReadSig` of the same request and differs when the model, system or user differs.

## Task 4 - wiring into the hedge (`electron/LLMHelper.ts`; `electron/llm/qwenEarlyRead.hedge.test.ts`, new)
Implement (about 8 lines):
- In `streamGeminiWithHedge`, immediately before `const front = start(FRONT)`:
  `if (qwenOn) { try { if (!qwenEarlyReadEnabled()) noteQwenEarlyReadSkipped('off'); else { const g = qwenGate(); if (g) noteQwenEarlyReadSkipped(g); else void sendQwenEarlyRead({ model: qwenFallbackModel(), systemInstruction, userMessage }, round); } } catch (e) { console.warn(\`[LLMHelper] qwen early-read: not started: ${(e as Error)?.message}\`); } }`
- In `startQwen`, right after the existing `qwenNote(\`start ...\`)`:
  `if (qwenEarlyReadEnabled()) { const sig = qwenEarlyReadSig({ model: qwenModel, systemInstruction, userMessage }); console.log(\`[LLMHelper] qwen early-read: leg early=${qwenEarlyReadStatus(sig)} sig=${sig}\`); }`
Test file: copy the harness head of `qwenFallback.hedge.test.ts` (electron + SDK mocks, `hedge()`/`answer()`, ENV save/restore with
`NATIVELY_QWEN_EARLY_READ` added, `resetQwenEarlyReadForTest()` in `beforeEach`). With the flag on, the early read is chat call 0: plan
it first. Tests:
- (a) Default off: front wins at 100 ms -> 0 chat calls and the line `skipped reason=off`. Stall-stall -> exactly 1 chat call (the real
  leg, `num_predict` 1024). Fallback '0' + early '1' -> 0 calls and no line matching `/qwen/`.
- (b) Byte identity in situ: stall-stall with the flag on. Call 0 raw = `qwenChatBody(req, 1)`, call 1 raw = `qwenChatBody(req)`, the
  same URL, and `call1.raw.replace('"num_predict":1024','"num_predict":1') === call0.raw`.
- (c) Never abort (decision 2), each with the read planned `delay: 3000`. After each, `chatCalls()[0].signal.aborted === false` and
  `done ok=true` is logged at 3000 ms:
  - supersede (`h.ctl.abort()` at 500 ms);
  - a front win at 100 ms;
  - a Qwen win (stall-stall);
  - `qwenMeetingEnd()` at 500 ms;
  - the answer cap (`capMs: 1000`).
  Mutation: abort it from `endOnAbort`, or link it to `answerSignal`.
- (d) Busy across answers: hedge 1 with the read `delay: 3000` and a front win; hedge 2 started at 1000 ms -> `skipped reason=busy`, one
  early call total; hedge 3 at 4000 ms -> sent.
- (e) Gates: images -> `skipped reason=images`, 0 calls. No signal (`signal: false`) -> `no-signal`. Tried -> the redirect round after round
  1's Qwen leg started and the round threw: plan the round-1 Gemini legs to error after the 6 s start, Qwen `refused`, so the redirect runs.
  Assert the redirect round's line is `skipped reason=tried` and no second early call.
- (f) Real-leg timing unchanged (decision 4):
  - Run the same stall-stall scenario with the flag off and on, with `NATIVELY_QWEN_START_MS` unset (default 6000) and pinned to 10000.
  - The `qwen leg: start reason=stall round=first model=... at <n>ms` line, the `won by` line and the spoken text are identical between off and on.
  - Breaker-back (open the breaker as `qwenBreaker.test.ts` does) still starts at the trigger (2500).
- (g) `early=`:
  - read `delay: 2900` + stall-stall -> `leg early=hit`;
  - read `delay: 8000` -> `pending`, and the real leg still starts at 6000;
  - read `refused` -> `none`;
  - flag off -> no `leg early=` line.
- (h) No prompt text in any `qwen early-read:` line.
Mutation runs: drop the `qwenGate()` check (e goes red); call `sendQwenEarlyRead` after `start(FRONT)` with an await (f goes red).

## Task 5 - keep the existing hedge tests hermetic
Add `'NATIVELY_QWEN_EARLY_READ'` to the `ENV` arrays of `qwenFallback.hedge.test.ts`, `qwenBreaker.test.ts` and `qwenDrill.hedge.test.ts`
(and any other kit user that plans `ollamaPlan` by index: grep `ollamaPlan.push`).
Calibrate (rule 8):
- Run `qwenFallback.hedge.test.ts` WITHOUT this change and with `NATIVELY_QWEN_EARLY_READ=1` in the shell. Expect red: the plan shifts.
- Then run it with the change: green.
Record both results.

## Task 6 - gates (in session)
1. vitest, touched files: the Task 0 list plus the two new files. All green; counts = baseline + new.
2. The full suite from the temp cwd. No file fails beyond the Task 0 baseline.
3. `npx tsc --noEmit` clean. `npx tsc --noEmit -p electron/tsconfig.json`: exactly the 6 pre-existing errors, none in a touched file.
4. Build: `node scripts/build-electron.js --force` with cwd = W. `absWorkingDir` is present at 54025643 (`grep absWorkingDir scripts/build-electron.js`).
   Then grep `qwen early-read:` and `num_predict` in `W\dist-electron\electron\LLMHelper.js` (or its bundle) and check the timestamp.
5. Clean-up: `git status --ignored` in W. Remove stray results folders.
Verify: quote each command's tail in the ledger.

## Task 7 - final review and integration
1. Opus review of the whole branch diff against SPEC.md (superpowers:requesting-code-review): a hunt for what is MISSING. Run the findings
   through superpowers:receiving-code-review.
2. List every state and which test exercised it:
   - each skip reason;
   - sent/done ok/false;
   - the timeout;
   - busy;
   - hit/pending/none;
   - flag off;
   - fallback off.
3. With the user's word, merge to MAIN using a temp `GIT_INDEX_FILE` (tooling_commit_shared_index). The flag stays OFF, so
   production behaviour changes only by one `skipped reason=off` line per hedge round with the fallback on. State the commit list that rides along.
4. Memory note + AGENDA entry.

## Task 8 - live verification (SPEC section 7; needs MAIN built at the merged commit)
1. V1 drill smoke ON vs OFF: derive the launchers with a `make-launcher-er.mjs` written on the `fix-1125/smoke/make-launcher-qf.mjs` pattern
   (byte-exact except the listed edits). Freeze the bars in `er-1205\PREREG-v1.md` before running. Run each guard chain (guards-only copy)
   before arming. The user must be logged on.
2. V2 b1 smoke with the flag ON. Read with the usual reader plus a small `read-er.mjs`: counts of sent/skipped by reason/done ok,
   `early=` tallies, `ollama ps` after.
3. V3 b1 flight with the flag ON (`gen-launchers-b1.mjs --qwen-early-read 1`; the diff is the pin plus that one line). Then grade it per
   the flight rules, write the pass record + INDEX row, and compare to 12-04.
4. Report side by side: leg first token OFF vs ON (V1), TTFT p90 and graded counts vs 12-04 (V3). Then propose the default-ON flip as its own commit.
