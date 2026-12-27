# T2 review: the answer guard on typed and screenshot answers (54fc8817..703f9d2e)

Reviewer: Opus, read-only. Ran: the two new test files (31/31 pass), `tsc -p electron/tsconfig.json` (6 errors, none in the new files), and a synthetic probe through the implementer's own bundle `t2/guardchat.bundle.cjs` (scratchpad probe, invented sentences, no stored text). The probe output is quoted below.

## What holds
- The wrap in gemini-chat-stream (ipcHandlers.ts:625) is the one point all three branches go through. Done, error and supersede each still fire once:
  - Done: the trip is caught inside guardChatStream, so the no-answer arrives as a normal `gemini-stream-token` and then `gemini-stream-done` fires once.
  - Error: errors other than a trip are re-thrown into the existing catch, and the "source error propagates" test covers it.
  - Supersede: the old loop still returns at its next released token. An aborted source ends or throws into the existing `_chatStreamId` check, so no stale error event is sent.
- Clean heads are not held. A clean head classed "none" is released on chunk 1. A clean head that starts with a trigger ("User…", "{", "json") waits only until its first sentence end. Pass-through output is the same bytes, only regrouped into fewer chunks.
- The switch is read on every call. `'0'` means `yield* source` / `return text`, unchanged. A bad value throws:
  - stream: the throw comes at the first `next()`, inside the handler's try, so the user sees a `gemini-stream-error` that names the variable;
  - gemini-chat / analyze-image-file: the invoke rejects;
  - startup: main.ts:3837 already refuses to start.
- The no-answer text is the spoken path's own words (`NO_ANSWER_SENTINEL`). The log line has the spoken path's shape plus `path=`.
- Screenshot cues spoken hands-free go through `runWhatShouldISay` and then `WhatToAnswerLLM.generateStream` (IntelligenceEngine.ts:506), which is already guarded. The implementer's claim holds.

## Findings

### B1 (blocking): on typed paths the guard throws away real answers, and its calibration never covered these paths
- **Where:** electron/llm/answerGuardChat.ts:46 (final trip shows the no-answer), together with ipcHandlers.ts:625 (now on by default for every typed chat, including the meeting-recall and global chat overlays).
- **Probe:** synthetic text through the real `guardChatText`:

  | Probe text (invented) | Result |
  |---|---|
  | `The interviewer asked about your experience with distributed systems…` (one paragraph) | `trip kind=meta_subject action=final`, whole answer replaced by the no-answer |
  | `The interviewer is asking whether you can scale this…` | final, replaced |
  | A json code block opening with `{ "error": {…` (answer to "show me an error response") | `kind=error_object action=final`, replaced. LEAD strips the backticks, so the fence does not protect it. |
  | `The user wants a Python function.\nHere is one: ```…``` ` (single newlines, no blank line) | final, the whole code answer lost |
  | clean control | pass, same bytes |

- **Scenario:**
  - MeetingChatOverlay.tsx:388/445 tells the model "Be concise (2-4 sentences)… like a human recalling". So "What did the interviewer ask about databases?" is answered "The interviewer asked…" as one paragraph, and the user gets `[No answer — answer guard: meta_subject — ask again]`.
  - Asking again gives the same result, and the raw text cannot be recovered.
  - In streaming, a meta head with no blank line holds the WHOLE answer back. The user sees nothing until the stream ends, then sees the no-answer. The `ceiling = the stream's length` comment in answerGuard.ts was written for short spoken answers.
- **Why the evidence does not cover it:**
  - The calibration (11/11, 0/6,218) is on spoken answers, where third-person meta wording is never the right answer. On typed questions and meeting recall it often is.
  - The only BEFORE hit (id=200) was never checked as a true or false positive. The report reads it as "the gap was real" from the classifier alone.
  - "0 clean answers changed" covers only answers the classifier already calls clean, so it cannot detect this.
