# PLAN: Qwen early read (implements er-1205/SPEC.md r3) - revision 3

r1 and r2 are kept as PLAN.r1.md and PLAN.r2.md. The plan is executed with superpowers:subagent-driven-development: a fresh Sonnet
implementer per task, test first; an Opus reviewer per task; and a final Opus review of the whole diff against SPEC.md.

Every task follows the same loop:
1. write the test;
2. watch it FAIL for the stated reason;
3. implement;
4. watch it pass;
5. run the task's mutation and watch the test go red;
6. restore;
7. commit.

## Revision 3 changes

| Item (RECHECK.md) | Change in this plan |
|---|---|
| 1 The `both@` rows cannot measure the edge-1 residual | Task 8 V1: the `both@` rows are a no-regression check (expected: `round-failed`, then `tried`, no read, ON ~ OFF). The residual is listed as UNMEASURED in the report. |
| 2 The TDZ mutation names the wrong failure | Task 4: "read `back.settled` in `fire`" turns **4(b)** red. There is no chat call at 1000, and a `qwen early-read: not started:` warn line appears. The try catches it, so nothing crashes. |
| 3 The kit cannot express the planned tests | New **Task 1b**, test first, in `hedgeTestKit.ts` + new `hedgeTestKit.test.ts`. `sdkCallTimes` (the fake time of each SDK call); the Ollama step field `rawLines` (verbatim lines without closing, so an error line can be followed by more lines, and a malformed line can be sent). Task 3(c) and 4(h) use them. The signal is read from `chatCalls()[i].signal`, because the kit stub is still the fetch. |
| 4 Wrong absolute times | 4(g) `round-failed`: the round ends at ~600. 4(k) k2: round 1 ends at 3000, the redirect t0 is 3000, its read goes out at 4000, its leg starts at 6000. |
| 5 The V1 bar is not mechanical | Task 4: the `leg` line is always written with the fallback on (`early=off sig=` when the flag is off), so legs match by sig in both arms. Task 8: `read-er.mjs` implements SPEC 7's matching, population, nearest-rank p90 and outcomes (second VOID / B2 FAIL -> report, no flip, no re-run). It is calibrated on synthetic logs first. |
| 6 The warm-up failed (ruling) | Task 2: `qwenWarmOk()` and its tests. Task 4(g): the `warm-failed` skip and its test. Task 8 P3: variant (d), a read on an UNLOADED model. The model evicted mid-meeting is in SPEC 8 (NOT covered). |
| 7a The "Qwen win" case | 4(c): the Qwen win is breaker-back. The breaker is forced OPEN the `qwenBreaker.test.ts` way, and Qwen wins at 2500 while the read runs. |
| 7b Edge 10 wording | Task 0 baseline plus Task 6: the existing tests' assertions are unchanged. They may log extra `skipped reason=off`/`ended`/`early=off` lines. |

## Revision 2 changes

| Finding (REVIEW.md) | Change in this plan |
|---|---|
| F1 (ruling: send at t0 + 1 s, `round-failed`, a knowledge-mode test) | Task 2 adds `QWEN_EARLY_READ_DELAY_MS`. Task 4 arms a 1 s timer with fire-time checks and the `roundOutcome` variable. Task 4(k) is the WhatToAnswerLLM knowledge-mode byte test. |
| F2 (hit = `promptMs` <= 600) | Task 3 logs `promptMs` on `done`. Task 8's V1 bars and readers use the leg's `promptMs` <= 600. No test or reader treats `promptTok` as the hit signal. |
| F3 (`warming`, `ended`, probe) | Task 2 adds `qwenMeetingOpen()` and `qwenWarming()`, with tests in `qwenFallbackMeeting.test.ts`. Task 4(g) covers the skips. The timeout goes back to 60 s. Task 8 adds probe P3. |
| F4 (`superseded`; count the skips) | Task 4(g) adds `superseded`. Task 8's V2/V3 readers count `busy` and `superseded` and attribute `early=none`. |
| F5 (the await mutation survives) | Task 4(h) compares the `back started` line, a front win at 100 ms, and SDK call 0 at time 0. |
| F6 (start pin 10000) | Task 4's harness deletes the pin. |
| F7 (two hedges reset the kit) | Task 4(e) uses a two-answer starter without a reset in between. Unit busy is in Task 3(b). |
| F8 (read to the end on failures) | Task 3(c) asserts `signal.aborted === false` on every failure path, and draining continues after error or malformed lines. |
| F9 (hermeticity in vitest.setup.ts) | Task 5 edits `vitest.setup.ts` and the `hedgeBaseline` regex. The per-file ENV edits are gone. |
| F10 (flag read once) | Task 4: `earlyOn` is read once at entry inside a try, and reused by the timer and `startQwen`. |
| F11 (verification design) | Task 8: V1 drill smoke with >= 18 stall answers per arm (>= 15 counted) and the frozen bars B1/B2 from SPEC 7; V2 safety reads only; V3 descriptive only; the flip rests on V1 + V2 + P3. |

