# REVIEW: Tasks 1-3 of SPEC-qwen-fallback (rev 3), commits abff10bc..f3441e2f on f6ebf1c4

Reviewer: Opus, read-only. No app start, no Gemini/Ollama/network call, no build, no full suite.

## Verdict: READY_WITH_FIXES

Most of the request is met: the flag gate, the T1 baseline, the three-leg race, the deadline and the abort in `finally`, the gates, the breaker state machine, the meeting scope, and the rulings (8333 / 10000 / 240000, abort on close, a 3.1 token while OPEN does not close the breaker). Before Task 4 builds on this, fix 1 (a user-visible regression) and fixes 2-4.

## How this was checked

- **Targeted tests at f3441e2f:** 8 files, 82/82 pass (hedgeBaseline, qwenBreaker, qwenFallback.hedge, qwenFallback, qwenFallbackMeeting, qwenLocal, main.qwenWiring, qwenShadow).
  - They ran in a scratch copy of `electron/` whose 14 diff files were hash-checked against f3441e2f (0 mismatches).
  - **NOTE:** the worktree has UNCOMMITTED Task 4 edits (LLMHelper.ts, main.ts, main.qwenWiring.test.ts, faultDrill.ts, plus 2 untracked tests). A run from the worktree tests those edits, not f3441e2f.
- **Probes, in scratch only:**
  - P1: flag off; front empty, 3.1 back 503.
  - P2: flag on, breaker OPEN; front empty, Qwen back refused.
  - P3: an S stall, then a late 3.1 503.
- **Mutations, in scratch only**, run against hedgeBaseline + qwenFallback.hedge + qwenBreaker:

| Mutation | Result |
|---|---|
| M1 `qwenOn = true` | RED (3 tests) |
| M2 `throw b.err` even when back is Qwen | **SURVIVES** |
| M3 third-leg abort loop skips Qwen | **SURVIVES** |
| M4 S timer not cleared | RED (T3) |
| M5 endOnAbort without Qwen | RED |
| M6 S stall not counted | RED |
| M7 breaker back ignores the gates | RED (3) |

- **The implementer's surviving mutant** (the OPEN guard in `qwenBreakerNoteWin`) really is equivalent:
  - the tallies are printed only at OPEN -> HALF-OPEN;
  - every path into OPEN, and the meeting reset, zeroes them first;
  - so a win tallied outside OPEN never reaches a printed line.

## Findings

### 1. HIGH: breaker OPEN, front empty, Qwen back fails or ends empty: the answer is lost with no redirect (regression vs today)

