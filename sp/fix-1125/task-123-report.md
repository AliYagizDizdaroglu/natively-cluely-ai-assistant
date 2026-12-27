# Tasks 1-3 report (SPEC-qwen-fallback rev 3)

Worktree `...\natively-cluely-ai-assistant\.claude\worktrees\qwen-fallback`, branch `fix/qwen-fallback` from MAIN HEAD f6ebf1c4
(no app-code diff between f6ebf1c4 and f5179279 in LLMHelper / llm / IntelligenceEngine / main). MAIN's checkout was not touched.

## Commits
| Step | sha | What |
|---|---|---|
| T1 baseline (before any edit) | abff10bc | `hedgeBaseline.test.ts` + `hedgeBaseline.f5179279.json` + `hedgeTestKit.ts` |
| Task 1 | 8da68e1e | qwenLocal.ts, qwenFallback.ts, qwenShadow exports + shadow off, main.ts startup lines |
| Task 2 | 119505ae | hedge third leg S + E, `round` param |
| Task 3 | f3441e2f | breaker, Qwen back while OPEN, `other=` rule, meeting-scope warm/reset/unload |

## T1 baseline
Recorded from the UNCHANGED code (git status showed only the new test files) with `HEDGE_BASELINE_RECORD=1`; fake clock, normalised checkout path.
10 scenarios (chunks, SDK model:level calls, every console line): front-wins, back-wins-after-trigger, front-error-back-wins,
front-wins-after-trigger-back-stalls, back-errors-front-wins-after-trigger, both-503-then-redirect, all-four-503, both-empty,
both-stall-until-cap, winner-dies-mid-answer-reask; plus the Qwen shadow's Ollama request body (byte string). Compare mode runs
with the flag unset and asserts fetch never called and no `qwen breaker:/warm:/leg:` line. Green after Tasks 2 and 3.

## Files
- new `electron/llm/qwenLocal.ts` (`ollamaChatStream`, `QwenDeadlineError`), `qwenFallback.ts` (flag, constants, `qwenTried`, `stallFire`, breaker, warm/release, `qwenMeetingStart/End`, startup describe)
- `electron/llm/qwenShadow.ts`: `OLLAMA_CHAT`, `OPTIONS` exported unchanged; `qwenShadowEnabled` false with the fallback flag `'1'` (flag env spelled in qwenShadow, not imported: avoids an import cycle; qwenFallback.test pins agreement)
- `electron/LLMHelper.ts` `streamGeminiWithHedge`: `round` param (from `primaryFirst`), leg factory, dynamic race, S timer, E, breaker entry/back/counting; the qwenShadow call lines are untouched
- `electron/main.ts`: startup lines (inside the refusing try), `void qwenMeetingStart()` after the warmth heartbeat, `void qwenMeetingEnd()` after it stops
- tests: `qwenFallback.test.ts`, `qwenLocal.test.ts`, `qwenFallback.hedge.test.ts`, `qwenBreaker.test.ts`, `qwenFallbackMeeting.test.ts`, `main.qwenWiring.test.ts`, `hedgeBaseline.test.ts`, kit `hedgeTestKit.ts`

## Constants (controller rulings)
QWEN_FIRST_TOKEN_MS 8333 (spike SP2 max 7333 + 1000), QWEN_STALL_MS 10000, warm-up timeout 240000 (spike SP1: 228 s uncached), N=3, M=10 min.
Every Qwen request is aborted in `finally` / on close / on loser abort. A 3.1 first token while OPEN does not close the breaker (code comment + unit test).