## Global constraints (bind every task)
- **Base and workspace**
  - Base: MAIN `fix/coding-style-suffix-all-gemini` @ **54025643**. Branch **`feat/qwen-early-read`** in its own worktree:
    `git worktree add -b feat/qwen-early-read <MAIN>\.claude\worktrees\qwen-early-read 54025643`.
  - Never build, commit or test in MAIN's tree: peers share it.
  - On removal, unlink any node_modules junction FIRST.
- **Fixed decisions**
  - Decisions 1-7 and the rulings on F1-F11 and RECHECK 1-7 (SPEC r3) are not reopened.
  - **Never abort an early read** except by its own 60 s timer. **Never read a body partially**, on any path.
  - The read is sent **only from the 1 s timer**, never at t0. The delay is a constant, not an env variable.
  - The default stays OFF.
- **Code rules**
  - Exactly one body builder (`qwenChatBody`).
  - No prompt text in logs. Never print or read `.env`, credentials or tokens.
  - Never `AbortSignal.any`. No new dependency.
  - Existing log lines are unchanged byte for byte. The new lines use the prefix `[LLMHelper] qwen early-read:`.
  - With `NATIVELY_QWEN_FALLBACK=0` nothing new runs or logs.
  - Surgical: every changed line traces to SPEC r3.
- **Running tests**
  - `W` = the worktree root; `MAIN` = `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant`.
  - Tests run from a temp cwd: `cd %TEMP% && cmd /c "npx --prefix ""<MAIN>"" vitest run --root ""<W>"" <files>"`.
  - Remove a stray `<W>\node_modules\.vite\vitest\results.json` folder afterwards.
- **Scripts**
  - PowerShell scripts on non-ASCII paths are saved with a BOM.
  - Backslash or heredoc content goes into files, not inline Bash.
- **Commits**
  - Commits end with the session's attribution lines. No push.
  - Merge into MAIN only after the final review and the user's word, with the list of what rides along.

## Task 0 - setup and baseline (in session)
1. Create the worktree and the branch.
2. Baseline the touched test files:
   - `qwenLocal`, `qwenFallback`, `qwenFallback.hedge`, `qwenBreaker`, `qwenDrill.hedge`, `qwenFallbackMeeting`, `qwenQuitRelease`, `qwenShadow`;
   - `hedgeBaseline`;
   - `LLMHelper.knowledgeBudget`;
   - every other file importing `hedgeTestKit` (grep).
3. Run the full suite from the temp cwd and record the failing files.
4. Run both tsc commands and record the 6 electron errors (file:line).

Verify: all of it is recorded in `er-1205\LEDGER.md`.

## Task 1 - the shared builder (`qwenLocal.ts`)
Tests first, in `qwenLocal.test.ts`:
- (a) `qwenChatBody(R)` returns today's exact string and key order.
- (b) `qwenChatBody(R,1) === qwenChatBody(R).replace('"num_predict":1024','"num_predict":1')`, and the substring occurs once.
- (c) `ollamaChatStream` posts exactly `qwenChatBody(ARGS)`, checked on `OllamaCall.raw` (from Task 1b; run 1b first).

