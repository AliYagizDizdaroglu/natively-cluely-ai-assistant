# REVIEW-code: feat/qwen-early-read (54025643..8a002fae, 7 commits, 13 files)

Reviewer: Opus, 2026-12-05. Read: SPEC.md r3, RECHECK2.md, REPORT-impl.md, the full diff, and LLMHelper.ts 3610-3925, qwenEarlyRead.ts,
qwenLocal.ts 1-80, qwenFallback.ts 37-60 / 105-120 / 213-310, main.ts 3820-3835 in the worktree. No edits, no build, no app.
Ran (temp cwd, worktree root): the 7 touched/new test files -> **7 files, 101 tests pass**.

## Verdict: APPROVE WITH FIXES (1 required test, 1 recommended 2-line fix before V2; no design change)

## Answers to the six questions

1. **Byte identity: YES, structurally.** The read (LLMHelper.ts:3690) and the leg (3751-3752, via `ollamaChatStream` -> `qwenChatBody(a)`,
   qwenLocal.ts:66) both call `qwenChatBody` with the same three values: `qwenFallbackModel()` (process.env, same at both times) and the
   hedge's own `systemInstruction` / `userMessage` parameters, which are never reassigned in the function. `qwenChatBody` reads only those
   three fields, so the leg's extra `signal`/`onDone` cannot leak in. stream/think/keep_alive/options are inside the builder.
   `qwenRunnerOptionsFor` is not on either path (the leg never used it; it is the non-hedge Ollama path, LLMHelper 445/510); the runner
   options num_ctx/num_batch come from the same `OPTIONS` object as the warm-up, so no reload. Redirect round: a separate
   `streamGeminiWithHedge` call with its own closures, its own timer, its own read (test k2 proves call 1 == call 2 except num_predict, and
   call 0's sig differs). Knowledge mode: k1. primaryFirst changes only FRONT/BACK, not the Qwen body. Key order unchanged
   (`{...OPTIONS, num_predict}` overwrites in place; qwenLocal.test (a) pins today's exact string).
2. **Never-abort: YES.** The read's AbortController (qwenEarlyRead.ts:46) is linked to nothing; no `reader.cancel()`; error/malformed lines
   keep draining; non-200 does `await res.text()`. Tests (c) cover supersede, front win, Qwen win (breaker-back), `qwenMeetingEnd`, cap.
   **60 s timeout:** yes, aborting at 60 s is a cancel and could cost the next request the ~1.7 s penalty. Acceptable: a read only reaches
   60 s if Ollama is cold-loading (evicted model) or wedged; by then the real leg (start 6 s + 8.3 s first-token deadline) has already been
   aborted by its own existing code (same cancel class, pre-existing), and aborting a cold load cancels it (SP1), which frees the GPU rather
   than holding a `keep_alive -1` load. **Quit** is not an abort by the app, but process exit closes the socket = a client disconnect to
   Ollama; there is no later in-app request to pay the penalty; whether the model stays held is P3 (c).
3. **Concern 4: yes, it is a false hit.** See F2.
4. **Flag OFF: YES, as documented.** Fallback '0': `qwenOn` false, nothing runs (hedgeBaseline T1 + test (a)3). Fallback on, flag off: no
   timer, no request; only `skipped reason=off` per hedge round and `leg early=off sig=` per real leg (one sha256). `meetingOpen`/`warmOk`
   writes are inert. Startup: a junk `NATIVELY_QWEN_EARLY_READ` now refuses the start even with the fallback off (spec 2.6; main.ts 3827
   is the existing loud-exit try). **T21 change is legitimate:** its intent ("an explicit '1' keeps today's text") concerns the two
   original lines; the third line is pinned exactly by the new tests.
5. **Concurrency/state: OK.** `busy` is cleared in `finally` on every path; `activeTimer` cleared there. The 1 s hedge timer is never
   cleared by design (holds the two strings <= 1 s). `warmOk` only set by the current, non-aborted warm-up (`warmCtl === mine`), reset at
   start and end; a superseded warm-up cannot set it. No leak. One cross-meeting nit: F3.
6. **Tests: one real gap (F1).** Otherwise each fire check has a test that fails when the check is dropped; no assertion found that cannot
   fail. The hedgeBaseline regex addition (concern 5) is a ban that test (a)3 independently covers.

## Findings

| # | Sev | Where | Finding | Fix |
|---|---|---|---|---|
| F1 | MEDIUM (test gap; required before merge) | LLMHelper.ts:3903; qwenEarlyRead.hedge.test.ts (g) | The race-winner `roundOutcome = 'won'` is never exercised: every test's race win is at >= 2500 ms, after the 1 s timer has fired. Deleting the line passes all tests (by trace: no test has a front error < 1 s followed by a back win < 1 s). The production effect of that bug: a fast 3.5 503 + a 3.1 back winning at ~0.5 s would still send a ~3 s full-GPU read for an answer already being spoken. | Add to (g): `sdk: [{ delay: 100, failWith: '503' }, { delay: 400, chunks: ['Back.'] }], ollama: [READ]`, advance 2000 -> `skips()` = `['won']`, `earlyCalls()` = 0, spoken `Back.`. Watch it go red with line 3903 deleted. |
| F2 | LOW-MEDIUM (recommended before V2) | qwenEarlyRead.ts:73-81 | A body that ends cleanly with no `done:true` line logs `done ... ok=true` with no figures and sets the status to `hit`. With `num_predict: 1` Ollama always sends a done line on a normal end, so this only happens on a truncated stream (Ollama crash/restart, a proxy cut): a failure. It does not touch V1's bar (B1/B2 read the leg's own lines) but it would slip past V2's `done ok=false = 0` safety read and inflate the `early=hit` tally. | After `line(buf)`: `if (ok && !figures) { ok = false; err = 'no done line'; }`, plus a unit test with the kit's `done: false`. |
| F3 | LOW | qwenEarlyRead.ts:18 (`last`) | `last` survives `qwenMeetingEnd`. A leg in the next meeting with byte-identical strings (same question, same context) logs `early=hit` although the model was released in between. Descriptive only (ground truth is the leg's `promptMs`). | Accept and note in V3 reading, or clear `last` when a read is sent after a meeting start (no import cycle needed if done from LLMHelper). Not blocking. |
| F4 | INFO | LLMHelper.ts:3678-3679 | A flag-parse throw at entry logs `not started: <msg>` AND `skipped reason=off`. Matches spec 2.1 step 2 ("counts as off"); unreachable after startup validation. | None. |
| F5 | INFO (residual, already in SPEC 7/8) | qwenEarlyRead.ts (keep_alive -1) | A read in flight at meeting end/quit can land its `keep_alive -1` after the release; the edge-7 re-release is not implemented, pending P3 (a)-(c). Evicted-model cold load = P3 (d). | Gate the default-ON flip on P3 as the spec says. |

## Not shown
- I did not run the mutation for F1; the "survives" claim is from tracing every test's race-win time (none < 1000 ms with the default
  2500 ms trigger). The fix's own red run will confirm it.
- No full suite, no tsc, no build (the implementer reports them green; not re-run here).
- Nothing exercised against real Ollama: the KV-cache hit, the 60 s abort's real cost, release-during-read, and disconnect-at-quit are
  all live-only (V1, P3).
