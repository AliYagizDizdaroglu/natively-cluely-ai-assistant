# fix/b1-1119 branch review (063c7712..53134341), fresh Opus reviewer, 2026-11-19

**Verdict: APPROVED.** There are no Critical or Important findings. The three Minor findings below can be fixed after today's flight; none of them blocks it.

Counts: Critical 0, Important 0, Minor 3.

**Safe to fly today: YES.**
- On the common path (no mid-answer death), the only change is a thin `for await … yield` pass-through in `deliverWithMidAnswerReask`:
  - no sentinel is yielded;
  - no extra request is made;
  - no log line the flight readers parse changes.
- The recovery path falls back to today's behaviour on every failure branch except the bounded QB1 residual noted under M3.

## Scope and method

- **Documents read:** AUTHOR-BRIEF, SPEC (+ AMENDED note), SPEC-PLAN-REVIEW, RULINGS, both task reports, and review-branch.diff.
- **Code traced:** the branch worktree's `LLMHelper.ts`, `WhatToAnswerLLM.ts`, `verbalStreamFilter.ts`, `IntelligenceEngine.ts`, `routerArbiter.ts`, `answerQueue.ts`, `answerMessages.ts`, `NativelyInterface.tsx` and `ipcHandlers.ts`.
- **Commands run on the worktree (read-only):**
  - `npx vitest run` on verbalHedge, midAnswerRestart, engine restart, routerArbiter, routerWiring, answerMessages, streamTaps, verbalStreamFilter and ipcHandlers.typedPrompt: **9 files passed, 378 tests passed, 0 failed.**
  - `npx tsc -p electron/tsconfig.json --noEmit`: exactly the 6 pre-existing errors (GeminiLiveRouter 127; ipcHandlers 3491 x2, 3494; KnowledgeOrchestrator 349, 351). None are new.
- Root tsc and the build were not re-run; I rely on the Task 10 report for both.

## (1) One answer everywhere after a mid-answer death and a successful re-ask: holds

**LLMHelper**
- `deliverWithMidAnswerReask` re-asks only when an `answerSignal` is present and not aborted.
- It yields `ANSWER_RESTART`, then `__model_source:<other> (fallback)__`, then the re-ask.

**WhatToAnswerLLM `restartable`**
- `RESTART_MARK` is thrown through the old chain. No filter has a catch or a finally with side effects. I checked: verbalStreamFilter has only a log catch; there is no `Promise.race` or timer inside any filter.
- So the dead stream's flushes do not run, and neither do its onSuggestions or onCues.
- `cuesSent` is reset, so the re-ask's cue block is reported once.
- `onSuggestions` still fires exactly once, at the fresh chain's end.
- `nameStallSwitch` in the fresh chain re-announces the `(fallback)` label and updates `answering`.

**Word guard and taps**
- `cutAtWordBudget` resets its count and drops the held tail, so there is one `[Answer] budget:` line.
- `tapFirstToken` ignores the sentinel.
- `withVerbalFallback` passes the sentinel through.

**Engine**
- `fullAnswer` and `pendingCues` are cleared.
- Exactly one `suggested_answer`, one history entry and one `[Answer] full:` line are produced, holding the re-ask only.
- `endKind` and `suggested_answer_end` are unchanged (one end).
- `restart=true` is sent only when text was already visible (I3).
- The answer queue's `token()` sees the restart token as an ordinary token.

**Arbiter, all modes**
- pipeline-shown: forwarded with `restart`, and `staleEnds` is untouched.
- pending: held dead tokens are dropped; on release the flag is stripped because `!t.visible`.
- Live-shown/held: the shadow capture holds the re-ask only.
- appended: a restart replaces only the "(full answer)" bubble. If the dead tokens were never appended, the renderer opens a new append bubble, which is harmless.
- superseded: `onRestart` never touches the supersede state.

**Renderer**
- On both the keyed and unkeyed paths, the restart token replaces the text of the bubble it targets and replaces or clears its cues.
- The final `suggested_answer` sets `text: data.answer`, so the bubble ends exactly equal to the re-ask even if a streaming edge case slipped.

**Cue lines**
- One cue block is shown.
- The log carries one extra `[Answer] cues:` line per recovery.
- The metrics `cueBlocks` row stays consistent (n+1, present+1) when both blocks are present.

## (2) Failure states: all as specified

| State | What happens |
|---|---|
| Re-ask fails before its first token, deadline, or empty | Original error is thrown, giving today's `Stream failed` + partial + `[No answer …]` (A2, A3, W2). |
| Deadline skip | Under 1000 ms of budget left gives today's handling (A10). |
| Abort or supersede during the wait | Request aborted, quiet return or `throwIfTimeout` (A4). |
| Abort after the restart | `stopOnAbort` stops the request; `withVerbalFallback` returns quietly. |
| Error after the generation was stopped | Not re-asked (A5). |
| Re-ask dies after its own first token | Error propagates, 2 calls only (A6). |
| Typed chat | `ipcHandlers` L587 passes no signal, so behaviour is unchanged (A9). L618 passes `myAbort.signal`, but with no caller override, so `carriesSpokenBudget` is false and the hedge is never reached. |
| Coding route | `streamChat` with no signal: unchanged. |
| Stall race (`NATIVELY_VERBAL_HEDGE=0`) | Untouched (A8). |
| Other `streamChat` callers (AnswerLLM, FollowUp, Recap, Clarify, CodeHint, Brainstorm, `generate()`) | Pass no signal: unchanged. |