Implement: `QwenChatReq`, `qwenChatBody(r, numPredict = OPTIONS.num_predict)` with `{ ...OPTIONS, num_predict: numPredict }`.
`ollamaChatStream` uses it. Nothing else changes.

Mutation: move `num_predict` last, or change `keep_alive` -> (a) or (b) goes red. The existing structural test stays green.

## Task 1b - test-kit additions (`electron/llm/hedgeTestKit.ts`; new `electron/llm/hedgeTestKit.test.ts`) - run BEFORE Task 1
Tests first, in `hedgeTestKit.test.ts` (fake timers):
- (a) `raw`: `ollamaFetch(url, { body: '{"a":1}' })` records `raw === '{"a":1}'` beside the parsed `body`.
- (b) `sdkCallTimes`:
  - after `vi.setSystemTime(T)`, a call to the SDK mock's `generateContentStream`, then `advanceTimersByTime(250)` and a second call,
    gives `sdkCallTimes` = [T, T+250];
  - `resetSdk()` empties it.
- (c) `rawLines`: a step `{ pieces: ['a'], rawLines: ['{"error":"boom"}', 'not json', '{"message":{"content":"b"}}'], pieceGap: 10 }`.
  - The response body read as text is exactly the `a` piece line, then the three raw lines verbatim (each + `\n`), then the done line, in that order.
  - The stream closes only after the done line.
- (d) Back-compat: the existing `error` step still closes right after its error line. `qwenLocal.test.ts`'s failure tests stay green.

Implement:
- `raw` on `OllamaCall`.
- `export const sdkCallTimes: number[]`, pushed with `Date.now()` at the top of `generateContentStream`, and cleared in `resetSdk`.
- `rawLines?: string[]` on the Ollama step type. It is enqueued after the pieces (with `pieceGap` between lines) and before the done line,
  with no close.

Mutation: push the time after the first `await` in the SDK mock -> (b) goes red when the step has a `delay`. Add a delayed step to (b).

## Task 2 - flag, constants, meeting state, startup (`qwenFallback.ts`)
Tests first, in `qwenFallback.test.ts`:
- (a) `qwenEarlyReadEnabled`:
  - unset, `''`, `'  '`, `'0'`, `' 0 '` -> false;
  - `'1'`, `' 1 '` -> true;
  - `yes|true|2|on|off|false` throw `/NATIVELY_QWEN_EARLY_READ.*"1".*"0"/`.
- (b) The constants:
  - `QWEN_EARLY_READ_DELAY_MS === 1000`, with a provenance comment per SPEC 2.1;
  - `QWEN_EARLY_READ_TIMEOUT_MS === QWEN_TOTAL_MS`;
  - no env variable moves either. A test sets a bogus `NATIVELY_QWEN_EARLY_READ_DELAY_MS` and the value stays 1000.
- (c) The startup lines:
  - fallback `'0'`: exactly `['[Main] qwen fallback: off']`, and a junk early flag throws;
  - fallback on: the third line in its 3 spellings;
  - update the existing T21 `toEqual` arrays. This is the only edit to existing expectations, and the commit says so.

Tests first, in `qwenFallbackMeeting.test.ts`:
- (d) `qwenMeetingOpen()`:
  - false before any start;
  - true after `qwenMeetingStart()`;
  - false after `qwenMeetingEnd()`;
  - false after `qwenQuitRelease`.
- (e) `qwenWarming()`:
  - true while the warm-up's `/api/generate` is pending;
  - false after it resolves, after it fails, and after `qwenMeetingEnd` aborts it.
- (f) `qwenWarmOk()` (ruling on RECHECK 6):
  - false before any start;
  - false while the warm-up is pending;
  - true after `qwen warm: ok`;
  - false after a warm-up that answers 500, is refused, or is aborted by `qwenMeetingEnd`;
  - false again after `qwenMeetingEnd`;
  - a NEW meeting first resets it to false, then to true on its own success.
  - Mutation: set it true when the warm-up is sent -> red.

