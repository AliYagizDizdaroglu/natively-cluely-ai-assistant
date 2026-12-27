# F1 report: empty-ended primary is redirected (RH09)

Status: DONE_WITH_CONCERNS. Commit 9b95c010 on night/n5-1216 (worktree wt-n5).

## Change
- electron/llm/WhatToAnswerLLM.ts, withVerbalFallback (~lines 82-117): new `visible` flag (non-whitespace text after removing
  `__model_source:..__` labels; ANSWER_RESTART does not count). After the try/catch (the catch now ends with `return`), a clean end with
  `!visible && !answerSignal?.aborted` runs pickFallback(), logs
  `[WhatToAnswerLLM] verbal primary ended with no answer text — redirecting to <model>` + diagLog, yields the `(fallback)` label,
  then `yield* makeFallback(model)`. Placed OUTSIDE the try so a fallback failure is not redirected again (one redirect only).
- `started` and the pre-token failure path are unchanged. gst.redirected is set by pickFallback. The offers/cues once-guards already
  cover the fallback stream (test 6).

## What reaches withVerbalFallback
- Offers-only primary: NOTHING (no chunk at all; nameStallSwitch announces only ahead of a filtered chunk, and the filter yields none).
- Whitespace-only primary: the hedge label `__model_source:gemini-3.5-flash-lite (hedge)__` followed by the whitespace chunk `"   \n  "`.
  So a label can reach it ahead of nothing and must not count as content (verified: with `.trim()` alone, test 2 fails).

## Tests (electron/llm/WhatToAnswerLLM.hedgeRedirect.test.ts, 6 new, plus an `afterFirstLeg` hook in the SDK stub)
1. offers-only -> redirect, label, log line: FAIL before, pass after
2. whitespace-only -> redirect: FAIL before, pass after
3. both empty -> exactly 2 SDK calls, nothing spoken: FAIL before (only 1 call), pass after
4. real text -> no redirect: pass before and after (regression pin)
5. aborted + empty -> no redirect: pass before and after (pin)
6. onSuggestions <= 1 call: pass before and after (pin)
Break on purpose: pre-fix run = tests 1-3 red; mutant (label not stripped) = test 2 red; restored.

## Results
- Affected file: 10/10 pass. tsc -p electron/tsconfig.json: no error in WhatToAnswerLLM*.ts (one TS7011 in my test, fixed).
- Full suite: 204 files passed / 4 failed / 3 skipped; 2975 tests passed / 4 failed / 76 skipped. Failing:
  - hedgeBaseline.test.ts: "T1: flag off equals the f5179279 baseline > every hedge scenario ..." (CAUSED BY THIS CHANGE, see concern)
  - hedgeBaseline.guardOn.test.ts: "guard ON equals the f5179279 baseline outside its own lines > every hedge scenario ..." (same cause)
  - ChipDeduper.paraphraseReplay.test.ts: "G1 paraphrase replay over the recorded runs > flag off reproduces ..." (likely pre-existing; not compared)
  - interviewerTurn.reviveReplay.test.ts: "RP3 ... the flag-on arm does revive the two recorded losses" (likely pre-existing; not compared)

## Concern
- The baseline scenario "both-empty" (hedge: front empty, back empty, "no answer") now redirects once more, re-asking both models
  (extra SDK calls, then budget words=2 from the redirect round) instead of ending with words=0. That is the brief's behaviour (a
  clean empty end redirects), but it re-asks the model that already came back empty, and 2 baseline pins were not updated (outside the brief).
  Decide: update those baselines, or skip the redirect when the hedge already tried both legs.

## Round 2 (coordinator ruling: keep the hedge's both-empty "no answer")
- Rule narrowed: redirect on a clean empty end only when the PRIMARY raw stream carried model text (the filters removed everything).
  New `tapRawText` (WhatToAnswerLLM.ts) wraps rawStream and sets `rawText.seen` on the first chunk with non-whitespace text after
  stripping `__model_source:..__` labels (ANSWER_RESTART excluded); withVerbalFallback takes `rawText` as a last parameter and requires `rawText?.seen`.
  LLMHelper untouched.
- Tests: 2 changed to "whitespace-only -> NOT redirected, 1 SDK call, no log line"; new 2b "no chunks at all (hedge both-empty) -> its own
  two legs only (2 calls), no redirect line"; 1, 3, 4, 5, 6 unchanged.
- Break on purpose (tap never sets `seen`): tests 1 and 3 red, restored. 
- hedgeBaseline.test.ts and hedgeBaseline.guardOn.test.ts unchanged and pass.
- Full suite with NATIVELY_RUNS_DIR set: 210 files passed / 1 skipped; 3085 tests passed / 10 skipped; 0 failed. tsc: no error in WhatToAnswerLLM*.ts.
- Not exercised: a primary whose raw stream had text only in a label-joined chunk (e.g. label glued to words) is covered by the regex but has no dedicated test.

## Round 3 (Opus review: findings 1 and 3)
- Finding 1: withVerbalFallback takes a last optional `onEmptyEndRedirect`, called just before the empty-end redirect; generateStream passes
  `() => { cuesSent = false; }` (same re-open as the restart path). The offers guard is untouched. Only the empty-end redirect re-opens it
  (the pre-token-failure path is unchanged).
- Test 7 (cue rule sent, offers-only primary, fallback writes cue block + answer): FAILED before (onCues got only `[]`), passes after. Note onCues is
  called twice: the primary's empty report, then the fallback's real cues exactly once, last (same as the restart path); the test asserts that.
- Finding 3: test 6 now asserts onSuggestions fires exactly once, with the PRIMARY's offers ("vnode count"), not the fallback's.
- Affected WhatToAnswerLLM* + hedgeBaseline files: 100 tests pass. Full suite (NATIVELY_RUNS_DIR set): 210 files passed / 1 skipped; 3086 tests passed / 10 skipped; 0 failed. tsc: no error in WhatToAnswerLLM*.ts.
- Findings 2, 4, 5 left alone (parked).