- **Fix:**
  1. Have the one stored hit (id=200) judged true or false positive, recording only the verdict, not the text.
  2. Until the typed paths have their own calibration, do not let a final trip on them destroy text. A meta_subject final with nothing left should pass the original text through, logged `action=final-raw`. Alternatively, keep the guard off for the recall overlays (custom system prompt with `skipSystemPrompt`).
  3. Make error_object final only when the whole answer is the error object, not when it is a code block.
  4. Add these four shapes as tests.
  5. The guard patterns stay unchanged; this is a change to the wrapper's policy.

### I1 (important): code-hint, brainstorm and follow-up refine are unguarded, and they reach the same models
- **Where:**
  - electron/IntelligenceEngine.ts:980 (runCodeHint), 1051 (runBrainstorm), 670 (runFollowUp);
  - the IPC entry points: ipcHandlers.ts `generate-code-hint`, `generate-brainstorm`, `generate-follow-up`.
- **Scenario:**
  - CodeHintLLM, BrainstormLLM and FollowUpLLM all `yield* llmHelper.streamChat(...)`. That is the same router as the typed path, so Qwen4 is reached the same way.
  - Their tokens go to `suggested_answer_token` / `refined_answer_token`, the main answer bubble, with labels "Code Hint" and "Brainstorming Approaches".
  - Code hint and brainstorm are screenshot answers in all but name: they use the attached images or the screenshot queue. The renderer calls them from NativelyInterface.tsx:1400/1435 and Queue.tsx:289/297. A Qwen4 planning head would show raw there.
- **Out of scope for now:** recap, clarify, follow-up-questions and the rag:query-* streams are not answers to a question. They can come later.
- **Fix:** wrap the three `stream` values in `guardChatStream(..., 'screenshot' | 'typed')`, one line each in IntelligenceEngine. Only after B1's policy is settled, because code-hint output is code-heavy and B1's error_object case applies most there. Add a source pin or an engine test for each.

### M1 (minor): the no-answer text is stored as an answer
- **Where:** ipcHandlers.ts:651-653.
- **What happens:**
  - `[No answer — …]` goes into session history. `getFormattedContext` then feeds it to the next typed or spoken prompt as an assistant turn (screenshot turns exclude assistant history).
  - It becomes `getLastAssistantMessage`, so a following "Expand"/"Rephrase" (runFollowUp) refines the no-answer.
  - `logUsage('chat')` records it as an answer.
- **Why minor:** the spoken path stores it too (IntelligenceEngine.ts:591-597 only marks it as failed). The phone mirror showing it is correct, because the user should see it.
- **Fix:** skip `addAssistantMessage`/`logUsage` when `fullResponse.trimStart().startsWith(NO_ANSWER_SENTINEL)`, with a test.

### M2 (minor): gemini-chat and analyze-image-file are covered only by source pins, but the renderer cannot reach them
- **Where:** ipcHandlers.ts:407, 416.
- **What I found:**
  - preload.ts exposes no `gemini-chat` invoke at all.
  - `analyzeImageFile` is exposed (preload.ts:492), but nothing in `src/` calls it.
  - So both wraps are defensive only. The source pins (a regex on the handler text) fail when the wiring is removed, which the mutation showed. They would still pass if the guarded value were never used, e.g. computed and then discarded.
- **Note:** the guard switch is read after the paid model call there, so a bad value wastes one call before refusing. Startup already refuses, so this is cosmetic.
- **Fix:** nothing needed for dead paths. If either is revived, add a real-handler test like ipcHandlers.typedGuard.test.ts.

### M3 (minor): the real-handler test does not check the event counts, or the screenshot branch
- **Where:** electron/ipcHandlers.typedGuard.test.ts.
- **Gaps:**
  - It checks the bubble text but not that `gemini-stream-done` was sent exactly once and `gemini-stream-error` never, in the final-trip case. That is point 2 of the request.
  - It only exercises the typed-verbal branch. The streamChat/screenshot branch, where the model-source sentinel comes first, is covered only by the module test.