## (3) Common path

- The sentinel is never yielded without a death.
- Each chunk now costs one more generator hop and a `Date.now()`, which is negligible.
- `consumer.return()` semantics are preserved: the for-await IteratorClose reaches deliver's `finally`.
- No existing log line changed format.
- Golden readers (`interview60.metrics.mjs`) parse `[Answer] budget:`, `[Answer] cues:`/`cue block: expected-empty`, `[WhatToAnswerLLM] Stream failed` and `[Answer] full:`. All are unchanged on the common path.
- The new lines (`verbal re-ask:`, `answer restarted turn=`, B's `failed before its first token`) match no reader regex.

## (4) Resource safety

- There is no `AbortSignal.any` (grep of the diff: 0).
- The deadline timer is cleared, `abortRace` is disposed, and `stopOnAbort` is removed in `finally`.
- An aborted or timed-out pending `next()` rejects into a handler, so there are no unhandled rejections.
- One leak path exists (M1). It is bounded by the signal abort.

## (5) Tests fail without the fix

- The reports quote red runs for A1–A4, A6, A7, A10, W1, E1, E2, wiring, the Live-shown and pending arbiter tests, M1/M2, streamTaps and cutAtWordBudget.
- These mutation calibrations were recorded:
  - `if (true) throw err` makes 8 tests fail;
  - `-1_999` makes A3 fail;
  - dropping the signal gate makes A9 fail;
  - an `onRestart` no-op makes W1 fail.
- The pins (A5, A8, A9, the pipeline-shown arbiter test) are labelled as pins.
- I did not re-run the mutations myself.

---

## Minor

**M1. `restartable` does not close `raw` when the consumer stops while it is parked at `yield ANSWER_RESTART`.**
- Location: `electron/llm/WhatToAnswerLLM.ts`, the `onRestart(); yield ANSWER_RESTART;` lines at the end of `restartable` (~L176-178).
- At that moment no segment is active, and the old segment set `handedOver = true`. So a `.return()` from the engine (its generation check sees the sentinel after a supersede) leaves LLMHelper's generator suspended inside `reaskAfterMidAnswerFailure`.
- In practice it is bounded: the supersede aborts `answerAbort`, and `stopOnAbort` aborts the request. But the generator never runs its `finally`.
- A7 tests this stop only at the LLMHelper level, not through `restartable`.
- Fix:

```ts
onRestart();
let passed = false;
try { yield ANSWER_RESTART; passed = true; } finally { if (!passed) await raw.return(undefined); }
```

- Test: in the midAnswerRestart suite, stop the `generateStream` consumer on the sentinel with no signal abort, then assert `signals[1].aborted === true`.

**M2. A death after the visible answer is complete, or before any visible text, now waits on the re-ask.**
- Location: `electron/LLMHelper.ts`, `deliverWithMidAnswerReask` (~L3740).
- (a) If the winner dies after its spoken text is complete (for example during the trailing `__MORE__` offers block, or an end-of-stream "Incomplete JSON segment"), a complete answer is wiped and rewritten 3–8 s later. That is still one answer, but the candidate may already be reading it. Today the same case shows the whole answer plus failure text.
- (b) If it dies inside the cue block (nothing visible), there are two cases:
  - re-ask succeeds: this is fine, and better than today's redirect, which uses the behavioral prompt;
  - re-ask fails or hits the deadline: the original error reaches `withVerbalFallback` with `started=false`, and the pre-token redirect then runs. It goes to the model that just failed the re-ask, up to about 8 s later than today.
- Both cases are rare (11-17 had one death, 4 words in).
- Follow-up (not today):
  - for (a), skip the re-ask when the dead stream already yielded its offers sentinel, or N words;
  - for (b), let a pre-visible death fall through to the existing redirect.

**M3. Residual from review I2, unchanged.**
- `lastChunkAt` times the dead stream's last RAW chunk. QB1 counts from the last VISIBLE token, which can be earlier when filters held text. The deadline also bounds only the re-ask's first raw chunk, not its first visible token, which comes after its cue block.
- If another turn is queued and QB1 fires during the re-ask, the turn ends `aborted`:
  - no `[Answer] full:` line;
  - the partial stays on screen.
- That is worse than today's partial plus failure text.
- Live data: 3.1-lite LOW first text was 2.9 and 3.8 s; the re-ask's first token took 5062 ms. Two earlier technical runs hit the 8 s deadline and fell back cleanly.
- No code change today. Count it in the flight note if a `verbal re-ask:` line ever appears next to a `release reason=stall` line.

## Not shown

- I did not re-run root tsc, the build, the dist markers or the live probe; I rely on the Task 10/11 reports and the controller's facts. Those facts: behavioral PASS; technical PASS on the re-run at a 5062 ms first token, after 2 deadline fallbacks while 3.1-lite was slow.
- Not exercised live: IPC → arbiter → renderer on a restart (unit tests only), the skip branch, and the QB1 interaction.
- I did not run the mutation calibrations myself.
- B, F and G1 were not re-reviewed beyond checking that they do not interact with A. They do not: they touch separate code, and B's line sits before the `won by` line.