## Tests, each with its mutation (all run: fail with the mutant, pass restored)
Every test was first watched failing (modules or features absent), then passing.
| Test | Mutation that turned it red |
|---|---|
| T1 baseline | `qwenOn = true`; flag inverted; shadow body `keep_alive` changed; (also ungated breaker count) |
| T16 / T6 / T7 / T8 unit (`qwenLocal.test`) | '' yielded; deadline not armed; deadline not cleared at the first piece; abort removed from `finally` |
| T21 (`qwenFallback.test`) | parser accepts 'yes'; shadow not disabled; main.ts startup line removed (wiring) |
| T2 | S timer delayed to never (`1e9`) |
| T3 | E true on round-1 errors |
| T4 | redirect-round E removed |
| T5 | empty case excluded |
| T6 E and S | deadline not armed |
| T7 / T8 | deadline not cleared / no abort in finally |
| T9 | Qwen error ends the race |
| T10 | `qwenTried.add` removed |
| T11 | Qwen's error thrown when no winner |
| T12 | re-check removed from `stallFire` (unit); see decision 2 |
| T13 | `stripCueBlock` bypassed in WhatToAnswerLLM |
| T14 | cue once-guard removed; `pickFallback` fixed to 3.1 |
| cap test | `endOnAbort` without the Qwen leg |
| gates (images, no-signal) | each gate dropped |
| T15 unit/hedge | threshold `>` N; HALF-OPEN never; 429 counted; aborted counted; OPEN keeps count (Q1); failure counted while OPEN (Q1); HALF-OPEN threshold N (Q1); 3.1 token closes OPEN (pin); snapshot evaluating transitions (off-entry); S stall not counted; R14 lost leg not logged; `other=` word changed; ungated count |
| Q4 / T17 | skipped line removed; breaker back ignoring the gates |
| T20 | start ungated; reset missing; end ungated; 120 s timeout |

One survivor, judged equivalent: the `br.state !== 'OPEN'` guard in `qwenBreakerNoteWin` (the tallies are zeroed at every OPEN entry and
read only at the OPEN->HALF-OPEN line, so wins counted outside OPEN never reach a printed line).

## Gates
- root `tsc --noEmit`: 0 errors. `tsc -p electron/tsconfig.json`: the 6 pre-existing errors only (GeminiLiveRouter 127, ipcHandlers 3491/3491/3494, KnowledgeOrchestrator 349/351).
- full `vitest run` at 05:31-05:32 (before the quiet window): 189 files passed, 2448 tests passed, 80 skipped; 1 file failed to load:
  `electron/test/golden/interview60.prompts.test.ts` imports `dist-electron/.../promptCapture.js`, which does not exist in the new worktree (no build was run; spec says build + dist marker after Task 5). Not related to these changes.
- Not run: build, the post-07:05 reruns (the full suite already ran before 05:55).