- **Fix:** assert the done and error counts. Add one case with `imagePaths` through `streamChat` that checks the sentinel still becomes `gemini-stream-source` and the planning head is stripped.

### M4 (minor): sentinels are delayed while the guard holds or after it decides
- **Where:** answerGuardChat.ts:27.
- **What happens:**
  - A `__model_source:…__` that arrives mid-stream is queued until the next text chunk is pulled, and only then sent.
  - The same delay applies while the head is held, and a hedge or fallback label is emitted late.
  - The bubble's bytes do not change; only when the model label appears.
- **Fix:** none needed. If the timing matters, yield queued sentinels from textOnly once the guard has decided.

### M5 (minor): the trip log names no model
- **Where:** answerGuardChat.ts:33.
- **What happens:** the spoken trip line carries `model=`, the typed one does not. With Qwen4 able to answer here, a typed trip cannot be put down to a model from the log alone.
- **Fix:** take the latest sentinel label and append `model=<label>`.

## Not shown
- Nothing was run live. The app and the real models were not started, per the brief.
- The probe used the implementer's bundle, not a fresh build of 703f9d2e. Its behaviour matches the committed source I read.
- The true or false status of id=200 is unknown: the stored text was deleted, and I would not print it anyway.
- The rate of B1 false positives on real typed traffic is unmeasured. 66 stored answers is too small a sample to show it, either way.

Spec: FAIL
Quality: CHANGES

---

# Re-review 1 (fix round 1, 703f9d2e..093d73f1)

Reviewer: Opus, read-only. What I ran:
- A fresh esbuild bundle of the committed `answerGuardChat.ts`, built in the scratchpad, not the implementer's bundle.
- My round-0 probes plus six more, each fed as 1, 2 and 3 chunk splits.
- Tests: `answerGuard.test.ts` (52), `WhatToAnswerLLM.guard.test.ts` (22), `answerGuardChat.test.ts` (43), `ipcHandlers.typedGuard.test.ts` (5) and all 10 `IntelligenceEngine.*.test.ts` files. 14 files, 193/193 pass.
- tsc: the same 6 pre-existing errors.

## (a) B1: CLOSED
| Probe (invented text) | Round 0 | Round 1 |
|---|---|---|
| Recall "The interviewer asked about…" (one paragraph) | replaced by the no-answer | byte-identical, `action=observe`; first chunk released at pull 1 (not held) |
| "The interviewer is asking whether…" | replaced | byte-identical, observe |
| json fence that opens `{ "error": …` | replaced | byte-identical, `pass` (fence is content) |
| Planning + code, no blank line ("The user wants…") | whole answer lost | byte-identical, observe |
| "Thinking…" + code, no blank line | (n/a) | byte-identical, `final-passthrough` |
| Unfenced `{"error": …}` | replaced | byte-identical, `final-passthrough` |
| "Thinking…\n\n" + answer | (n/a) | stripped to the answer (the only shape still changed) |
| clean control | same | same |

Stream behaviour, checked directly:
- `return()` closes the source, both normally and during a final-trip passthrough.
- An error from the source during the passthrough still propagates.
- With the guard off, output is identical to the input.
- A bad switch value throws on the first `next()`.

## (b) Spoken path: UNCHANGED
- `answerGuard.test.ts`, `WhatToAnswerLLM.ts` and `WhatToAnswerLLM.guard.test.ts` are byte-unchanged across 703f9d2e..093d73f1 (`git diff --quiet`). Both test files are green.
- The new core options are all opt-in:
  - `ignoreKinds` is undefined, so `kind === found`;
  - `triggerState(head, false)` skips nothing;
  - the fence check is gated on `ctl.fenceIsContent`.
- WhatToAnswerLLM passes none of them, so with no options the core runs exactly as before.
- The new "core options leave the spoken path as it was" test pins this too.

