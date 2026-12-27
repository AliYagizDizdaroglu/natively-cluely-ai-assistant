# Review: SPEC-qwen-fallback.md (independent, read-only)

Reviewer: Opus, 2026-11-25. Code read at MAIN `fix/coding-style-suffix-all-gemini` = f5179279 (matches the spec's base). No app run, no model or network call, no captured prompt or answer printed. Counts below were taken from run folders with node one-liners. The one-liners printed counts only, and the regexes were calibrated on synthetic lines (2 of 3 expected hits).

## Verdict: READY_WITH_FIXES

The design is sound, and most code claims check out. Every hedge/redirect/cap fact in section 0 matches LLMHelper.ts 3488-3720 and WhatToAnswerLLM.ts 71-138 and 446-497. These also check out:
- the filter-chain order;
- `HEDGE_WINNER`;
- the `won by` format;
- the 11-24 stall lines 1940/3606/4634 (each: `back started at 2505ms reason=trigger`, then the cap) and line 4852;
- `firstTokenTimeoutMs()` = 10000 at LOW;
- the `parseDrill` gate order;
- the shadow's OPTIONS / `think:false` / `keep_alive '30m'`.

Four things must change before implementation:
- the flight grading path the spec names is the wrong tool (F1);
- cold-model handling makes the production fallback fail on its first real use (F2);
- the flight plan (shadow ON + fallback ON) is neither exercised by the drill nor measurable as specified (F3);
- several state-machine edges are undefined (F4-F9).

None needs a redesign.

## Findings

**F1 (MAJOR): the grading path named in section 4 is not the one flights use, so `qwen-local` answers would be graded but NOT countable separately.**
- `score-b1.mjs`'s K1 rule (`R4.models`, line 36) applies only under `--label b1-final-r4`/`-r6` (lines 296, 601, 666).
- The 11-17 to 11-24 flights are graded through `interview60.judge.mjs` plus the lab `fix-112x/grade-112x/tally.mjs` + `merge-112x.cjs`. Neither carries a per-pair answering model. `judge.mjs` sets `model` only for answers-pass items (line 216).
- The approved design says "export + grading count it separately". Section 4/R6 instead declares no export change.

Required spec change:
- (a) Name the real path. Add a per-pair `answeredBy` to the grading pairs: the last `[Main] answer source: <m> (hedge)` line between the pair's `[Main] dispatch: answer` and its `[Answer] full:`. Note that every answer first logs the head label `[Main] answer source: gemini-3.1-flash-lite`, so take the hedge-suffixed line, not the first one.
- (b) The tally prints acceptable/wrong/no-answer split by `answeredBy`, plus a row `qwen-local n=<k>`. Calibrate it on a run with a known 3.1/3.5 split.
- (c) Either add the source to the interview record/export, or record the deviation from the approved design for the user to accept.
- Keep the `score-b1.mjs` edit only if an r-label flight is planned. It is a pinned, registered scorer (sha pins), so editing it needs an amendment.

**F2 (MAJOR): a cold model makes the production fallback fail at first use; the spec has no warm-up.**
- With the shadow off (production), Qwen is called only on failures. With `keep_alive 30m`, the model is almost always unloaded when a failure comes. The first call takes 21-53 s (B1), and the 6 s deadline aborts it. So the first rescue of a meeting fails silently, which is exactly when it is needed.
- R7 records this, but for a leg meant to become the default backup it is a defect, not a residual.
- Also unproven: whether Ollama keeps loading after the client aborts mid-load. If it does not, every rescue stays cold.

Required spec change:
- When the flag is on, at meeting start, send one load-only request (Ollama `/api/generate` with `model` and `keep_alive`, no prompt). Log `[LLMHelper] qwen warm: ok <ms>` or `qwen warm: failed <msg>`. The warm-up must never block meeting start.
- Hold the model with a meeting-length `keep_alive` (or re-warm every 25 min while a meeting is active).
- Add a spike before the build: abort a cold request at 6 s, then call again at +30 s, and record whether the second call is warm.
- Name the VRAM cost of keeping the 27B Q3 model loaded for the whole meeting.
- Add a test: flag on + meeting start sends exactly one warm request; flag off sends none.

**F3 (MAJOR): the flight configuration (fallback ON + shadow ON, PLAN-1125 "User answers") is never exercised live, and its Qwen TTFT would be flattered.**
- The drill smoke runs with the shadow OFF (section 7 run conditions), so the preemption path (section 8) is live-unproven going into the flight.
- With the shadow ON, Ollama may already hold the identical prompt prefix (the shadow sends the same strings at t0), so leg TTFT and Qwen's win share in the flight would not match production. That breaks "measurability" for the default-backup decision.
- While the breaker is open, the shadow starts at t0 and is preempted at 2.5 s on every answer. The shadow records the user wants graded would then be lost for the whole open window.

Required spec change:
- (a) The leg's done line logs Ollama's `prompt_eval_count` and `prompt_eval_ms` (`qwen leg: done promptTok=<n> promptMs=<ms> evalTok=<n>`), so a cache hit is visible per answer.
- (b) While the breaker is open, do not start the shadow: record `skipped: 'breaker-back'`. The in-app leg is the Qwen answer for that item.
- (c) Either fly with the shadow OFF, or add a second short drill arm with the shadow ON and a QF row counting `preempted by fallback` lines.
- (d) The flight report splits Qwen leg TTFT by "shadow ran on this answer: yes/no".

**F4 (MAJOR): the three-leg race is under-specified in the places the current code assumes two legs.**
Today the code computes `loser = winner.leg === front ? back : front`, sets `other=` from one loser, and reads `front.settled!, back.settled!` in the no-winner branch. Required spec text:
- (a) On a winner, every non-winning leg that has not settled is aborted. A Qwen loser logs `qwen leg: aborted reason=lost`.
- (b) `other=` keeps naming the Gemini non-winner (or, when Qwen wins, the earlier-started Gemini leg). The Qwen leg's state is logged only on its own `qwen leg:` line. State that this is the format the readers keep.
- (c) With no winner, the thrown error is always a Gemini leg's error (front first, then back), never Qwen's. This holds under S and under breaker-back too, so the redirect text and `NO_ANSWER_SENTINEL` never name an Ollama fetch error.
- (d) `endOnAbort` takes the Qwen leg too, and the gate is released in the leg's `finally` on every path.
- (e) The S timer is cleared when the race resolves (winner, all-dead or abort). Its callback re-checks that no leg has `settled.kind === 'token'`, so a same-tick Gemini token cannot start a Qwen leg or count a breaker (b) failure.

**F5 (MAJOR): the 6 s first-token deadline must not outlive the first token, and closing the leg must abort the fetch.**
- As written ("plain AbortController plus setTimeout"), the deadline is not said to be cleared at the first token. Not clearing it would cut a streaming Qwen answer at request+6 s.
- `cutAtWordBudget` returns at 200 words. A supersede, or the consumer's `.return()`, must reach the fetch. Otherwise a runaway reply (B1 saw 996 eval tokens, `num_predict` 1024) keeps the GPU busy, and the next answer's leg gets `gate-held`.

Required spec change: `ollamaChatStream` clears the deadline at the first non-empty piece and aborts its fetch in `finally`. Add tests: (i) a Qwen winner still streaming at request+8 s is not aborted; (ii) consumer `.return()` after the first token aborts the fetch signal and releases the gate.

**F6 (MAJOR): breaker half-open and the breaker's gates are undefined.**
- In half-open, the 3.1 back is usually `aborted` (3.5 wins first) or `not-started`, and the spec says these "change nothing". The spec does not say what state follows.
- Section 2 says "every hedge whose BACK would be 3.1-lite" uses `qwen-local`. That contradicts section 1's gates: typed chat (no `answerSignal`) and image turns.

Required spec change:
- Half-open persists, with 3.1 as back on every hedge, until a counted failure (re-OPEN) or a 3.1 first token (CLOSED).
- Breaker-back is used only when all of section 1's gates hold: flag on, `answerSignal`, no images, hedge on, not tried. Otherwise the back is 3.1 as today.
- Add the typed-chat and image cases to T10/T11 with the breaker open.

**F7 (MINOR): breaker state crosses meetings.**
- The module-level count and open-until survive from one meeting to the next in the same process. Two failures at the end of one meeting plus one at the start of the next open it.
- The count resets only on a 3.1 first token, which happens only when 3.1 wins.

Required spec change: reset the breaker (count 0, CLOSED) at meeting start, and log `qwen breaker: reset (meeting start)`. Add a T9 case for it.

**F8 (MINOR): a round-1 "both empty" is never rescued, contrary to E's own rationale.**
- When both legs end empty, the hedge returns without throwing (LLMHelper ~3707). `withVerbalFallback` sees no error, so no redirect round runs, and E ("redirect round only") never fires.

Required spec change: either let E fire in round 1 when both legs ended empty (no redirect will follow), or state that it is excluded and why. Add a test either way.

**F9 (MINOR): the redirect model after a Qwen pre-visible death is undefined.**
- `nameStallSwitch` sets `answering='qwen-local'` from the raw sentinel. A Qwen winner that dies before any filtered text (for example, after only a cue block) reaches `withVerbalFallback` with `started=false`.
- `pickFallback` then returns 3.5-lite, and the Qwen cue block has already used `onCuesOnce`.

Required spec change: state that the redirect fronts 3.5-lite (the desired result while the breaker is open). Add a test, and say that the dead Qwen leg's cues stand, as today for Gemini.

**F10 (MAJOR for the smoke): QF-B is flaky by construction, and the drill smoke as armed fails D1/D2.**
- (a) `b31` errors only count when the 3.1 back actually starts. In 8% of hedges 3.5 answers before 2.5 s (verbalHedge.ts R15 note), so with `b31@20-22` there is about a 1-0.92^3 = 22% chance that OPEN never appears.
- (b) The spec says "D1 and D2 stay as they are". But `read-smoke-b1.mjs` fails D1/D2 when there is no `[Drill] router-drop` / `ear-mute` line, and the arm line sets only `NATIVELY_DRILL_GEMINI_FAIL`.
- (c) Each drill kind fires once, so one supersede of the drilled answer turns QF-E or QF-S red with no defect.

Required spec change:
- Arm `b31@20-25` and set the QF-B bar to "OPEN after the N-th COUNTED failure line".
- Keep `NATIVELY_FAULT_DRILL=router-drop@600,ear-mute@750` in the same launch, and choose ordinals that do not overlap those windows (the smoke is about 26 min and about 49 answers, not an hour).
- Arm two of each (`both@5,both@9,stall@12,stall@16`). The reader reports a drilled answer that was superseded as "not exercised", and the bar is at least one exercised per kind.
- The `[Drill] gemini-fail` line is logged once per round, not per leg.

**F11 (MINOR): drilled legs must make no SDK call.**
"The drill wraps start()'s generator" leaves open whether the real request is still made. A real 3.5 token could race the forced failure, and every drilled leg would spend quota.

Required spec change: a drilled leg never calls `streamWithGeminiModel`. Add a test assertion that the SDK call count for the drilled answer = 0.

**F12 (MINOR): T13 cannot catch the mutation it names, and T1 omits the shadow.**
- The `both` errors are "drill: forced failure", which fails the overload regex anyway. So "drill errors are counted" passes either way.
- T1 omits the shadow, but the section 8 refactor changes the shadow's code path even with the flag off. `qwenShadow.test.ts`'s last case regex-pins three LLMHelper source lines, and `resetQwenShadowForTest` must also reset the new gate.

Required spec change:
- T13 uses `stall@` (which WOULD count under (b)) to prove drill stalls are excluded.
- T1 adds a shadow-ON / flag-OFF case asserting the Ollama request body string is byte-equal to f5179279's.
- Record T1's baseline from f5179279 before any edit.
- `ollamaChatStream` never yields `''`: an empty first piece would settle the leg `empty` (the `!r.value` check in `start()`). Add a test.

**F13 (MINOR): R1's premise is not supported by the data, and T8's `## Title` outcome is known in advance.**
- Raw Qwen shadow text in the 5 b1 flights (235 records): records with any `#` character were 0/47, 0/48, 1/45, 0/48 and 0/47 (11-17, 11-19, 11-21, 11-22, 11-23). `**` appeared in 0-1 per run.
- The "raw format" b1 saw was the unfiltered `__CUES__`/`__MORE__` blocks, which the shared chain already handles.
- Gemini's spoken answers (`[Answer] full:`) had 0 line-start `#` headers in 341 answers across the 7 runs from 11-21 to 11-24.
- The chain has no `#` stage (verified: verbalStreamFilter.ts, unknownMarkerFilter.ts; only postProcessor.ts:96 strips headers, and that file is not on this path). So T8's header line is certain to survive.

Required spec change:
- Rewrite R1 with these counts.
- Drop the `## Title` line from T8, or make it an expected-survives assertion labelled as documentation.
- Keep QF-CHAIN's `#` count as an observation, not a bar.
- If a `#` strip is wanted later, the 0/341 Gemini count is the evidence that adding it to the shared chain changes no observed Gemini output.

**F14 (MINOR): latency should be stated as the user sees it, and R3's share should be stated against S + Qwen TTFT.**
- Under S, a rescued stall shows at about 10 s + 3.1 s (Qwen p50), plus the cue block: about 13-14 s, versus the cap's failure at 30 s.
- Qwen wins only the answers Gemini would have delivered after about 13 s, not after 10 s. On 11-19 that is about 10 % (p90 13974). On 11-24 the p90 of won-by was 7806 ms (n=46).
- While the breaker is open, Qwen-as-back at 2.5 s + 3.1 s will win every answer where 3.5 is slower than about 5.6 s. That is a sizeable share of an hour, not "last resort".

Required spec change: state these three numbers in R3. Add to the flight read: qwen-local share split by start reason (stall / both-failed / breaker-back).

**F15 (MINOR): small spec gaps.**
- Name the model env: does the fallback reuse `NATIVELY_QWEN_SHADOW_MODEL`, or get its own `NATIVELY_QWEN_FALLBACK_MODEL`? Put the model in the `qwen leg: start` line.
- Section 2/5 must say that the hedge's `verbal hedge: front=X back=qwen-local` line changes only while the breaker is open. QF-B reads it.
- Reset the drill ordinal at arm time.
- Residual to add: while the breaker is open, a 3.5 stall + a Qwen failure has no third leg, so the answer waits for the cap (S cannot start a second Qwen, and 3.1 is excluded).
- R4's "about 2.5 s lost" applies only when the 3.1 front stalls. A fast 503 starts the back at once (`reason=front-error`, as on 11-24 line 4856).

## Checked and correct (no change)
- The hedge's trigger, redirect and cap semantics.
- `abortRace` is used on every wait.
- `deliverWithMidAnswerReask` is skipped correctly for a Qwen winner. Its `other` mapping would mis-pair `qwen-local`.
- `answerSignal` is present only on engine generations. The typed IPC path has none.
- The `HEDGE_WINNER` / `SENTINEL_CHUNK` / engine `[^_]+` regexes accept `qwen-local (hedge)`. The Ollama tag `qwen3.8-27b:ud-q3_k_xl` contains `_` and must never be the label; the spec correctly avoids it.
- `check-smoke-cues.mjs` prints the per-model `won by` split (line 94).
- `[Drill] refused` counts as a hard failure in S-H (`read-smoke-b1.mjs` line 71).
- `[Main] answer failed turn=` exists (main.ts 2800).
- The answer queue defaults ON (`switchOn`).
- The test harness (`WhatToAnswerLLM.hedgeRedirect.test.ts`, SDK stub by call order) can host T1-T11. A "stall" plan step that honours the SDK abort signal must be added.

## Not shown
- No live behaviour was observed.
- Ollama's abort-during-load behaviour and preemption latency mid prompt-eval are unknown (F2, F3).
- Thermal behaviour beyond about 20 min is unproven (R8).
- The 11-17/11-19 claims ("2 of 2 rescues") were not re-read line by line. Only the 11-24 lines were checked.

## Re-check of rev 1 (2026-11-25, fresh Opus, read-only)

Read: SPEC-qwen-fallback.md rev 1 against MAIN f6ebf1c4 (app code = f5179279): LLMHelper.ts 3440-3823, WhatToAnswerLLM.ts 60-137 and 370-510, IntelligenceEngine.ts 535-600, DatabaseManager.ts 1016-1075 and 1215-1235, archive/interviewFormat.ts 49-66, main.ts 2064/2609/2786-2801, services/faultDrill.ts, services/answerQueue.ts, interview60.judge.mjs 85-405, lab fix-1123/grade-1123 (tally.mjs, run-graders.cjs), bundle-1 check-smoke-cues.mjs and read-smoke-b1.mjs. Log reads were counts and log-line names only. The 11-24 smoke log: 49 dispatches, 49 `[Answer] full:`, 46 `won by`. The 11-23 b1-final log: 49 `(hedge)` source lines, 49 `won by`, 0 supersede/extend.

Controller rulings were taken as given.

### Verdict: NOT_READY

F2-F15 are addressed, and the code claims behind them check out:
- hedge lines 3606/3680-3720;
- `pickFallback` returns 3.5-lite after `answering='qwen-local'` (WhatToAnswerLLM 496);
- `primaryFirst=true` only from the redirect (WhatToAnswerLLM 506);
- the queue's QB1 bound starts only after a first token, and I1 = cap + 5 s, so S at 10 s is not pre-empted;
- startMeeting 2064, endMeeting 2609, pushUsage 590;
- the DB reader ignores non-array metadata (1222);
- `check-smoke-cues` won-by is at line 94.

F1's grading path has four defects (R1-R5 below), and the drill smoke reader has rows that are not deterministic (R6-R12). All the fixes are spec text. None needs a redesign.

### Remaining findings

**R1 (MAJOR): `answeredBy` in the pairs file un-blinds the graders.**
- `run-graders.cjs` hands `interview60.judge.pairs.json` to the grading agent.
- `--export` writes `{ key, ...pair }` (judge.mjs 382), not `baseOf`. So section 4.3's "baseOf carries answeredBy, so pairs.json has it" is wrong on the mechanism. Worse, putting the field on `pair` would show the grader `qwen-local` on every in-app item, flag-off flights included.

Change:
- `--export` strips `answeredBy` from `toGrade`.
- It writes a sidecar `interview60.judge.answeredBy.json` (`{ <key>: <model|null> }`).
- `baseOf` carries it into `interview60.judge.json` at merge, after grading.
- Test: export items have no `answeredBy`; the sidecar and the merged file do.

**R2 (MINOR): the tally must join on `key`, not `id`.**
The verdict files are keyed by `keyPairs` keys (`W01#2` for a second dispatch). Change "joins verdicts to pairs.json by id" to "joins verdicts to the answeredBy sidecar (or judge.json) by key".

**R3 (MAJOR): the calibration is not deterministic.**
- The `won by` split counts every hedge round, superseded generations included. "Minus unpaired answers" is not computable from anything named.

Change:
- Calibrate per pair on 2026-11-23T12-08-13-b1-final (49 `(hedge)` lines, 49 `won by`, 0 supersede/extend).
- For every pair with an answer, `answeredBy` must equal the model of the last `verbal hedge: won by` line in the same window. Bar: 100 % agreement.
- The tally's per-model counts must equal the sum of those.
- This run has no `qwen-local`. That row is proven only by the unit test, so say so.

**R4 (MINOR): the head-label fact and the T22 mutation are wrong.**
- The 11-24 log's head labels are 3.5-lite 45 and 3.1-lite 4, not 3.1-lite on every answer. `primaryModel` goes through `verbalPrimaryModel`, WhatToAnswerLLM 378.
- So "taking the first source line gives gemini-3.1-flash-lite for every answer" is false. A first-line mutant would agree with the 36 3.5-lite wins and could pass.

Change:
- Fix the 4.3 sentence.
- The T22 fixtures must have a head label that differs from the winner: head 3.5 + `gemini-3.1-flash-lite (hedge)`, and head 3.5 + `qwen-local (hedge)`.

**R5 (MAJOR): `answeredBy` is undefined or wrong for superseded, extended and failed answers.**
- A superseded pair's `answer` is the superseding `[Answer] full:` (judge.mjs 194-202). An extended pair's answer is the concatenation of two answers.
- `withVerbalFallback` yields `<m> (fallback)` BEFORE the redirect round runs. The 11-24 log shows `[Main] answer source: gemini-3.1-flash-lite (fallback)` ahead of the redirect hedge. So a redirect that then fails (NO_ANSWER_SENTINEL / placeholder) would be attributed to 3.1.

Change:
- A superseded pair takes the last suffixed line before the superseding full.
- An extended pair records `answeredBy` (head) plus `answeredByExtended`.
- A pair whose full is the placeholder or `NO_ANSWER_SENTINEL` gets `null`.
- The engine sets `answeredBy = null` when `placeholderFailure` (IntelligenceEngine ~579-583).
- Add a test for each case.

**R6 (MAJOR for QF-B/T19): a `b31` answer can be double-counted.**
- The drilled 3.1 leg rejects with `drill: synthetic 3.1-lite 503`, which matches counting rule (a). That is on top of the entry record, so OPEN can come at the 2nd drilled answer.

Change:
- Exactly one counted failure per `b31` answer, the entry record. Drilled-leg errors are never counted.
- The entry record is applied BEFORE the back is chosen, so answer b's own back is already `qwen-local` and `OPEN` is logged at answer b's hedge entry.
- Add this to T19.

**R7 (MAJOR for the smoke): the drill-parse duplicate rule refuses the smoke's own arm.**
- The existing `parseDrill` refuses a repeated kind (faultDrill.ts 31). The arm `both@4,both@8,stall@6,stall@10` repeats kinds, so a copied rule refuses it, and `[Drill] refused` is a hard S-H failure.

Change:
- A duplicate is the same ordinal in two tokens, or an ordinal inside a `b31` range. A repeated kind is allowed.
- T18 cases: `both@4,both@8` is armed; `both@4,stall@4` and `stall@33,b31@32-34` are refused `parse`.

**R8 (MINOR): the HALF-OPEN transition is not defined as a timer or a check at entry.**
- QF-B's "3 min ± 30 s" fails by answer spacing (~32 s) if the transition is evaluated at entry.

Change:
- State is evaluated at hedge entry (no timer). `HALF-OPEN` and the window line are logged at the first hedge entry at or after OPEN + M.
- QF-B bar: (i) the HALF-OPEN line is at or after OPEN + M; (ii) no `back=qwen-local` on any hedge starting at or after OPEN + M.
- T15 uses the same rule.

**R9 (MINOR): QF-B's "every later hedge logs back=qwen-local" fails on legitimate hedges.**
- A real redirect round fronts 3.1 with back 3.5, and a hedge whose answer already used its Qwen allowance keeps 3.1.

Change the bar to: every `verbal hedge: front=gemini-3.5-flash-lite` line in [OPEN, HALF-OPEN) whose answer has no earlier `qwen leg: start` logs `back=qwen-local`. Other hedge lines in the window are listed, not failed.

**R10 (MINOR): the QF-E/QF-S "exercised" rule is too strict, and a drill line names no turn.**
- With the answer queue ON, a dispatch that arrives during a drilled answer only queues (`answer queue: wait`). It does not abort the drilled answer. "No new answer dispatch intervenes" would void valid rescues, and the bar needs ≥ 1 exercised answer per kind.

Change:
- Exercised = no `dispatch: supersede` and no `stream aborted by new generation` line between the drill line and that answer's `won by` / `answer failed`.
- The reader names the drill's turn as the latest `answer queue: start turn=N`, or else the latest `dispatch: answer`, before the drill line.

**R11 (MINOR): the QF-TTFT bar is vacuous.**
The 6 s deadline makes "first token ≤ 6000" true by construction. Change: every `qwen leg: start` in an exercised answer must be followed by its `first token` line. `aborted reason=deadline` or `failed:` is a FAIL. p50/max and `promptMs` stay reported.

**R12 (MINOR): QF-CHAIN "CLEAN on exercised answers" has no tool.**
`check-smoke-cues` gives a whole-run verdict only, already row S-CUE. Change: for each exercised answer, its adjacent `[Answer] cues:` line parses as an array of ≤ 3 strings of ≤ 5 words, and its `[Answer] full:` contains 0 `__CUES__`, `__MORE__` and code fences. Report counts only; print no text.

**R13 (MINOR): flag-off byte-identity leaks at meeting scope.**
Section 5 gates only the warm-up as flag-on. The `qwen breaker: reset (meeting start)` line and the endMeeting `keep_alive: 0` unload are not gated.

Change:
- Both are flag-on only.
- T20 flag-off asserts 0 fetches at start and at end.
- T1 asserts no `qwen breaker:` / `qwen warm:` line.

**R14 (MINOR): `other=` is undefined when 3.5 wins and the back is `qwen-local` (breaker OPEN).**
There is no Gemini non-winner in that case. Change: `other=` gives the Qwen leg's state word (`aborted|failed|empty`), so the format is unchanged, and the Qwen leg also logs `aborted reason=lost`. Add a T15 case.

### Not shown
- No live behaviour was observed. The spike (SP1-SP4) has not been run.
- The reader rows above were checked for determinism by reading code and two run logs, not by running a self-test.
- Not checked: whether the meeting recovery path (load from DB, then re-save) drops `answeredBy`. The DB reader discards non-array metadata at ~1222, so it may.

## Re-check 2 of rev 2 (2026-11-25, fresh Opus, read-only)

Read: SPEC-qwen-fallback.md rev 2 against MAIN (app code = f5179279): interview60.judge.mjs 91-270 and 357-412, IntelligenceEngine.ts 505-614, LLMHelper.ts 3606-3719 (hedge log lines) and 3757-3823 (mid-answer re-ask), WhatToAnswerLLM.ts sentinel lines (37, 94, 127), DatabaseManager.ts 1061-1073 and 1218-1239, archive/interviewFormat.ts 49-64, services/faultDrill.ts, llm/qwenShadow.ts exports, qwenShadow.test.ts 54-56, main.ts 2064/2476-2497/2609/2789. One count on the calibration run's log (2026-11-23T12-08-13-b1-final): 49 `(hedge)` source lines, 0 `(fallback)` source lines, 0 `verbal re-ask:` lines. No app, no model or network call, no prompt or answer text printed.

### Verdict: NOT_READY

R1-R14 are each addressed, and the code claims behind them hold: the export writes `{ key, ...pair }` (judge 382) and `baseOf` is the merge path (245, 412); `keyPairs` keys (237-240); `placeholderFailure` (577-583) and `pushUsage` (590); the DB write/read sites; `parseDrill` refuses a repeated kind (faultDrill 31) and is left unchanged; the shadow call lines pinned at qwenShadow.test 54-56; main's drill arm at 2476. One new MAJOR finding (breaker counting across states) blocks a correct Task 3 implementation. The rest are minor and are spec text.

### Remaining findings

**Q1 (MAJOR): the breaker's count is undefined across OPEN / HALF-OPEN, so the evaluation order in section 2 implements wrongly as written.**
- Step 3 says "if the count has reached N: move to OPEN". HALF-OPEN says "a counted failure re-OPENs". Nothing says what the count is after OPEN, whether failures are counted while OPEN (a redirect round still fronts 3.1, R4), or what threshold step 3 uses in HALF-OPEN.
- Literal implementations go wrong both ways. If the count is not reset at OPEN, it is still 3 when step 2 moves to HALF-OPEN, so step 3 re-OPENs at the same entry and HALF-OPEN never lasts (QF-B (iii)/(iv) fail). If it is reset, one HALF-OPEN failure gives count 1 < N, so the breaker never re-OPENs.
- Also undefined: a `b31` record or real failure arriving while already OPEN (step 3 would log a second `OPEN` and may restart M).
- Change: OPEN sets count 0 and failures while OPEN are not counted (or say otherwise). In HALF-OPEN the step-3 threshold is 1 and the line is `re-OPEN`. Step 3 does nothing while OPEN. Add each as a T15 case with its mutant.

**Q2 (MINOR, smoke readability): QF-B (i) can fail with a correct build.**
- The count resets only on a 3.1 first token. A losing 3.1 back is aborted before its first token, so a real counted 3.1 failure anywhere before answer 32 can survive until the `b31` range and open the breaker at answer 33. On a bad-3.1 day, real failures open it before 32.
- Change: bar (i) = the `OPEN` line is immediately preceded by a `3.1-lite failure N/N` line at a hedge entry inside the `b31` range, at or before answer 34. Report real (non-drill) counted lines; an OPEN before the range is reported as "pre-opened by real failures", not FAIL.

**Q3 (MINOR, wrong attribution): sections 4.2 and 4.3 disagree on a mid-answer re-ask.**
- `reaskAfterMidAnswerFailure` yields `ANSWER_RESTART`, then `__model_source:<other> (fallback)__`, then the re-ask's tokens (LLMHelper 3811-3814). The engine drops the dead stream, and `[Answer] full:` holds the re-ask's text only (IntelligenceEngine 534-539).
- The engine rule (first visible token after a sentinel) gives `<other>`. The judge rule (last `(hedge)` line) gives the dead winner, the model that did NOT write the graded text.
- Change: 4.3 takes the last source line with a `(hedge)` OR `(fallback)` suffix. This is safe. A redirect's `(fallback)` is always followed by the redirect round's own `(hedge)` line, or the answer ends in `NO_ANSWER_SENTINEL` (-> null). A failed re-ask never yields its label (the label follows its first token). The calibration run has 0 `(fallback)` lines and 0 re-asks, so the calibration is unchanged. Add a T22 fixture: hedge 3.5 wins, then re-ask `gemini-3.1-flash-lite (fallback)` -> `gemini-3.1-flash-lite`.

**Q4 (MINOR, smoke readability): QF-B (ii) false-fails on a gated hedge inside the OPEN window.**
- An image (screenshot-cue) turn reaches the hedge with images (shadow skip at LLMHelper 3620). While OPEN it logs `front=gemini-3.5-flash-lite back=gemini-3.1-flash-lite` by the section 1 gates. Bar (ii) only exempts answers with an earlier `qwen leg: start`, so it FAILs.
- Section 5 lists `qwen leg: skipped reason=<images|no-signal|tried|hedge-off>` but never says when it is logged.
- Change: log `skipped reason=...` when breaker-back is declined by a gate (and when S or E is declined). Bar (ii) also exempts hedges whose answer has a `skipped` line; they are listed, not failed.

**Nits:**
- T15's R14 case must have 3.5 win AFTER the 2.5 s trigger. Before it, `other=not-started` (LLMHelper 3683) and there is no Qwen leg to abort.
- In 4.3, the extended pair's `(hedge)` line needs a lower bound at the extend dispatch, as the superseded rule has.
- "Never edit qwenShadow.ts's LLMHelper call lines" should read "LLMHelper's qwenShadow call lines (pinned by qwenShadow.test.ts 54-56)".
- `[Main] qwen shadow: disabled` must be logged whenever the fallback flag is `'1'`, even when `NATIVELY_QWEN_SHADOW` is empty. The smoke arm sets it empty, and QF-FLAG needs the line.
- T24's "interviewFormat header" means the `buildTimeline` ANSWER line. That line reads raw DB rows (interviewFormat 63), so it must parse `metadata_json` itself.

### Not shown
- No live behaviour was observed. SP1-SP4 have not been run.
- Q2 and Q4 were found by reading the code. No reader self-test was run. Whether the smoke roster has screenshot turns inside the OPEN window was not checked.
- Not re-verified line by line: section 2's latency figures and the provenance for N and M (carried over from rev 1, unchanged).

## Re-check 3 of rev 3 (2026-11-25, fresh Opus, read-only)

Read: `git diff --no-index SPEC-qwen-fallback.rev2.md SPEC-qwen-fallback.md`, then rev 3 sections 2, 5, 7 and 9 in full for every breaker mention. Spot-checked in MAIN: interviewFormat.ts 63 (`a.ai_response ?? a.metadata_json`), qwenShadow.test.ts 54 (the pinned `if (qwenShadowEnabled())` call line). No app, no model or network call.

### Verdict: READY

Scope of the diff: only the header (rev 3, rev2 history line) and the Q1-Q4 and nit edits. Nothing else changed.

| Finding | Where in rev 3 | Done |
|---|---|---|
| Q1 count across states | section 2 step 3 (per-state threshold: CLOSED N, HALF-OPEN 1, OPEN nothing); "Count across states" (OPEN sets 0, nothing counted while OPEN incl. redirect front and `b31` records, HALF-OPEN starts at 0); T15 three count mutants | yes |
| Q2 QF-B (i) | `OPEN` immediately preceded by `3.1-lite failure N/N` at a `b31` entry (32-34); real lines reported; pre-opened = report, not FAIL | yes |
| Q3 re-ask attribution | 4.3 reads `(hedge|fallback)`; safety argument; T22 re-ask fixture, engine and judge | yes |
| Q4 gated hedge | `skipped reason=... want=...` with when-logged rule; QF-B (ii) exempts skipped answers; T15 skipped case | yes |
| Nit: R14 after trigger | T15 | yes |
| Nit: extend lower bound | 4.3 extended pair + T22 mutant | yes |
| Nit: pinned call lines | section 12 | yes |
| Nit: shadow-disabled line | section 5 | yes |
| Nit: T24 buildTimeline | T24 | yes |

State machine walk (smoke arm N=3, M=3 min): real failures can only push the count to at most 2 before answer 32 (else pre-opened); answers 32-34 drill every 3.1 leg (not counted), so the count reaches exactly 3 at a `b31` entry and step 3 opens there with `3/3` directly before `OPEN`. OPEN zeroes the count and blocks counting, so the first entry at or after OPEN + 3 min goes HALF-OPEN at step 2 and step 3 sees 0 (no same-entry re-OPEN). One HALF-OPEN counted failure gives `re-OPEN` at the next entry; a 3.1 token CLOSEs. QF-B (i)-(v), T15 and T19 agree with this.

### Remaining (non-blocking; a wrong build here is caught by T15/QF-B or does not change a bar)
- OPEN plus a 3.1 first token (a redirect front, or a gated image hedge's 3.1 back) is determined only by omission: OPEN leaves only at step 2, and only HALF-OPEN lists "3.1 token CLOSEs". A one-line pin ("while OPEN a 3.1 first token changes nothing") and a T15 case would stop a "token CLOSEs from any state" build, which would drop the HALF-OPEN and window lines (QF-B iii/v would then FAIL, so the smoke would catch it).
- Line formats: section 2 says `re-OPEN <M>min`, the breaker-line list says `re-OPEN`; the `(not counted: OPEN)` line and the HALF-OPEN failure line's `k/N` denominator are not spelled out. No QF bar depends on them (iv matches the `re-OPEN` prefix; (i) reads only the CLOSED -> OPEN line).

### Not shown
- No live behaviour observed; SP1-SP4 not run; no reader self-test run.
- Q3's safety argument and LLMHelper 3683/3811-3814 were verified in re-check 2 and not re-read here.
