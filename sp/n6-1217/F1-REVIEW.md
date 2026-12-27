# F1 review: empty-ended primary is redirected (RH09), commits 9b95c010 + ea1bc644

Reviewer: Opus (fresh). Worktree wt-n5 at ea1bc644. Tree left clean (`git status --short` empty).

## Verdict: APPROVE WITH NITS

The RH09 path redirects end to end through the real hedge and the real filter chain. The ruling is followed: a redirect happens only when
the RAW primary carried model text. Whitespace-only and both-legs-empty keep today's handling, and the hedgeBaseline pins pass unchanged.
Nothing below blocks the flight. Findings 1 and 2 are real but narrow losses on rare paths.

## Evidence
- Targeted run (WhatToAnswerLLM*, verbalStreamFilter, streamTaps, hedgeBaseline*): 17 files, 277/277 pass.
- Mutant (my own): with `&& !answerSignal?.aborted` removed at WhatToAnswerLLM.ts:112, test 5 goes red (SDK asked twice), so test 5
  really pins the abort check. Restored with `git checkout`.
- Throwaway probe (untracked test file, deleted afterwards) over the real LLMHelper + filters, SDK stubbed:
  - P1. Cue-rule question (comma, 16 words). Primary offers-only. Fallback `__CUES__` 2 lines + text + its own `__MORE__`. Result:
    `onCues` called once with `[]`, `onSuggestions` called once with the PRIMARY's 2 offers, spoken = fallback text, models asked
    3.5-lite then 3.1-lite.
  - P2. 3.5-lite shows text, dies mid-answer, the re-ask (3.1-lite) is offers-only. Result: chunks end at `__answer_restart__`. No
    redirect, 2 SDK calls.

## Checked and correct
- **Redirect target.** `answering` is set inside nameStallSwitch's `watch()` when the raw hedge label passes through the filter (line ~155).
  The re-announcement itself is never yielded, but that does not matter here.
  - 3.5-lite won: redirect to 3.1-lite (test 1, log line names it).
  - 3.1-lite won as the back: redirect to 3.5-lite.
  - qwen-local won (label `qwen-local (hedge)`, matched by HEDGE_WINNER `\S+`): redirect to 3.5-lite. That is a 'redirect' round with
    3.5-lite in front. `qwenTried` already holds the signal, so no second Qwen leg runs (one leg per answer). Only the guard-retry path
    deletes `qwenTried`, and it is untouched.
  - Gemma or 'Gemini Flash' handover: redirect to 3.5-lite. Same pairing as the existing pre-token path.
- **Per-stream flag.** `rawText` is a `const` per generateStream call (line 546). It wraps only the primary rawStream and is read once
  after the primary ends. The fallback is not tapped, and nothing leaks to the next answer. Other withVerbalFallback callers: none.
  An omitted `rawText` means no redirect.
- **Label regex.** `/__model_source:[^_]*__/g` matches every label LLMHelper yields (lines 3203, 3291, 3334, 3563, 3763, 3998). All are
  whole chunks with no `_` in the name, the same contract stripModelSentinel and the engine rely on.
- **Answer guard.** In the primary, `mode()` is always 'retry' (trips 0, shown false, redirected false). So a trip throws into the
  existing catch, and a 'final' trip is rethrown. 'strip' leaving nothing cannot reach the new branch. For the offers-only head the guard
  passes: LEAD drops the `__`, and 'MORE__' is no trigger. On the redirect, `gst.redirected` = true, so the fallback's meta head is
  stripped, not refused (M1).
- **One redirect.** The new branch sits outside the try, so a fallback failure propagates to generateStream's catch, which yields the
  `both the primary model and the <fallback> fallback failed` sentinel. A fallback that ends empty falls through to today's empty end
  (test 3: 2 calls). The catch path now ends in `return`, which is the same behaviour as before.