Implement next to the existing parsers and the warm-up code. The state is set inside `qwenMeetingStart`, `warmQwen` and `qwenMeetingEnd`,
so with the fallback `'0'` nothing changes.

Mutation: never reset the open flag on end -> (d) goes red.

## Task 3 - the early-read module (new `qwenEarlyRead.ts` + `qwenEarlyRead.test.ts`)
API:
- `qwenEarlyReadSig(r)`.
- `sendQwenEarlyRead(r, round, sinceMs, fetchImpl = globalFetch): Promise<void>`. In order:
  1. If busy: `skipped reason=busy`, and return.
  2. Set busy and the state `{ sig, pending }`.
  3. Log `sent sig= round= at <sinceMs>ms`.
  4. POST `qwenChatBody(r, 1)`. The only abort is the private 60 s timer.
  5. Drain the body to its end. Every line is parsed in a try: an error or malformed line sets ok=false and draining continues. A non-200 does `await res.text()`.
  6. Log `done ms= ok=[ promptTok= promptMs=][ err=]`.
  7. In `finally`: clear the timer and busy, and set the state.
  - It never throws or rejects.
- `noteQwenEarlyReadSkipped(reason)`.
- `qwenEarlyReadStatus(sig)`.
- `resetQwenEarlyReadForTest()`.

Tests first, each with its mutation:
- (a) A success logs `sent` then `done ok=true promptTok=100 promptMs=500`, and the status goes pending -> hit.
- (b) Unit busy: a second call during a `delay: 3000` read is skipped, and a third call after it sends. Mutation: no busy check.
- (c) Failures (F8): refused; `{status:500}`; `rawLines: ['{"error":"boom"}', '{"message":{"content":"x"}}']` with `pieceGap: 100`;
  `rawLines: ['not json', '{"message":{"content":"x"}}']` with `pieceGap: 100`.
  - Each: `ok=false`; resolves; busy cleared; status `none`.
  - `chatCalls()[0].signal.aborted === false` for all but refused.
  - For the two `rawLines` cases, `done` is logged only at/after the done line's fake time.
  - Mutation: `throw` inside the loop plus `abort()` in `finally` (a copy of `ollamaChatStream`).
- (d) Timeout: `neverEnds` is not aborted at 59,999 ms, is aborted at 60,000 ms, logs `ok=false`, and clears busy.
- (e) No prompt text in any line.
- (f) The sig changes with the model, the system string and the user string.

## Task 4 - hedge wiring (`LLMHelper.ts`; new `qwenEarlyRead.hedge.test.ts`)
Implement:
- At hedge entry, after the shadow blocks:
  - `let earlyOn = false; if (qwenOn) { try { earlyOn = qwenEarlyReadEnabled(); } catch (e) { warn 'qwen early-read: not started: ...' } }`.
  - Then, if `qwenOn`:
    - not `earlyOn` -> `skipped reason=off`;
    - else if `qwenGate()` is `images` or `no-signal` -> skip with that reason;
    - else `setTimeout(fire, Math.max(0, QWEN_EARLY_READ_DELAY_MS - since()))`, never cleared.
  - `fire` checks, in SPEC 2.1 order:
    1. `answerSignal.aborted` -> `superseded`;
    2. `roundOutcome === 'won'` -> `won`;
    3. `roundOutcome === 'failed'` -> `round-failed`;
    4. `qwenGate()` = `tried` -> `tried`;
    5. `!qwenMeetingOpen()` -> `ended`;
    6. `qwenWarming()` -> `warming`;
    7. `!qwenWarmOk()` -> `warm-failed`.
    - Otherwise `void sendQwenEarlyRead({ model: qwenFallbackModel(), systemInstruction, userMessage }, round, since())`, which handles `busy` itself.
  - The whole `fire` body is in a try that warns `qwen early-read: not started: <msg>` and never throws (it runs in a timer).