- **Where:** `electron/LLMHelper.ts:3819` (no-winner branch); report decision 7.
- **Evidence:**
  - P1 (today's path, flag off): front 3.5 `empty` + 3.1 back `503` throws, the redirect round runs, and the answer is "Rescued." (4 SDK calls).
  - P2 (flag on, OPEN): front 3.5 `empty` + Qwen back `ECONNREFUSED` logs `verbal hedge: no answer - front empty, back error` and returns quietly. There is 1 SDK call, no redirect, and the user gets the placeholder.
  - While OPEN, the real 3.1 back is by definition likely to 503, which today's code turns into the redirect. The same loss applies when the front stalls past the trigger and later ends empty.
- **Required change:** in the no-winner branch, after `if (f.kind === 'error') throw f.err;`, add:

  ```ts
  if (back === qwenLeg && f.kind === 'empty') throw new Error(`verbal hedge: ${FRONT} ended empty and the breaker back gave no answer`);
  ```

  This error is neither Qwen's nor Ollama's text, so spec 1c holds: the redirect warn line names no Ollama error, and a failed redirect's sentinel carries the redirect round's own Gemini error. Keep `back !== qwenLeg` on the `b.err` line.
- **Test (qwenBreaker.test.ts, WhatToAnswerLLM level):**
  - Setup: OPEN, sdk `['empty', 'error', ['Rescued.']]`, ollama `['refused']`.
  - Expected: the redirect runs (2nd hedge line has `back=gemini-3.1-flash-lite` and `skipped reason=tried want=breaker-back`, or a 3.5 front per pickFallback), the spoken text is `Rescued.`, and no chunk contains `ECONNREFUSED`.
  - It must turn red on the current code and on mutant M2.
- **Update:** report decision 7 and spec 10-R10 wording.

### 2. MEDIUM: one 3.1 leg is counted twice (S stall, then its own 503)

- **Where:** `electron/LLMHelper.ts:3801` (S rule b) together with `:3669` (`qwenBreakerNote31Result` on the same leg).
- **Evidence:** P3 (front stall; 3.1 back 503 at 12 s; Qwen refused) logs `["3.1-lite failure 1/3 (stall)", "3.1-lite failure 2/3 (overload)"]` for ONE leg of ONE answer.
- **Why it matters:** spec 2 defines a counted failure per leg ("a 3.1-lite leg that either (a) ... or (b) ..."), and N = 3 is justified as ~3 answers (~3 min of evidence). With a double count, 3.1 slow-then-503 answers can open the breaker after 2 answers. Today's T10 scenario has this shape too.
- **Required change:**
  - Add `counted: false` to the leg object (`:3663`).
  - In the S callback, count only `!l.counted` and set `l.counted = true`.
  - In the `.then` at `:3669`, skip the error count when `leg.counted` (a token still resets/CLOSEs), and set `leg.counted = true` when it counts an overload.
- **Test:** the P3 shape asserts exactly one breaker failure line. Red without the flag.

### 3. MEDIUM: the spec's 60 s total bound on the Qwen leg is missing

- **Where:** `electron/llm/qwenLocal.ts:38` (only the first-token timer exists).
- **Spec 1 Limits:** "Overall bound. ... The shadow's 60 s total timer applies."
- **Why it matters:** a Qwen winner skips `deliverWithMidAnswerReask` and the cap is disarmed by its first token. So an Ollama stream that hangs after its first piece is bounded only by a newer generation's supersede, holding the GPU and the answer open.
- **Required change:**
  - Add `QWEN_TOTAL_MS = 60_000` in qwenFallback.ts, with provenance "qwenShadow TIMEOUT_MS".
  - In `ollamaChatStream`, add a second timer that calls `ctl.abort()` at that bound (cleared in `finally`), throwing a named error such as `QwenTotalTimeoutError`, logged `aborted reason=total 60000ms`.
  - Unit test in qwenLocal.test.ts: pieces at 0 ms, then silence; the fetch signal is aborted at 60 000 ms and not at 59 999.

### 4. MEDIUM (test gap): two spec rules have no test that fails without them

- **(a) M3 survives:** no test has a Gemini winner while an S-started Qwen third leg is still pending.
  - Spec 1 race (a) says every unsettled non-winner is aborted and a Qwen loser logs `aborted reason=lost`. Without the loop the Ollama request keeps generating (up to num_predict 1024) and overlaps the next answer's leg, which SP2 says is unsupported.
  - Required test (qwenFallback.hedge.test.ts):
    - Setup: sdk `['stall', { delay: 9500, chunks: ['Gemini at twelve.'] }]`, ollama `[{ delay: 5000, pieces: ['late'] }]`.
    - Expect: `won by gemini-3.1-flash-lite at 12000ms; other=aborted`, `chatCalls()[0].signal.aborted === true`, and exactly one `qwen leg: aborted reason=lost`.
- **(b) M2 survives:** nothing pins that the breaker-back Qwen error is never thrown. The finding 1 test covers it; its "no ECONNREFUSED in any chunk" assertion is required.

### 5. LOW: the model can stay held (13.16 GiB VRAM, keep_alive -1, expires 2319) after the meeting

- **Where:** `electron/main.ts:4093` (before-quit) and `electron/llm/qwenFallback.ts:164` (warmQwen).
- **(a) Quit with an open meeting:** the before-quit handler saves the meeting but never calls `endMeeting`, so no release request is sent.
  - That covers a quit mid-meeting and a flight ended with Ctrl+C or a killed task.
  - Required change: add `void qwenMeetingEnd();` to before-quit (flag-gated by construction; best effort). Pin it in main.qwenWiring.test.ts.
- **(b) A warm-up still loading at `endMeeting`** (a cold load takes up to 228 s) is not aborted. The release can race it, and the load then holds the model forever.
  - Required change: keep the warm-up's AbortController at module level, and abort it in `qwenMeetingEnd` before the release (SP1 showed that aborting a cold load cancels it).
  - Unit test: start a `hang` warm-up, call end; the warm signal is aborted before the release fetch.

### 6. LOW: window line accounting

- **Where:** `electron/llm/qwenFallback.ts` (`qwenBreakerNoteWin`, window line in `qwenBreakerEntry`; reset at `:87`).
- **(a) The window is lost** when the meeting ends (or the next meeting's reset runs) while the breaker is still OPEN. No window line is ever printed for it, so a flight whose outage outlasts the meeting reports no qwen-local share.
  - Required change: in `qwenBreakerReset` and in `qwenMeetingEnd`, when the state is OPEN, print the window line with `-> <now> (meeting end)` before zeroing.
- **(b) `answers=` counts wins, not answers.** A round-1 Qwen win that dies before filtered text, followed by a redirect-round win, tallies 2 for one answer.
  - Either document `answers=` as "wins" in the window-line comment and in the QF-B reader, or tally once per `answerSignal` (WeakSet).

## Decisions in task-123-report.md

| # | Ruling |
|---|---|
| 1 | Fixture baseline: OK |
| 2 | Re-check in `stallFire`, unit-tested: OK (unreachable end-to-end under microtask ordering; reasoning holds) |
| 3 | Gate precedence images > no-signal > tried: OK |
| 4 | Skipped line at entry while OPEN: OK |
| 5 | Counting every 3.1 leg of every round (redirect front included) matches spec 2/R4: OK, but see finding 2 |
| 6 | S rule (b) independent of the gates: OK, but see finding 2 |
| 7 | **WRONG**: finding 1 |
| 8 | Window format OK; see finding 6 |
| 9 | OK |
| 10 | OK |
| 11 | OK (propagation as for a Gemini winner) |
| 12 | Process note only |

## Checked and fine

- **Flag off:** `qwenOn` gates every new path. The `alive` refactor is equivalent. abortLeg on a Gemini leg is `stop.abort()` alone. The baseline is green and M1 is red.
- **The race:**
  - losers are aborted, and the Qwen loser logs `lost` (R14 test);
  - `other=` names the front when Qwen wins, and names Qwen's state word when the Qwen back loses;
  - the S timer is cleared in `finally` (M4 red);
  - supersede and the cap abort Qwen through `endOnAbort` and `deliverUntilAbort` (M5 red);
  - `deliverQwen` skips the re-ask;
  - there is no double answer (a single `resolve`, and the `qwenTried` allowance; T10).
- **Abort in `finally`:** `ollamaChatStream` always aborts its fetch in `finally` (T8).
- **The 3.1-token-while-OPEN ruling:** implemented and pinned.
- **Shadow:** disabled with the flag `'1'`, and the startup line is inside the refusing try.
- **Meeting scope:** warm-up, reset and unload are flag-gated (T20), with the warm-up timeout at 240 000.

## Not shown

- No live Ollama or Gemini run (by instruction). These remain unproven:
  - the real NDJSON and `/api/ps` shapes;
  - an abort reaching a real Ollama;
  - whether aborting a leg during the warm-up's cold load cancels the warm-up's load (SP1 suggests it might);
  - VRAM beside the running app.
- No build and no full suite. Typecheck was not re-run by the reviewer.
- Tests T18/T19 and T22-T24 are out of scope (Tasks 4-6).

---

# Re-review: fix round d960f05f (findings 1-6), Task 4 841c2c3a, Task 5 176e6b7a

Reviewer: Opus, read-only. No app start, no Gemini/Ollama/network call, no build, no full suite (a recorded flight was running).

## Verdict: READY_WITH_FIXES (LOW only; nothing blocks Task 6)

All six round-1 findings are fixed as required. Task 4 and Task 5 meet SPEC sections 7 and 4.2 and tests T18, T19, T24 and T22 (engine part). Flag-off (T1) still holds.

## How this was checked

- **Worktree = branch head.** The 21 touched or related files in the qwen-fallback worktree hash-equal `fix/qwen-fallback` (d960f05f); nothing is uncommitted in them.
- **Targeted tests:** 12 files, 123/123 pass:
  - hedgeBaseline, qwenBreaker, qwenDrill.hedge, qwenFallback.hedge, qwenFallback, qwenFallbackMeeting;
  - qwenLocal, qwenShadow, main.qwenWiring, faultDrill.geminiFail;
  - IntelligenceEngine.answeredBy, DatabaseManager.answeredBy.
  - The DB test uses a temp userData directory, not the real natively.db.
- **Mutations**, run on a scratch copy of `electron/`:

| Mutation | Result |
|---|---|
| neutral throw removed (finding 1) | RED (F1, F1/4b) |
| `.then` skips no counted leg (finding 2) | RED (F2) |
| S does not mark `l.counted` (finding 2) | RED (F2) |
| S without the `!l.counted` check | survives, **equivalent**: S fires once, and before S only an error settlement sets `counted`, which also makes `settled !== null` |
| `warmCtl?.abort()` removed (finding 5b) | RED |
| a drilled leg calls the SDK | RED (3 T19 tests) |
| b31 record made after the back is chosen | RED (b31@1-3) |
| placeholder does not null `answeredBy` | RED (2) |

## Hunt results (what is NOT missing)

- **Drill, no real Gemini call:**
  - every drilled hedge leg goes to `drilledLeg`, never to `streamWithGeminiModel`;
  - `both` and `stall` cover all Gemini legs in both rounds; `b31` covers only 3.1 legs, as the spec says;
  - see finding 2 for the one request outside the hedge legs.
- **Drill inert when unset:**
  - main arms it only when the env var is set;
  - `geminiFailDrillEnter` is gated by `qwenOn && answerSignal`, and returns null and counts nothing when nothing is armed;
  - it is cleared at endMeeting;
  - pinned by the "no drill armed" test.
- **Duplicate rules:**
  - a repeated kind is armed;
  - the same ordinal is refused, including inside a b31 range, in either order, and two overlapping b31 ranges are refused;
  - a b31 range shorter than N is refused (N comes from the env);
  - the refusal order is packaged, not-harness, qwen-off, parse;
  - the existing `parseDrill` logic is unchanged (but see finding 1).
- **b31 counted once:**
  - one `(drill)` record at round-1 entry, made before `qwenBreakerEntry`;
  - drilled 3.1 legs are excluded from both the `.then` count and the S count;
  - OPEN comes at the N-th answer's entry, and that answer's back is `qwen-local` (pinned).
- **answeredBy:**
  - it is taken only at the first visible token after a `(hedge)` or `(fallback)` sentinel, and the head label is never used;
  - it is nulled at ANSWER_RESTART and on `placeholderFailure`;
  - it passes untouched through SessionTracker, MeetingPersistence (including `saveActiveMeetingOnQuit` and the recovery `details.usage`) and saveMeeting;
  - save -> load -> re-save keeps the string and the null, and array metadata is unchanged (pinned);
  - `buildTimeline`'s raw-metadata body fallback cannot show the JSON for an engine assist row, because the engine never pushes an empty answer (the placeholder text replaces it).
- **Flag-off byte identity (T1):**
  - hedgeBaseline is green;
  - the drill is gated by `qwenOn` (and is refused `qwen-off` at arm);
  - the neutral throw needs `back === qwenLeg`, and `qwenLeg` is always null with the flag off;
  - the `counted` field is inert;
  - `qwenMeetingEnd` at before-quit returns before anything else when the flag is off.
  - Expected and in the spec: assist rows now write `{"answeredBy":...}` with the flag off too (spec 4.2 is not flag-gated).
- **Fixes 3 and 6:**
  - the total timer is cleared in `finally`, and its log line is `aborted reason=total 60000ms`;
  - `answers=` is tallied once per answerSignal, to the last writer, with a generation guard across windows (pinned by F6b).

## Findings

### 1. LOW: an unrelated whitespace edit to an existing line

- **Where:** `electron/services/faultDrill.ts`.
- **What:** `export type DrillKind = 'router-drop' | 'ear-mute';` became `export type DrillKind ='router-drop' | 'ear-mute';`. Surgical rule.
- **Required change:** restore the space after `=`.

### 2. LOW: a b31 answer can still send one real 3.1 request (the mid-answer re-ask)

- **Where:** `reaskAfterMidAnswerFailure` (LLMHelper ~3909).
- **What:** in a b31 answer, the real 3.5 front can win and then die mid-answer. The re-ask then goes to the real 3.1-lite SDK. It is not a hedge leg, so `drilledLeg` never sees it, and it is not counted. Spec 7 says "any 3.1 leg of that answer rejects".
- **Why LOW:** it needs a real mid-answer death inside the 3 drilled answers. It does not change the breaker count or the OPEN timing.
- **Required change (pick one):**
  - document it in the report and in spec 7 as accepted ("the mid-answer re-ask is not a drilled leg"); or
  - pass the drill into `deliverWithMidAnswerReask` and, for a b31 answer whose re-ask model is 3.1, throw `drill: synthetic 3.1-lite 503` instead of calling the SDK. Add a T19 case: a 3.5 win that dies mid-answer in a b31 answer makes 0 3.1 SDK calls.

### 3. LOW (carry-forward to Task 7): the window line now has a second shape

- **What:** fix 6 adds `window <ISO> -> <ISO> (meeting end) answers=...`. The `(meeting end)` tail sits between the second timestamp and `answers=`.
- **Required change:** the QF-B (v) reader in `read-smoke-qf.mjs` must accept both shapes. Its `--self-test` needs one fixture of each.

## Not shown

- Nothing ran against a live Ollama or Gemini, and no build was made. The real NDJSON shape, an abort reaching Ollama, and the 60 s total bound against a real hung stream are all unproven.
- The release at before-quit is fire-and-forget during quit. Whether the fetch leaves the process before exit is unproven. A flight ended by Ctrl+C or a killed task never reaches before-quit, so the model stays held (keep_alive -1) unless the harness unloads it.
- Typecheck was not re-run by the reviewer; the report says 0 root errors and the 6 pre-existing electron errors.
- The reviewer did not re-run the mutations the implementer listed beyond the 8 above.