- **Supersede and abort.** Engine `stream.return()` exits at the suspended yield, so the new branch never runs. An aborted signal is
  checked (test 5 pins it, mutant above). The cap (DEFAULT_ANSWER_CAP_MS 30 s) is disarmed only by a visible token in the engine
  (IntelligenceEngine.ts:562/572). It stays armed across the redirect, so the fallback has whatever is left of the 30 s. A cap firing
  during the fallback goes AnswerTimeoutError → "ask again" sentinel. There is no second wait.
- **tapFirstToken / cutAtWordBudget.** Nothing non-sentinel reaches them from an offers-only primary, so `gst.shown` stays false. The
  budget line is written once, at the end, counting fallback words only.
- **Untouched paths.** The typed-chat path (no answerSignal, no withVerbalFallback) is untouched. LLMHelper, the guard and the filters
  are unchanged. The stall-race path (hedge off) gets the same treatment through STALL_SWITCH.

## Findings (by severity)

1. **Minor: a redirected answer loses its cues when the cue rule was sent.** WhatToAnswerLLM.ts:493-499 (onCuesOnce) with the new
   branch at :112.
   - Cause: the offers-only primary's stripCueBlock decides "no block" and reports `[]`. The guard passes and forwards it, so `cuesSent`
     becomes true. The fallback's real cue block is then swallowed.
   - Scenario (probe P1): a long multi-part question with the cue rule sent, where 3.5-lite writes only `__MORE__`. The engine logs
     `[Answer] cues: []` and the redirected answer shows no cues, although 3.1-lite wrote two.
   - The restart path already resets `cuesSent` for the same reason (line 552). The brief said "set nothing else", so this is a
     coordinator call. The fix would be to reset `cuesSent` in the new branch only when the primary reported an empty list.
   - The offers side is acceptable: the primary's offers are shown and the fallback's are dropped (probe P1), so `onSuggestions` still
     fires once.
2. **Minor: `visible` is not reset at ANSWER_RESTART.** WhatToAnswerLLM.ts:88-92.
   - Scenario (probe P2): the hedge winner shows text, then dies mid-answer. LLMHelper re-asks the other Flash Lite, and the re-ask
     writes only `__MORE__`.
   - The engine voids the shown text at the sentinel (`fullAnswer = ''`). `visible` is still true from the dead stream, so no redirect
     runs, and the turn ends "Could you repeat that?", the RH09 symptom again.
   - It needs two failures in one answer, so it is rare. Resetting `visible = false` on the ANSWER_RESTART chunk would cover it. The
     brief did not ask for it.
3. **Nit: test 6 is weak.** WhatToAnswerLLM.hedgeRedirect.test.ts:182.
   - `toBeLessThanOrEqual(1)` also passes with 0 calls, and the test does not check whose offers are shown.
   - `toHaveBeenCalledTimes(1)` plus an assertion on the labels would pin today's behaviour (the primary's offers).
   - No test runs with the cue rule sent (all use the 5-word question), which is why finding 1 went unseen.
4. **Nit: the "visible" threshold is 1 non-whitespace character; the engine's failure threshold is `trim().length < 5`**
   (IntelligenceEngine.ts placeholder check).
   - Scenario: a primary whose filtered output is a stray 1-4 character remnant (for example "-" or "OK") after an offers block. No
     redirect runs, and the turn still ends "Could you repeat that?".
   - This matches the brief's definition. It is noted only as a residual gap.
5. **Nit: the label-strip predicate is duplicated** at :92 and :124. The two copies differ only in the `chunk &&` guard. A shared helper
   would keep them from drifting. Cosmetic.

## Not shown
- A live flight of the RH09 shape. The tests and probes stub the SDK; the real filter chain and hedge run.
- The 3.1-lite-won and qwen-local-won redirect targets were verified by reading, not by a test.
- The engine's handling of a whitespace chunk before an offers block was not exercised. It disarms the cap and emits "\n" (not a
  regression).
- I did not re-run the full suite. The implementer reports 210 files / 3085 tests passed, 0 failed.