- `let roundOutcome = 'running'`, declared before the timer is armed.
  - Set it to `'won'` at the front's first-token win and at the race's winner.
  - Set it to `'failed'` at `if (!winner)`, before its throw or return.
  - The timer never reads `front` or `back`: `back` is a later `const`, so reading it at 1 s would throw a TDZ ReferenceError.
  - Mutation (RECHECK 2): read `back.settled` in `fire`. The try catches the ReferenceError, so the red test is **4(b)**: no chat call at
    1000, and a `qwen early-read: not started:` warn line appears.
- In `startQwen`, after the existing start line, whenever `qwenOn` (RECHECK 5, SPEC 2.5):
  - `const sig = qwenEarlyReadSig({ model: qwenModel, systemInstruction, userMessage });`
  - `console.log(\`[LLMHelper] qwen early-read: leg early=${earlyOn ? qwenEarlyReadStatus(sig) : 'off'} sig=${sig}\`)`.
  - It reads the entry-time `earlyOn` and never calls the parser in a timer (F10).

Harness: copy the head of `qwenFallback.hedge.test.ts`, then:
- add `NATIVELY_QWEN_EARLY_READ` to ENV;
- **delete `NATIVELY_QWEN_START_MS`** (F6);
- in `beforeEach`: `resetQwenEarlyReadForTest()`, then `await qwenMeetingStart()` and `await vi.advanceTimersByTimeAsync(0)`, then assert
  `qwenWarmOk()`. `qwenMeetingEnd` goes in `afterEach`.

Plan the read as the first chat call whenever the flag is on.

Tests:
- (a) Default off:
  - a front win -> 0 chat calls and `skipped reason=off`;
  - stall-stall -> exactly 1 chat call (`num_predict` 1024), plus `leg early=off sig=<S>`;
  - fallback `'0'` + early `'1'` -> 0 calls and no `/qwen/` line.
- (b) Byte identity in situ (stall-stall, flag on):
  - call 0 is sent at fake time 1000, and its raw body is `qwenChatBody(req, 1)`;
  - call 1 (at 6000) is `qwenChatBody(req)`;
  - same URL;
  - the replace relation holds;
  - no `not started:` line.
- (c) Never abort: the read is planned `delay: 3000`. For each case, the read's signal is never aborted and `done ok=true` appears at 4000:
  - supersede at 1500;
  - front win at 1200;
  - **Qwen win via breaker-back** (RECHECK 7a): force the breaker OPEN the `qwenBreaker.test.ts` way (N counted 3.1 failures, then
    entry), so `backIsQwen`. Qwen is chat call 1 at the 2500 trigger with `pieces`, and it wins at 2500;
  - `qwenMeetingEnd()` at 1500;
  - cap 2000.
  - Mutation: link the read to `answerSignal`, or abort it in `endOnAbort`.
- (d) `early=`:
  - `delay: 2900` -> `hit`;
  - `delay: 8000` -> `pending`, with the leg still at 6000;
  - `refused` -> `none`;
  - flag off -> `early=off`, with the same sig the ON run logs.
- (e) Two-answer busy (F7): a local starter pushes both answers' SDK and Ollama plans once and starts answer 2 without `resetSdk`/`resetOllama`.
  - Answer 1 stalls; its read is sent at 1000 with `delay: 3000`.
  - `ctl1.abort()` at 1500, and answer 2 starts.
  - Answer 2's timer fires at 2500 -> `skipped reason=busy`.
  - Exactly one early chat call.