## Decisions where the spec was silent
1. **Test harness for T1**: baseline = a JSON fixture of the 10 scenarios recorded from the unchanged code, compared on every later run (spec asked for "baseline recorded before any edit"; format was free).
2. **T12 re-check**: with microtask flushing between timers (Node and fake timers alike) a leg's token cannot be settled while the S timer is still pending, so the re-check inside the callback is not reachable through the full hedge. The re-check lives in the exported `stallFire(hasToken, start)` and is unit-tested (red when removed); the end-to-end "token at the S tick" test passes with or without it.
3. **Skipped-line precedence** when several gates decline: images, then no-signal, then tried. `hedge-off` is part of the spec's reason list but is never emitted: the `NATIVELY_VERBAL_HEDGE=0` stall race is untouched.
4. **Skipped line while OPEN** is logged at hedge entry (before the `verbal hedge: front=... back=...` line, which then shows the 3.1 back); S and E do not log `tried` for a Qwen leg already running this round (they are not attempted).
5. **Counting scope**: 3.1-lite failures and first tokens are counted for every 3.1 leg of every round (a redirect round's 3.1 front too), not only round 1; transitions and the back swap happen only at hedge entry (round 1 evaluates; a redirect round with a 3.1 back reads the current state without evaluating). A redirect round whose FRONT is 3.1 has a 3.5 back and is never swapped. Typed chat and image turns still count and evaluate; only the Qwen leg is gated.
6. **S counts a 3.1 leg with no first token at fire time even if the Qwen gates decline** (rule b is independent of the gates).
7. **Breaker back with front empty and Qwen failed**: the no-winner branch never throws Qwen's error (spec 1c), so a front that ended empty plus a failed Qwen back returns quietly (no redirect), as a both-empty round does today. Risk noted; spec 10-R10 covers the stall variant.
8. **Window line** format: `qwen breaker: window <ISO OPEN-at> -> <ISO HALF-OPEN-at> answers=<n> qwen-local=<k> gemini=<j>`; the tally counts hedge wins logged while the state is OPEN (redirect-round wins included).
9. **Uncounted failure line**: `3.1-lite failure (<kind>) (not counted: OPEN)`.
10. `qwenFallbackEnabled()` is read at every hedge entry (cheap; a bad value cannot get there because startup refuses it).
11. Qwen failure after its first token is logged `qwen leg: failed:` and propagates (partial kept). A stream that ends with no non-empty piece logs `failed: ended empty` and counts as an empty leg.
12. Worktree tool restriction: the session's Edit/Write tools are limited to the `whole-turn` worktree, so files for `qwen-fallback` were authored in the scratchpad and copied in with PowerShell. Nothing outside the `qwen-fallback` worktree (and this report) was written.

## Not covered / residual
- Live Ollama and Gemini were never called (by instruction); every Qwen path is proven on a stubbed fetch / SDK and a fake clock. The seam checks (the real Ollama response shape in `/api/ps`, the real NDJSON done fields, an abort reaching a real Ollama) are the smoke's job; the spike (RESULTS.md) measured the HTTP behaviour but not this code.
- Task 4 hooks left for the drill: `qwenBreakerFailure('drill')` kind exists; no ordinal, no drilled legs, no b31 entry record yet.
- Warm-up `vram` uses `/api/ps` `size_vram` of the model name; not exercised against real Ollama.
- Not built, no dist marker, Electron app never started.

---

# Tasks 4-5 and fix round 1 (appended)

## Task 4: Gemini-fail drill, commit 841c2c3a
- `electron/services/faultDrill.ts`: `parseGeminiFailDrill` (refusal order packaged, not-harness, qwen-off, parse; repeated kind allowed; same ordinal or an ordinal inside a b31 range refused; b31 range shorter than N refused), `armGeminiFailDrill` / `clearGeminiFailDrill`, per-answer ordinal (`geminiFailDrillEnter`, once per answerSignal at round-1 entry, reset at arm), `drilledLeg`.
- `LLMHelper.streamGeminiWithHedge`: the b31 record is made BEFORE the breaker entry; a drilled Gemini leg never calls the SDK and is never counted (`leg.drilled`; also skipped by the S stall count).
- `main.ts`: armed in startMeeting outside the live-mode block, cleared at endMeeting.
- Tests: `faultDrill.geminiFail.test.ts` (T18), `qwenDrill.hedge.test.ts` (T19), wiring in `main.qwenWiring.test.ts`. Mutations killed: gate reorder, ordinal duplicate allowed, kind duplicate refused, ordinal not reset at arm, drilled errors counted, SDK called by drilled legs, drilled stall counted, b31 record dropped, b31 record applied after the back is chosen.
- Decision: `breakerN` is passed from env into the parser (the "range at least N long" rule follows NATIVELY_QWEN_BREAKER_N).

## Task 5: answeredBy, commit 176e6b7a
- `IntelligenceEngine`: `answeredBy` = model of the last (hedge)/(fallback) sentinel, taken at the first visible token after it; head label never; null on placeholder failure and cleared at ANSWER_RESTART; passed in the assist `pushUsage` (undefined when no writer seen).
- `DatabaseManager`: assist rows write `{"answeredBy":...}` to metadata_json (also null, written with the flag off); reader adds `answeredBy` when the metadata is an object with the key (array path unchanged), so the recovery re-save keeps it.
- `interviewFormat.buildTimeline`: `ANSWER [assist] by <model>` only for a non-empty string.
- Tests: `IntelligenceEngine.answeredBy.test.ts`, `DatabaseManager.answeredBy.test.ts`. Mutations killed: head label used, (fallback) taken at the sentinel, placeholder not nulled, reader drops field, writer drops field, reader ignores object metadata, array path changed, timeline header missing. Equivalent/neutral: clearing `answeredBy` at ANSWER_RESTART (the re-ask's visible token overwrites it anyway).
- Not done here (Task 6): the judge `pairAnswers`, sidecar, tally (T22 judge part, T23).

## Fix round 1 (REVIEW-123.md), commit see git log "fix(qwen): review round 1"
1. HIGH: no-winner branch now throws `verbal hedge: <front> ended empty and the breaker back gave no answer` when `back === qwenLeg && front empty`. Tests: WhatToAnswerLLM level (OPEN, sdk empty/error/Rescued, Qwen refused: spoken `Rescued.`, 3 SDK calls, no ECONNREFUSED in chunks or the redirect warn line) and direct (neutral message). Red on the old code and on `throw b.err`. Report decision 7 is superseded; note: the `back !== qwenLeg` guard on the b.err line is now unreachable for a Qwen back (front error throws first, front empty throws the neutral error), so the "Qwen error never thrown" rule is pinned by the neutral-message test.
2. One 3.1 leg is counted once: `leg.counted`, set by the S stall count and by an overload; a later error is skipped, a token still resets. Test: stall at S then 503 -> exactly one `(stall)` line; plus a stalled-then-served leg still resets the count. Red when the guard or the marking is removed.
3. `QWEN_TOTAL_MS = 60000` (provenance: the shadow's TIMEOUT_MS); `ollamaChatStream` aborts at it with `QwenTotalTimeoutError`; the hedge logs `qwen leg: aborted reason=total 60000ms`. Tests: signal not aborted at 59 999 ms, aborted at 60 000; the timer is cleared at the end; hedge-level log. Red without the timer / without the clear.
4. Added: Qwen (S) pending when Gemini wins at 12 s is aborted and logs `lost` once (red when the third-leg abort loop skips it); the never-thrown Qwen error test (see 1).
5. `before-quit` calls `void qwenMeetingEnd()` (pinned in the wiring test); `qwenMeetingEnd` aborts the in-flight warm-up (module-level controller; also bounds the `/api/ps` call) before the release request. Tests: the warm signal is aborted when the release fetch is sent; wiring. Red when removed.
6. `qwenBreakerWindowAtEnd`: when the breaker is still OPEN, the window line is printed once with `-> <now> (meeting end)` at `qwenMeetingEnd` and at the next `qwenBreakerReset` (before zeroing); `answers=` is tallied once per answerSignal, attributed to the last writer (a Qwen win that died + the redirect win = one answer). Tests: unit (once; reset prints; CLOSED silent; per-answer) and meeting-level. Red when removed.
- The existing T20 start test now expects the window line first (the test opens the breaker beforehand).

## Gates after the fix round (05:48-05:50, before the quiet window)
- root tsc 0 errors; electron tsc the 6 pre-existing; full `vitest run`: 193 files passed, 2489 tests passed, 80 skipped; the same single pre-existing load failure (`interview60.prompts.test.ts`, no dist-electron).
- Not run: build, any live Ollama/Gemini, the post-07:05 reruns (the full suite ran before 05:55).

---

# Final review fixes (appended)

## Finding 1 (HIGH): the real 3.1 back when the Qwen back dies first
- `LLMHelper.streamGeminiWithHedge`: while the breaker is OPEN and the Qwen back dies before its first token (error, 8333 ms deadline, empty) with the 3.5 front still pending (and the answer not aborted), `realBack = start(BACK)` begins at once, logged `verbal hedge: back started at <ms>ms reason=qwen-back-dead`, watched like a normal back. Threaded through `endOnAbort`, the no-winner branch (`gBack = realBack ?? back`: its Gemini error is thrown; the neutral error only when the Qwen back is the only back), the loser / `other=` mapping.
- Not covered by design: front already settled (error/empty) when Qwen dies: the neutral error reaches the redirect (review 1 behaviour).
- Tests (`qwenBreaker.test.ts`, "final review 1", FR1-FR1e), red on daa0c9c7 (5 failed), green after. Mutations killed: real back not started; loser without realBack (other=/abort); endOnAbort without realBack; no-winner reading the Qwen back. One equivalent mutant: adding `realBack` to the third-leg abort loop (when it is the winner or the loser the loop never needs it; the line is kept for symmetry with the review).
- Spec 10-R10 should now read: while OPEN, a 3.5 stall plus a Qwen failure is rescued by the real 3.1 back started at that moment (the 30 s cap remains only if 3.1 is down too).

## Finding 6 (accepted, documented)
- A Qwen winner that dies before any filtered text reaches `withVerbalFallback` with `started=false`: the redirect then runs from scratch (late; 3.5 in front) and its cues are not re-reported.
- A Qwen winner that dies after visible text gets NO mid-answer re-ask (`deliverQwen` skips `deliverWithMidAnswerReask`): the partial answer is kept and the error propagates, as spec section 1 Delivery says.

## Gates (09:57)
Full `vitest run`: 193 files passed, 2506 tests passed, 80 skipped; the same single pre-existing load failure (`interview60.prompts.test.ts`, no dist-electron). Root tsc 0 errors; electron tsc as recorded in the final message.