## (c) I1: CLOSED, once-semantics intact
- **Wiring:** `runFollowUp` ('typed', IntelligenceEngine.ts:665), `runCodeHint` ('screenshot', :976) and `runBrainstorm` ('screenshot', :1054) now wrap their `stream`, and the wrapped value is the one each loop iterates.
- **Done:** `suggested_answer` / `refined_answer` are emitted after the loop, as before. The wrapper adds no extra end; a final trip now continues the same stream rather than ending it.
- **Error:** errors other than a trip are re-thrown into each method's existing `catch`, which emits `'error'` once. CodeHintLLM and BrainstormLLM already catch internally and yield fallback text, which is clean and passes.
- **Supersede:** each path stops its stream through the wrapper and the source is closed:
  - `runFollowUp` and `runBrainstorm` call `await stream.return(undefined)` and then `break`;
  - `runCodeHint` uses `break`, so for-await calls `return()`.

  Probed: `return()` reaches the wrapper's `finally`, which calls `it.return()`, and the source is closed. A second `return()` from the `break` is a no-op on a finished generator.
- **Bad switch value:** these three paths now emit `'error'` instead of running. That is loud, and startup refuses such a value first anyway.

## (d) Source pins for the three engine paths: enough to merge, but one behavioural test is recommended (minor)
- **Why the pins suffice:**
  - The implementer's mutations show each pin fails when its path is unwired.
  - The semantics the wrapper adds (early stop, explicit `return()`, error propagation, passthrough) are tested at module level on the same function.
- **Why one behavioural test is still worth adding:**
  - The pin comment says IntelligenceEngine "has no unit harness". That is not true: there are 10 `IntelligenceEngine.*.test.ts` files that build the engine with injected LLMs.
  - The runCodeHint pin checks the pattern only somewhere between `async runCodeHint` and the loop. It would still pass if the guarded generator were built but the loop iterated something else.
- **Fix:** add one cheap test. Run `runCodeHint` with a fake `codeHintLLM` yielding `'Thinking...\n\n'` and then an answer. Assert that the joined `suggested_answer_token` text is the answer, `suggested_answer` fires once and `'error'` never fires.

## New findings
- **m6 (minor), electron/llm/answerGuard.ts (FENCE_START): the regex has a typo.** It is `/^s*(?:```|~~~)/` (a literal `s*`); it should be `/^\s*/`.
  - Effect: a fence with any leading whitespace or newline is not treated as content. It trips `error_object` and then passes through.
  - Probe: `json_fence_leading_newline` and `json_fence_leading_spaces` both log `trip kind=error_object action=final-passthrough` and come out byte-identical.
  - So no bytes change; the cost is false trip lines in the logs and diag counts.
  - Fix: `\s`, plus a test with a leading `\n`.
- **m7 (minor), the guard still holds a "Thinking…" head with no blank line for the whole stream** (`dropping` waits for a blank line), then passes everything through at the end.
  - Effect: for that shape on a long typed or code answer, the user sees nothing until generation ends. Bytes are not lost.
  - Rare, and it is a real planning head.
  - Fix (optional): on these paths, give up dropping after N characters (e.g. `GUARD_HEAD_CHARS * 4`) and pass through.

## Residual risk to report upward (not a defect, a consequence of the ruling)
- On typed and screenshot paths the guard now changes bytes only for a "Thinking…" head followed by a blank line. Everything else is observed or passed through.
- The one real stored typed hit (id=200) was judged a TRUE positive planning head. The judgment was structural, not read. It would still show raw.
- `action=observe` lines make the rate measurable. Whether to act on meta_subject on typed paths needs a typed-path calibration set.
- Still open from round 0: M3 (screenshot-branch handler test), M4 (sentinel timing) and M5 (`model=` in the log). All minor.

## Not shown
- No live app or model run.
- The probes are invented text. The stored-answer replay is the implementer's: I did not re-run it, and its data has been deleted.

Spec: PASS
Quality: APPROVED (with minors m6, m7 and the (d) behavioural test recommended)