- (f) Entry skips: `images`, `no-signal`, each with 0 chat calls and no timer (`vi.getTimerCount()` unchanged by the early read).
- (g) Fire-time skips, each with 0 early chat calls:
  - `superseded` (abort at 500);
  - `won` (front token at 100);
  - `round-failed` (both legs `{delay: 300, failWith}`, `hedge()` level: the front fails at 300, the back at **~600**, so the round ends before 1000);
  - `tried` (via `answer()`: round-1 legs `{delay:300, failWith}` end round 1 at ~600; the redirect round's legs fail at once, so
    both-failed starts Qwen at ~600, before the redirect's own 1000-ms timer, at ~1600);
  - `ended` (`qwenMeetingEnd()` before the answer);
  - `warming` (a fresh `qwenMeetingStart()` whose `/api/generate` is held by a custom fetch);
  - `warm-failed` (a meeting whose warm-up `/api/generate` answers 500: two answers both skip; then a new meeting with a good warm-up sends);
  - Mutation: drop one check -> its test goes red.
- (h) Timing unchanged (F5): run flag off vs on and compare the lines exactly.
  - Stall-stall with start unset (6000) and with `NATIVELY_QWEN_START_MS=10000`: `back started at 2500ms reason=trigger`, the leg start
    line, `won by`, and the spoken text.
  - Front win at 100 ms: `won by <FRONT> at 100ms`, and `sdkCallTimes[0]` equals the answer's start time (Task 1b).
  - Breaker-back starts at 2500.
  - Mutation: `await` the read before `start(FRONT)` -> red.
- (i) No prompt text.
- (k) **Knowledge mode, WhatToAnswerLLM level (ruling F1):** `new WhatToAnswerLLM(helper)`, where `helper.setKnowledgeOrchestrator(fake)`
  returns injection, identityHeader and contextBlock as in `LLMHelper.knowledgeBudget.test.ts`.
  - k1, round-1 stall-stall:
    - call 0 (the read at 1000) and call 1 (the leg at 6000) satisfy the replace relation;
    - call 1's user content contains `CONTEXT:`.
  - k2, absolute fake times (RECHECK 4):
    - round-1 legs `{delay:1500, failWith:'503'}`: the front fails at 1500, the back fails at **3000**, and round 1 ends at 3000;
    - round 1's read goes out at 1000, planned `delay: 200`, so it is done at 1200;
    - the redirect t0 is 3000; its legs `{delay:1500, failWith:'503'}` fail at 4500 and 6000;
    - its read (call 1) goes out at **4000**, planned `delay: 200`;
    - its leg (call 2) starts at both-failed at **6000**.
    - Assert: calls 1 and 2 satisfy the replace relation; `sig(call 0) !== sig(call 1)` (the F1 premise); the log shows `sent ... round=redirect at 1000ms`.
  - Mutation: the read uses round 1's strings (cache the req at the answer level) -> k2 goes red.

## Task 5 - hermeticity (F9)
1. `electron/vitest.setup.ts`: add `delete process.env.NATIVELY_QWEN_EARLY_READ;` beside the HAIKU lines, with a one-line comment.
2. `hedgeBaseline.test.ts` line 95: extend the regex to `/qwen breaker:|qwen warm:|qwen leg:|qwen early-read:/`.

Calibrate (rule 8):
- With `NATIVELY_QWEN_EARLY_READ=1` in the shell and step 1 reverted, a stall test in `qwenFallback.hedge.test.ts` that sets the fallback
  on and opens no meeting does NOT shift. It logs `ended` and sends nothing. Record that.
- Separately, make the baseline mutation (log one `qwen early-read:` line with the fallback off) and watch `hedgeBaseline` go red.

## Task 6 - gates (in session)
1. vitest on the touched files plus the three new files: green, with counts = baseline + new. The existing assertions are unchanged (RECHECK 7b).
2. The full suite from the temp cwd: no new failing file.
3. `npx tsc --noEmit` clean. The electron tsc shows exactly the 6 pre-existing errors, none in a touched file.
4. `node scripts/build-electron.js --force` with cwd = W (`absWorkingDir` is present). Grep `qwen early-read:` in the built `dist-electron\electron` output, and check its timestamp.
5. `git status --ignored` clean-up.

Quote each tail in the ledger.

## Task 7 - final review and integration
1. Opus review of the branch diff against SPEC r3 (requesting-code-review: hunt for what is MISSING), then receiving-code-review.
2. Make a state table: every skip reason (11), sent, done ok/false, the timeout, hit/pending/none/off, flag off, fallback off. Name the test
   that exercised each.
3. With the user's word, merge to MAIN via a temp `GIT_INDEX_FILE`. The flag stays OFF. With the fallback on, the only production
   differences are:
   - one `skipped reason=off` line per hedge round;
   - one `leg early=off sig=` line per real Qwen leg start.
   State the commits riding along.
4. Memory note + AGENDA.

## Task 8 - live verification (SPEC r3 section 7)
1. **P3 probe (lab, first; GPU free, no app).** Script `er-1205\p3-release.mjs`. It imports `qwenChatBody` from MAIN's built `dist-electron`, so the bytes are the app's.
   - Variants: (a) release 0.5 s into a read on a loaded model; (b) release before the read; (c) client disconnect of the read; (d) a read
     on an UNLOADED model (an eviction simulated with `keep_alive 0`, waiting for `/api/ps` to empty), with the release at +0.5 s during
     the cold load.
   - 5 repetitions each, polling `/api/ps` until +10 s after the read ends.
   - PASS = no Qwen within 10 s, 5/5 per variant.
   - (a)-(c) gate the flip. On FAIL: implement the re-release (SPEC edge 7) as a new task, then re-probe.
   - (d) is reported to the controller (NOT covered path).
2. **`read-er.mjs` first, calibrated (rule 8).** It implements SPEC 7 exactly:
   - the matching by sig (drill line -> hedge line -> leg start + `leg ... sig=S` -> in ON, `sent sig=S` in the same round -> the
     leg's first token / done before the next leg start; another leg start before the terminal line = unmatched);
   - the population (matched legs with `done`);
   - the nearest-rank p50/p90 (rank ceil(q n), 1-based);
   - B1/B2;
   - the outcomes (VOID < 15 -> one re-run; a second VOID -> report, no flip; B2 FAIL -> "premise false", no flip, no re-run).
   Calibrate on hand-made synthetic logs whose answers are known:
   - n = 15 with known Y values (p90 = the 14th);
   - an interleaved leg (unmatched);
   - a leg with no `done` (excluded);
   - an ON round whose `sent` sig differs (unmatched);
   - a live stall without a drill line (excluded);
   - an OFF arm with p50 `promptMs` 500 (B2 FAIL);
   - n = 14 (VOID).
   Each must give the known verdict.
3. **V1 drill smoke, ON and OFF.**
   - `make-launcher-er.mjs` on the `fix-1125\smoke\make-launcher-qf.mjs` pattern: byte-exact except the listed edits.
   - `NATIVELY_DRILL_GEMINI_FAIL` with >= 18 `stall@n` + 3 `both@n`; Context ON; only `NATIVELY_QWEN_EARLY_READ` differs between the arms.
   - Run the guards-only copy of each launcher first.
   - Record the Ollama version and `OLLAMA_NUM_PARALLEL`.
   - `read-er.mjs` gives the verdict. The `both@` rows are checked as no-regression (`round-failed`, then `tried`, no read sent, ON ~ OFF);
     they are not evidence on edge 1's residual (UNMEASURED).
   - The user must be logged on.
4. **V2 b1 smoke, flag ON: safety reads only** (SPEC 7). `read-er.mjs --safety` covers:
   - `done ok=false`;
   - the skip counts by reason, with busy, superseded and warm-failed called out;
   - `early=none` attribution;
   - `ollama ps` after;
   - deadline aborts;
   - prompt-text absence.
5. **V3 flight, descriptive.** The next scheduled b1 flight, with `gen-launchers-b1.mjs --qwen-early-read 1`. The diff is the pin plus one
   line, reviewed. Graded per the flight rules, with a pass record + INDEX row. It gates only "no new wrong answer".
6. Report:
   - V1 ON vs OFF side by side (the leg first token from the leg's start and from t0; `promptMs`; the excluded counts);
   - P3 (a)-(d);
   - the V2 safety counts.
   Propose the default-ON flip as its own commit only if V1 PASS (B2 valid), V2 is clean, and P3 (a)-(c) PASS.
