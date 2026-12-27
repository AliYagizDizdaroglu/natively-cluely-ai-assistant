# SPEC: local-Qwen fallback leg (NATIVELY_QWEN_FALLBACK), rev 3

- Design approved by the user in chat on 2026-11-24.
- Grounded in MAIN f5179279 (app code; MAIN HEAD f6ebf1c4 at re-check).
- Review history (SPEC-qwen-fallback.review.md):
  - rev0 (SPEC-qwen-fallback.rev0.md): READY_WITH_FIXES, F1-F15.
  - rev1 (SPEC-qwen-fallback.rev1.md): re-check NOT_READY, R1-R14.
  - rev2 (SPEC-qwen-fallback.rev2.md): re-check 2 NOT_READY, Q1-Q4 + 5 nits.
  - Every finding is addressed. `[F#]` / `[R#]` tags mark where.
- Implementation: Sonnet, one task at a time from section 12, test first. Review: Opus per task.

## 0. Facts this spec rests on

- **Hedge.** `LLMHelper.streamGeminiWithHedge` (~3594) starts the front leg at t0. The back leg starts at `verbalHedgeTriggerMs()` (2500 ms) or on a front error/empty. The first token wins. With no winner, the hedge throws the front's error, or returns quietly when both legs were empty (~3707).
- **Redirect.** `WhatToAnswerLLM.withVerbalFallback` (71-97) catches a pre-token throw and runs ONE more hedge round with the other Flash Lite in front (`primaryFirst=true`). A second failure produces `NO_ANSWER_SENTINEL`.
- **Cap.** `answerCapMs()` (30 000 ms) aborts `answerSignal` with `AnswerTimeoutError`. Every hedge wait races `abortRace(answerSignal)`. Nothing inside the hedge bounds a stall below the cap.
- **11-24 smoke: the 3 failed answers were all stalls.** Each logged `back started at ~2505ms reason=trigger`, then no token from either leg until the 30 s cap (natively_debug.log lines 1940, 3606, 4634). The only both-legs-error answer that day (line 4852) was rescued by the redirect round. 11-17 to 11-24: 2 redirects, 2 rescues; only the 11-24 case was re-read line by line.
- **Qwen in-app speed** (B1-qwen-speed.md, 235 shadow calls):
  - TTFT p50 3127 ms, p90 3558 ms.
  - No-cold max 3731 ms; cold first call 21-53 s.
  - 0 failures.
  - Bar p90 <= 5 s: met.
- **Spoken chain** (WhatToAnswerLLM ~467):
  - Order: `stripUnknownMarkers(stripSpokenNotation(stripSuggestionBlock(filterVerbalLines(filterCodeFences(stripCueBlock(stripModelSentinel(raw)))))))`.
  - Wrapped by: `restartable` -> `nameStallSwitch` -> `withVerbalFallback` -> `cutAtWordBudget` -> `tapFirstToken`.
  - Only engine generations carry `answerSignal`; typed chat has none.

## 1. Last-resort leg

**Gates.** All must hold, or no Qwen leg of any kind runs (last-resort or breaker-back) [F6]:
- the flag is on;
- `answerSignal` is present (typed chat keeps today's path);
- the answer has no images;
- the hedge is on (the `NATIVELY_VERBAL_HEDGE=0` stall race is untouched);
- this answer has not run Qwen yet (`qwenTried: WeakSet<AbortSignal>`).

**Triggers.** Qwen starts at the first of these:
- **S, stall.** In any round, `QWEN_STALL_MS` (10 000 ms) after that round's t0:
  - no leg has `settled.kind === 'token'`, re-checked inside the timer callback [F4e];
  - the back leg has started.

  Qwen joins as a third leg. Provenance: `firstTokenTimeoutMs()` at the shipped LOW. Override: `NATIVELY_QWEN_STALL_MS`, positive integer, else refused.
- **E, both failed.** Every started Gemini leg of the round settled without a token, and either:
  - this is the redirect round; or
  - this is round 1 and both legs ended **empty**. A round-1 both-empty returns without throwing, so no redirect would follow; without this the user gets "Could you repeat that?" [F8].

  A round-1 error keeps today's throw, so the redirect gets its turn (2 of 2 rescues).

**Limits** [F5]:
- **First-token deadline.** `QWEN_FIRST_TOKEN_MS` = 6 000 ms from the Qwen request. It is cleared at the first non-empty piece, so a streaming Qwen answer is never cut by it.
- **Overall bound.** `answerSignal` (cap or supersede) still ends the leg. The shadow's 60 s total timer applies.
- **Closing.** `ollamaChatStream` aborts its fetch in `finally`. A consumer `.return()` (word budget at 200 words, supersede) therefore stops the Ollama generation.

**Three-leg race** [F4]:
- (a) On a winner, every unsettled non-winner is aborted. A Qwen loser logs `qwen leg: aborted reason=lost`.
- (b) `other=` in `won by` keeps its format (`not-started|aborted|failed|empty`). Which leg it describes:
  - **A Gemini leg wins.** It names the other Gemini leg. Exception [R14]: when the breaker is OPEN and the back is `qwen-local`, it names the Qwen leg's state word instead, and the Qwen leg also logs `aborted reason=lost`.
  - **Qwen wins.** It names the earlier-started Gemini leg.

  The format the readers parse is unchanged. Qwen's detail appears on `qwen leg:` lines.
- (c) With no winner, the thrown error is always a Gemini leg's: the front's, else the back's. It is never Qwen's, including under S and breaker-back. So the redirect text and `NO_ANSWER_SENTINEL` never name an Ollama error.
- (d) `endOnAbort` includes the Qwen leg.
- (e) The S timer is cleared when the race resolves: winner, all dead, or abort.

**Delivery.**
- A Qwen winner skips `deliverWithMidAnswerReask`; its `other` mapping would mis-pair `qwen-local`.
- A Qwen death after its first token propagates, and the partial answer is kept.
- A Qwen winner that dies before any FILTERED text (e.g. after only a cue block) reaches `withVerbalFallback` with `started=false`. `pickFallback` then redirects with **3.5-lite in front**, the desired result while 3.1 is down. The dead leg's cues stand, because `onCuesOnce` has fired, exactly as for a Gemini leg today [F9].

**Files.**
- `LLMHelper.streamGeminiWithHedge`:
  - `start()` takes a generator factory; a Qwen leg has `model='qwen-local'`, `gen=ollamaChatStream(...)`;
  - the winner race accepts a leg added later; `alive` counts it;
  - `round: 'first'|'redirect'` is passed from `streamGeminiWithStallFallback` (`primaryFirst` maps to `'redirect'`).
- New `electron/llm/qwenFallback.ts`: flag and constants, `qwenTried`, breaker, warm-up, startup describe.
- New `electron/llm/qwenLocal.ts`: `ollamaChatStream`.

## 2. Circuit breaker

Approved design kept [F14]; module state lives in qwenFallback.ts.

**Counted 3.1-lite failure.** A 3.1-lite leg (front or back) that either:
- (a) settled `error` matching `/503|unavailable|overloaded|high demand/i`; or
- (b) had no first token when S fired.

**What resets or does nothing.**
- A 3.1 first token resets the count to 0.
- `aborted`, `not-started`, 4xx, auth and 429 change nothing.
- **Drill counting** [R6]. A drilled leg's error or stall is NEVER counted. The only drill input is one entry record per `b31` answer (section 7).

**When state is evaluated** [R8]. Only at round-1 hedge entry, never on a timer, in this order:
1. Apply the `b31` entry record, if any.
2. If the breaker is OPEN and `now >= openAt + M`: move to HALF-OPEN, logging `HALF-OPEN` and the window line.
3. Threshold check [Q1]:
   - CLOSED: if the count has reached N, move to OPEN and log `OPEN <M>min`.
   - HALF-OPEN: if the count has reached 1, move to OPEN and log `re-OPEN <M>min`.
   - OPEN: do nothing (no second `OPEN`, and M is not restarted).
4. Choose the back leg.

So a `b31` answer that reaches N already has `qwen-local` as its own back.

**States** [F6]:
- **CLOSED to OPEN.** After N = 3 counted failures in a row, the breaker opens for M = 10 min. A failure counted mid-answer is acted on at the next hedge entry.
- **Count across states** [Q1]:
  - Entering OPEN (including re-OPEN) sets the count to 0.
  - While OPEN, no failure is counted: real failures, the redirect round's 3.1 front (R4), and `b31` entry records alike. Their lines say `(not counted: OPEN)`.
  - Entering HALF-OPEN keeps the count at 0. In HALF-OPEN, one counted failure re-OPENs at the next entry (threshold 1).
- **OPEN.** Each hedge whose BACK would be 3.1-lite starts `qwen-local` as the back, if the section 1 gates hold; otherwise the back is 3.1 as today. Same trigger, same race, `(hedge)` label. This uses the answer's single Qwen allowance.
- **HALF-OPEN.** When M expires, every hedge uses 3.1 as back again until:
  - a counted failure, which re-OPENs for M; or
  - a 3.1 first token, which CLOSEs.

  `aborted` and `not-started` keep HALF-OPEN.
- **Reset at meeting start** [F7]: count 0, CLOSED.

**Provenance.**
- N = 3: five healthy flights (11-17 to 11-23) logged 0-2 3.1 pre-token failures per ~49 hedges. On 11-24, 3.1 was down for hours. At about one answer a minute, 3 in a row is about 3 min of evidence.
- M = 10 min: about 10 answers per probe. Overrides: `NATIVELY_QWEN_BREAKER_N`, `NATIVELY_QWEN_BREAKER_MIN`, refused if malformed.
- The breaker never touches a round whose FRONT is 3.1-lite. See R4.

**User-visible latency** [F14]:
- **S rescue.** Shows at about 10 s + 3.1 s (Qwen p50) plus the cue block: about 13-14 s. Today the cap fails at 30 s.
- **What S takes.** Qwen takes only answers Gemini would have delivered after about 13 s. That was about 10 % on 11-19 (won-by p90 13 974 ms) and about 0 on 11-24 (won-by p90 7 806 ms, n=46).
- **While OPEN.** Qwen-as-back at 2.5 s + 3.1 s wins every answer whose 3.5-lite is slower than about 5.6 s. That is a sizeable share of the window, not "last resort". It is therefore logged per window:

  `qwen breaker: window <OPEN-at> -> <HALF-OPEN-at> answers=<n> qwen-local=<k> gemini=<j>`

  The flight read reports the qwen-local share split by start reason: `stall`, `both-failed`, `breaker-back`.

## 3. Same filter chain

There is no new chain and no wrapper. Qwen pieces enter as a hedge leg, so they flow through the same:
- `rawStream` -> `filteredAndNamed` -> `withVerbalFallback` -> `cutAtWordBudget` path;
- `__CUES__` handling: `stripCueBlock` -> `onCuesOnce`;
- `__MORE__` handling: `stripSuggestionBlock` -> `onSuggestionsOnce`;
- once-guards across rounds.

Nothing calls `stripSuggestionBlock` directly. Prompt strings are exactly the hedge's `systemInstruction` (language and notes already injected) and `userMessage`. Ollama options: the shadow's `OPTIONS`, exported from qwenShadow.ts unchanged, with `think:false`.

Header stripping is out of scope [F13]. Raw shadow text across the 5 flights had `#` in 1 of 235 records and `**` in 0-1 per run. Gemini's `[Answer] full:` had 0 line-start `#` in 341 answers. b1's "raw format" was the unfiltered cue/offer blocks, which this chain handles.

## 4. Answer source end to end [F1, R1-R5]

### 4.1 Stream

- The hedge yields `__model_source:qwen-local (hedge)__`. It matches `HEDGE_WINNER`, and the engine's `[^_]+` regex keeps it, so main logs `[Main] answer source: qwen-local (hedge)`.
- `won by qwen-local at <ms>ms; other=<state>` keeps its format.
- The Ollama tag contains `_` and is never the label.

### 4.2 App record

`IntelligenceEngine`:
- `answeredBy` = the model of the LAST source sentinel with a `(hedge)` suffix seen in the stream. The head label (no suffix) is never used.
- A `(fallback)` sentinel counts only when the stall race (`NATIVELY_VERBAL_HEDGE=0`), the re-ask or a Gemma handover is followed by that model's own tokens. Concretely: `answeredBy` is set when the first VISIBLE token after a sentinel is emitted, to that sentinel's model [R5].
- Why: `withVerbalFallback` yields `<m> (fallback)` BEFORE its redirect round runs. A redirect that then fails must not be attributed to `<m>`. The redirect round's own `(hedge)` sentinel names the real writer.
- On `placeholderFailure` (~579-583: empty / short answer, or `NO_ANSWER_SENTINEL`), `answeredBy = null` [R5].
- It is passed in `pushUsage({ type:'assist', ..., answeredBy })` (~590).

`DatabaseManager`:
- (~1063) writes `metadata_json = JSON.stringify({ answeredBy })` for `assist` rows whose `answeredBy` is not undefined. Today those rows store null.
- The reader (~1222) keeps array metadata as `items`, as today, and ADDS `answeredBy` to the usage object when the metadata is an object with that key. This way a recovery re-save (`IntelligenceManager.recoverUnprocessedMeetings` -> persistence) keeps the field (re-check "not shown").

`electron/archive/interviewFormat.ts`:
- `buildTimeline` renders `ANSWER [assist] by <answeredBy>` when present.
- `renderInterviewJson` already emits the raw rows.
- `scripts/export-interview.mjs` needs no change.

### 4.3 Grading pairs, graders stay blind [R1, R4, R5]

`electron/test/golden/interview60.judge.mjs`, `pairAnswers`:
- **Plain pair.** `answeredBy` = the model of the LAST `[Main] answer source: (\S+) \((hedge|fallback)\)` line [Q3] positioned after the pair's `effIdx` and before its claimed `[Answer] full:` line. If there is none, `null`.
- **Head labels.** Every answer first logs the plain head label `[Main] answer source: <primaryModel>`. `primaryModel` comes from `verbalPrimaryModel` (WhatToAnswerLLM 378) and varies: 11-24 had 45 heads on 3.5-lite and 4 on 3.1-lite. It is never used [R4].
- **Superseded pair.** The last `(hedge)`/`(fallback)` line before the SUPERSEDING full line, after the supersede dispatch.
- **Why `(fallback)` is safe here** [Q3]:
  - A mid-answer re-ask yields `ANSWER_RESTART`, then `<other> (fallback)`, then its own text (LLMHelper 3811-3814), and `[Answer] full:` holds only the re-ask's text, so the re-ask model is the writer.
  - A redirect's `(fallback)` is always followed by the redirect round's own `(hedge)` line, or the answer ends in `NO_ANSWER_SENTINEL` (-> null).
  - A failed re-ask never yields its label.
  - The calibration run has 0 `(fallback)` lines, so the calibration is unchanged.
- **Extended pair.** `answeredBy` (the head's, as above) plus `answeredByExtended`: the last `(hedge)`/`(fallback)` line after the extend dispatch and before the extend's full line.
- **Failed or placeholder.** A pair whose claimed full text starts with `NO_ANSWER_SENTINEL` (`[No answer — `) or equals the placeholder "Could you repeat that? ..." gets `answeredBy = null`.

Blindness [R1]:
- `--export` keeps writing `{ key, ...pair }` for graders. It strips `answeredBy` and `answeredByExtended` from `toGrade`, and writes a sidecar `interview60.judge.answeredBy<tag>.json` = `{ <key>: { answeredBy, answeredByExtended } }`.
- The grader prompt and `run-graders.cjs` are unchanged, and they never read the sidecar.
- At `--verdicts` merge, `baseOf` adds `answeredBy`/`answeredByExtended` from the pair, so `interview60.judge<tag>.json` has them after grading.

### 4.4 Lab tally [R2, R3]

New `natively-lab\sp\fix-1125\grade-1125\tally.mjs`, copied from `fix-1123\grade-1123\tally.mjs`:
- joins each verdict file to the sidecar **by key** (`keyPairs` keys such as `W01#2`), not by id;
- prints acceptable/weak/wrong per `answeredBy` (`null` as `none`), plus a row `qwen-local n=<k>` (0 when absent).

Calibration, deterministic [R3], with a `--calibrate <run>` mode, on `interview60.runs\2026-11-23T12-08-13-b1-final`:
- That run has 49 `(hedge)` source lines, 49 `won by` lines, and 0 supersede/extend.
- For every pair with an answer, `answeredBy` must equal the model of the last `verbal hedge: won by` line inside the same window: after `effIdx`, before the claimed full line. Bar: 100 % agreement.
- The tally's per-model counts must equal the per-pair sum.
- Prints counts only.
- This run has no `qwen-local`. That row is proven only by the unit test (T22), not by the calibration.

### 4.5 score-b1.mjs

- Its K1 rule (`R4.models`, line 36) applies only to `--label b1-final-r4|r6`.
- Add `'qwen-local'` to `R4.models` and a count `qwen-local <n>` to `ROW ANSWER-MODEL`, so it does not VOID.
- It is a pinned, registered scorer (sha pins): the edit goes in only with a written amendment and only if an r-labelled flight is planned. The b1-final flights use 4.3 and 4.4.

## 5. Never block Gemini; warm and hold the model [F2, R13]

**Warm-up.** In main.ts `startMeeting` (2064), **flag on only**, fire-and-forget:
- `POST /api/generate {model, keep_alive: -1}` with no prompt, which loads the model;
- then `/api/ps`;
- log `[LLMHelper] qwen warm: ok <ms> vram=<MB>` or `qwen warm: failed <msg>`;
- 120 s timeout; never awaited.

**Meeting-scope lines, flag on only** [R13]:
- the breaker reset at `startMeeting` and its line `qwen breaker: reset (meeting start)`;
- the unload at `endMeeting` (2609): `keep_alive: 0`, line `qwen warm: released`.

With the flag off: 0 fetches at start and at end, and no `qwen breaker:` or `qwen warm:` line.

**Holding the model.**
- During a meeting every Qwen request sends `keep_alive: -1`.
- VRAM is measured in SP4 and stated in the pass record.
- A leg allowed before the warm-up finishes still runs; its 6 s deadline covers a cold model.

**Fast failure.**
- The leg's fetch is created only at its trigger. A refused connection or non-200 settles it `error` at once.
- Gemini legs never await Qwen.
- No per-leg `/api/ps` probe.

**Leg log lines** (prefix `[LLMHelper] qwen leg:`):
- `start reason=<stall|both-failed|breaker-back> round=<first|redirect> model=<tag> at <ms>ms`
- `first token at <ms>ms (leg <ms>ms)`
- `done promptTok=<n> promptMs=<ms> evalTok=<n> evalMs=<ms> doneReason=<r>`
- `skipped reason=<images|no-signal|tried|hedge-off> want=<stall|both-failed|breaker-back>`. Logged once each time a section 1 gate declines a Qwen leg that a trigger or the OPEN breaker would have started [Q4]. With the flag off, nothing is logged.
- `aborted reason=<deadline 6000ms|lost|answer-aborted|consumer-closed>`
- `failed: <message, 160 chars>`

**Model.** `NATIVELY_QWEN_FALLBACK_MODEL`, default `QWEN_SHADOW_DEFAULT_MODEL` (`qwen3.8-27b:ud-q3_k_xl`).

## 6. Flag, and the shadow [F3, R13]

**`NATIVELY_QWEN_FALLBACK`.** Exactly `'1'` is on; unset or empty is off; anything else is refused at startup.

**Startup line.** `[Main] qwen fallback: on model=<m> stall=<ms> first-token=<ms> breaker=<N>/<M>min` or `[Main] qwen fallback: off`.

**Shadow rule.** With `NATIVELY_QWEN_FALLBACK=1` the Qwen shadow is disabled:
- `qwenShadowEnabled()` returns false when the fallback flag is `'1'`;
- main logs `[Main] qwen shadow: disabled (NATIVELY_QWEN_FALLBACK=1)` whenever the fallback flag is `'1'`, even when `NATIVELY_QWEN_SHADOW` is empty: QF-FLAG reads it;
- so there is no shared lock, no preemption and no prompt-cache flattery;
- LLMHelper's pinned shadow lines are untouched;
- the shadow-vs-app comparison flies separately with the fallback off.

Two Qwen calls can still overlap (an aborted loser and the next answer's leg). Abort-in-`finally` prevents this; SP2 measures what an overlap would cost.

**Flag off is byte-identical.** All of these are unchanged:
- every yielded chunk;
- every SDK and fetch call, at answer AND meeting scope;
- every per-answer and per-meeting log line;
- the breaker, which does not count.

Exceptions:
- the startup line;
- the DB `answeredBy` metadata (4.2), which is written with the flag off too, so baseline flights get the split. It is observability, not behaviour.

## 7. Fault-injection drill [F10, F11, R6, R7]

**`NATIVELY_DRILL_GEMINI_FAIL`**, a comma list. It is parsed by `parseGeminiFailDrill(spec, { packaged, harness, qwenOn })` in `electron/services/faultDrill.ts`.

**Refusal order.** `packaged`, `not-harness`, `qwen-off`, `parse`.

**Arming.**
- Armed in `startMeeting` for every live mode.
- The answer ordinal resets to 0 at arm time.
- The ordinal is counted once per `answerSignal` at round-1 hedge entry. Probe questions count.

**Tokens:**
- `both@<n>`: every Gemini leg of answer n, in both rounds, rejects at once with `drill: forced failure`. This exercises E.
- `stall@<n>`: the legs of answer n never yield until their stop or the answer abort fires. This exercises S.
- `b31@<a>-<b>`: at round-1 hedge entry of each answer a..b, exactly ONE counted failure is recorded (`3.1-lite failure k/N (drill)`), before the back is chosen [R6]. Any 3.1 leg of that answer rejects with `drill: synthetic 3.1-lite 503`, which is NOT counted (drilled legs are never counted). The breaker therefore opens at exactly the N-th drilled answer's hedge entry, and that answer's back is already `qwen-local`. The range must be at least N long.

**Duplicates** [R7]. A repeated KIND is allowed (`both@4,both@8` is armed). Two things are a duplicate and are refused with reason `parse`:
- the same ordinal in two tokens (`both@4,stall@4`);
- an ordinal inside a `b31` range (`stall@33,b31@32-34`).

The existing `parseDrill` (router-drop/ear-mute) is unchanged.

**No SDK call** [F11]. A drilled leg never calls `streamWithGeminiModel`.

**Log lines**, once per round:
- `[Drill] armed gemini-fail <spec>`
- `[Drill] refused reason=<...>`
- `[Drill] gemini-fail answer=<n> kind=<both|stall|b31> round=<first|redirect>`

**Breaker lines** (prefix `[LLMHelper] qwen breaker:`):
- `reset (meeting start)`
- `3.1-lite failure <k>/<N> (<overload|stall|drill>)`
- `OPEN <M>min`
- `HALF-OPEN`
- `CLOSED`
- `re-OPEN`
- the window line from section 2

The hedge's `verbal hedge: front=X back=qwen-local` line differs from today only while the breaker is OPEN.

**Smoke arm** (about 26 min, about 49 answers including 2 probes):
- `NATIVELY_QWEN_FALLBACK=1`
- `NATIVELY_QWEN_SHADOW` empty
- `NATIVELY_QWEN_BREAKER_MIN=3`
- `NATIVELY_DRILL_GEMINI_FAIL=both@4,both@8,stall@6,stall@10,b31@32-34`
- `NATIVELY_FAULT_DRILL=router-drop@600,ear-mute@750`

Drilled ordinals avoid the 600-900 s window (about answers 17-28).

**Reader** `natively-lab\sp\fix-1125\smoke\read-smoke-qf.mjs`. It is a copy of `read-smoke-b1.mjs`: every original row kept, a pure `analyze()`, and `--self-test` (section 12, Task 7). The QF rows follow.

**Naming a drill's turn** [R10, amended rev3a]. The turn is the MORE RECENT of the latest `answer queue: start turn=N` and the latest `dispatch: answer` before the drill line: a queued answer's start line is later than its dispatch and names it; an unqueued one has no start line of its own, so a stale earlier start must not win. A dispatch-named drill has no turn number, so "answer failed" is then any such line within 30 s of the drill line (it can over-report, never under-report).

**Exercised** [R10]. Between the drill line and that answer's `won by` / `answer failed turn=N`, there is no `dispatch: supersede` and no `_what_to_say stream aborted by new generation` line. A queued `answer queue: wait` dispatch does not un-exercise it. Not exercised: reported with its turn, not failed.

**Row definitions:**
- **QF-FLAG.** Both `qwen fallback: on` and `qwen shadow: disabled` are present.
- **QF-E / QF-S.** For each exercised drilled answer, these appear in order within 30 s of its first drill line, with no `answer failed turn=N`:
  - QF-E: `qwen leg: start reason=both-failed round=redirect`; QF-S: `qwen leg: start reason=stall`;
  - then `won by qwen-local`;
  - then `[Main] answer source: qwen-local (hedge)`.

  Bar: at least 1 exercised per kind, and every exercised one passes.
- **QF-B** [R6, R8, R9]. All of:
  - (i) [Q2] The `OPEN` line is immediately preceded by a `3.1-lite failure N/N` line at a hedge entry inside the `b31` range (answers 32-34), at or before answer 34.
    - Real (non-drill) counted failure lines are reported with their answers.
    - An `OPEN` before the range is reported as "pre-opened by real failures", not FAIL. Bars (ii)-(v) then read from that `OPEN`.
  - (ii) in [OPEN, HALF-OPEN), every `verbal hedge: front=gemini-3.5-flash-lite` line whose answer has no earlier `qwen leg: start` and no `qwen leg: skipped` line [Q4] logs `back=qwen-local`; other hedge lines in the window, including the skipped ones, are listed, not failed;
  - (iii) the `HALF-OPEN` line's time is at or after OPEN + 3 min;
  - (iv) no hedge starting at or after OPEN + 3 min logs `back=qwen-local` unless a later `OPEN`/`re-OPEN` precedes it;
  - (v) the window line is present, with its `qwen-local=` count reported.
- **QF-ONLY.** Outside drilled answers and the OPEN window, `qwen leg: start` lines are 0. A real-stall `reason=stall` is listed, not failed.
- **QF-TTFT** [R11]. Every `qwen leg: start` in an exercised answer is followed by its `first token` line. Any `aborted reason=deadline` or `failed:` on such a leg is a FAIL. First-token leg ms p50/max and every `promptMs` are reported.
- **QF-CHAIN** [R12]. For each exercised answer, all of:
  - its adjacent `[Answer] cues:` line parses as a JSON array of at most 3 strings of at most 5 words;
  - its `[Answer] full:` line contains 0 `__CUES__`, 0 `__MORE__` and 0 code fences;
  - counts only, no text printed;
  - the `#` count is reported as an observation.
- **QF-WARM.** `qwen warm: ok` appears before the first drilled answer.

## 8. Live Ollama spike (Task 0)

Local Ollama only: no Gemini, no app. The script goes in `natively-lab\sp\fix-1125\spike-ollama\`, the record in `SPIKE-qwen-ollama.md`. The prompt is a fixed synthetic text of about 4.7k tokens, never a captured prompt.

| # | Question | Method | Decides |
|---|---|---|---|
| SP1 | Does an aborted request keep the cold load going? | unload (`keep_alive:0`); chat; abort at 6 s; wait 30 s; `/api/ps`; chat again and time its first token | whether R7 is hard (warm-up is the only path either way) |
| SP2 | What does an overlap or abort cost? | stream A; abort mid prompt-eval and mid-generation; start B at once; B's TTFT vs the idle baseline, 5 reps each | if B's TTFT exceeds baseline + 1 s, `QWEN_FIRST_TOKEN_MS` = max observed + 1 s; else it stays 6000 |
| SP3 | Empty pieces | count NDJSON lines with `content===''` before the first non-empty piece, and done-only streams | `ollamaChatStream` never yields `''` (T16) |
| SP4 | VRAM and hold | after a warm-up with `keep_alive:-1`: `/api/ps` size_vram and expires_at | the VRAM figure, and the flight go/no-go |

Changed constants go into qwenFallback.ts, citing the spike file.

## 9. Tests (each names the mutation that must turn it red)

**Harness.**
- `WhatToAnswerLLM.hedgeRedirect.test.ts` style: SDK stubbed by call order, plus a `'stall'` step that honours the request's abort signal.
- Qwen comes from a stubbed global `fetch` returning NDJSON.
- Fake timers.
- The T1 baseline is recorded from f5179279 BEFORE any edit.

| # | Case | Red when |
|---|---|---|
| T1 | Flag off: every hedge scenario (front wins, back wins, both fail -> redirect, both stall -> cap) equals the f5179279 baseline (chunks, SDK calls, console lines); fetch never called; no `qwen breaker:`/`qwen warm:` line [R13]. Shadow ON + flag OFF: the Ollama request body is byte-equal to f5179279's | the flag check is removed or inverted; the shadow request changes; a meeting-scope line is ungated |
| T2 | S: both stall; Qwen starts at 10 000 ms and wins; label `qwen-local (hedge)`; Gemini legs aborted; `other=` names a Gemini leg | no S timer / Qwen not added |
| T3 | Round-1 both 503: redirect runs (4 SDK calls), no Qwen | E fires on round-1 errors |
| T4 | All 4 legs 503: Qwen answers; no sentinel | redirect-round E removed |
| T5 | Round-1 both empty: Qwen answers | the empty case is excluded |
| T6 | Qwen first token at 6 001 ms: `aborted deadline`. Under E the Gemini error leads to the sentinel; under S a later Gemini token wins | deadline not armed |
| T7 | A Qwen winner still streaming at request + 8 s is not aborted | deadline not cleared at the first token |
| T8 | Consumer `.return()` after Qwen's first token aborts the fetch signal | no abort in `finally` |
| T9 | Ollama refused under S: a Gemini leg answering at 12 s keeps its time (±1 tick) | a Qwen error awaited or thrown |
| T10 | Once per answer: S in round 1, Qwen fails, both rounds fail: no second Qwen | `qwenTried` removed |
| T11 | No winner under S with Qwen failed: the Gemini front's error is thrown | Qwen's error thrown |
| T12 | Same tick: a Gemini token and the S timer: no Qwen start, no breaker count | the re-check is removed |
| T13 | Chain: Qwen emits a `__CUES__` block + prose with `**bold**`, a fence and `__MORE__` offers: `onCues` once, `onSuggestions` once, clean spoken text | Qwen bypasses `filteredAndNamed` |
| T14 | Qwen dies after a cue block, before prose: the redirect fronts 3.5-lite; cues are not re-reported | `pickFallback` / once-guard broken |
| T15 | Breaker, one mutant per case. All evaluated at hedge entry with a fake clock: 3 overload failures -> `OPEN` at the 4th entry, whose back is `qwen-local`; the first entry at or after OPEN + M -> `HALF-OPEN` + window line [R8]; aborted/not-started keep HALF-OPEN; a failure re-OPENs; a 3.1 token CLOSEs; 429 and aborted do not count; meeting start resets (flag on only). OPEN + 3.5 wins AFTER the 2.5 s trigger: `other=aborted` for the Qwen back and a `qwen leg: aborted reason=lost` line [R14]. Before the trigger it is `other=not-started` with no Qwen leg. Count rules [Q1], one mutant each:
  - entering OPEN sets the count to 0 (mutant: no reset, so HALF-OPEN re-OPENs at its first entry);
  - a real failure or `b31` record while OPEN is not counted and logs no second `OPEN` (mutant: counted, so OPEN is re-logged and M restarts);
  - in HALF-OPEN one failure gives `re-OPEN` at the next entry (mutant: threshold N, so it never re-opens);
  - a gated hedge while OPEN logs `qwen leg: skipped reason=images want=breaker-back` (Q4) | any transition broken / evaluated on a timer / `other=` changed / count rule broken / skipped line missing |
| T16 | `ollamaChatStream` never yields `''`; a leg with empty first pieces is not `empty` | empty pieces passed through |
| T17 | Typed chat (no signal) and image turns, flag on, breaker OPEN: back is 3.1; no fetch | breaker-back ignores the gates |
| T18 | Drill parse: refusal order; grammar; `both@4,both@8` armed; `both@4,stall@4` and `stall@33,b31@32-34` refused `parse` [R7]; ordinal reset at arm | gate reordered, kind-duplicate refused, ordinal-duplicate allowed |
| T19 | Drill effect: `both@2` fails answer 2 in both rounds with 0 SDK calls; `stall@n` legs not counted; `b31@a-b` gives exactly one count per answer, so OPEN comes at the 3rd answer's entry (not the 2nd), even when 3.5 wins before 2.5 s, and that answer's back is `qwen-local` [R6] | SDK called; drilled leg errors counted; record applied after the back is chosen |
| T20 | Flag on + start -> exactly one warm request; flag on + end -> one unload; flag off -> 0 fetches at start and end [R13] | warm-up/unload ungated or missing |
| T21 | Startup: `'1'` on (+ shadow disabled line); `''`/unset off; `'yes'` throws; `qwenShadowEnabled()` false when the fallback flag is `'1'` | parser loosened / shadow not disabled |
| T22 | `answeredBy` [R4, R5]: fixtures with head 3.5 + `gemini-3.1-flash-lite (hedge)`, and head 3.5 + `qwen-local (hedge)`; superseded pair (the superseding answer's hedge line); extended pair (`answeredBy` + `answeredByExtended`); redirect that fails after `(fallback)` -> null; mid-answer re-ask (3.5 `(hedge)` wins, then `ANSWER_RESTART` + `gemini-3.1-flash-lite (fallback)` + text) -> `gemini-3.1-flash-lite` in both engine and judge [Q3]; placeholder -> null; engine `placeholderFailure` -> null | first/head line used; `(fallback)` used before a visible token; judge reads `(hedge)` only; supersede/extend rule broken (incl. no lower bound on extend) |
| T23 | Blindness [R1]: `--export` items have no `answeredBy`/`answeredByExtended`; the sidecar has them per key; the merged judge file has them | the field leaks into the export or is lost at merge |
| T24 | DB: an `assist` row round-trips `answeredBy` through save -> load -> re-save (recovery); array metadata unchanged; `buildTimeline` ANSWER line with and without the field, where `buildTimeline` reads raw DB rows (interviewFormat 63) and so parses `metadata_json` itself (an array or a non-JSON value means no field) | the reader drops the field / array path changed |

## 10. Residual risks

- **R3.** While OPEN, Qwen answers a large share of the window (section 2 numbers), at Qwen quality (38/43 acceptable offline, 0 wrong). The window line and the per-reason share make it visible.
- **R4.** While OPEN, a redirect round still fronts 3.1-lite. That costs about 2.5 s only when 3.1 stalls; a fast 503 starts the back at once (`reason=front-error`, 11-24 line 4856).
- **R5.** A 429 / quota exhaustion does not trip the breaker. S and E still cover those answers.
- **R7.** Cold start is covered by the warm-up and `keep_alive -1`. It remains if Ollama restarts mid-meeting or the warm-up fails (logged).
- **R8.** Thermal/soak beyond about 20 min is unproven. Holding VRAM for a whole meeting may compete with other GPU use.
- **R9.** Qwen's cue/offer blocks may be malformed more often. S-CUE and QF-CHAIN show it.
- **R10.** While OPEN, a 3.5 stall plus a Qwen failure has no third leg, so the answer waits for the 30 s cap.
- **R11.** The tally's `answeredBy` needs the run's debug log (rotated logs lose it). The DB field keeps the app's own record.
- **R12.** The calibration run has no `qwen-local`, supersede or extend. Those paths are unit-proven only (T22) until a fallback flight is graded.
- **R13.** Ollama reloads a loaded model when a request's runner options (num_ctx, num_batch) differ from the loaded runner's, and an aborted leg cancels the reload (2026-11-25 drill smoke: every leg hit its deadline). The warm-up therefore sends the legs' own OPTIONS object; any future change to a leg's options must also reach the warm-up.

## 11. Not covered

- the `NATIVELY_VERBAL_HEDGE=0` stall race;
- the coding route and screenshot turns;
- typed chat;
- mid-answer death of a Gemini winner;
- Qwen as default;
- any quality grade of Qwen answers;
- the shadow side-by-side flight (separate, fallback OFF);
- Inkling;
- `#`-header stripping;
- score-b1 edits without an r-labelled flight.

## 12. Implementation tasks (ordered; one Sonnet implementer per task, test first, Opus review per task)

Common to every app task:
- Work on a branch from MAIN HEAD.
- Run the gates listed in Task 6 for that task's files.
- Never edit LLMHelper's qwenShadow call lines (pinned by qwenShadow.test.ts 54-56).

### Task 0: Live Ollama spike (lab only; no app, no Gemini)

- **Files:**
  - `natively-lab\sp\fix-1125\spike-ollama\spike.mjs`
  - `SPIKE-qwen-ollama.md`
- **Do:** SP1-SP4 (section 8). Print counts and ms only. Calibrate the timer code on a known case (an idle request with a known TTFT range) before trusting it.
- **Done when:** the record names each answer, and every constant it changes, with provenance. **Stop rule:** if SP4 shows the model does not fit beside the app, stop and report.

### Task 1: Ollama client + flag/constants module

- **Files:**
  - new `electron/llm/qwenLocal.ts` (`ollamaChatStream`);
  - new `electron/llm/qwenFallback.ts` (flag, constants, `qwenTried`, describe-at-startup);
  - `electron/llm/qwenShadow.ts`: export `OPTIONS` and `OLLAMA_CHAT`; `qwenShadowEnabled` returns false when the fallback flag is `'1'`;
  - `electron/main.ts`: startup lines.
- **Tests:**
  - T16 and T21;
  - `ollamaChatStream` deadline cleared at the first piece and fetch aborted in `finally` (unit level of T7/T8);
  - the existing `qwenShadow.test.ts` green and unchanged.

### Task 2: Hedge third leg (S and E), no breaker

- **Before any edit:** record the T1 baseline at f5179279.
- **Files:**
  - `electron/LLMHelper.ts`: `streamGeminiWithHedge`, `start()` factory, dynamic race, `round` parameter through `streamGeminiWithStallFallback`.
- **Tests:** T1 (minus the meeting-scope part), T2-T14.

### Task 3: Circuit breaker + meeting-scope warm-up/reset/unload

- **Files:**
  - `electron/llm/qwenFallback.ts`: breaker state, evaluated at hedge entry;
  - `electron/LLMHelper.ts`: back choice, failure counting, `other=` rule [R14];
  - `electron/main.ts`: `startMeeting` warm-up + reset, `endMeeting` unload, all flag-gated.
- **Tests:** T15, T17, T20; T1's meeting-scope assertions.

### Task 4: Gemini-fail drill

- **Files:**
  - `electron/services/faultDrill.ts`: `parseGeminiFailDrill`;
  - `electron/main.ts`: arm in `startMeeting`, plus the setter;
  - `electron/LLMHelper.ts`: ordinal, drilled legs without SDK calls, the `b31` entry record.
- **Tests:** T18, T19.

### Task 5: answeredBy in the app record

- **Files:**
  - `electron/IntelligenceEngine.ts`: track the sentinel at the first visible token; null on placeholder; pushUsage;
  - `electron/db/DatabaseManager.ts`: write and read;
  - `electron/archive/interviewFormat.ts`: header.
- **Tests:** T24 and the engine part of T22.

### Task 6: Grading tooling (MAIN golden + lab)

- **Files:**
  - `electron/test/golden/interview60.judge.mjs`: `pairAnswers` rules, `--export` strip + sidecar, merge via `baseOf`;
  - `electron/test/golden/interview60.judge.test.ts`;
  - lab `fix-1125\grade-1125\tally.mjs` (`--calibrate`).
- **Tests:** T22 (judge part), T23.
- **Calibration:** run on 2026-11-23T12-08-13-b1-final; it must print 100 % per-pair agreement, with per-model sums equal.
- **Gates for all app tasks:**
  - root `tsc` + `tsc -p electron/tsconfig.json` (6 pre-existing errors);
  - Vitest from a temp cwd with `--root MAIN`;
  - build + dist marker after Task 5.

### Task 7: Drill smoke reader with self-test

- **Files:**
  - lab `fix-1125\smoke\read-smoke-qf.mjs`;
  - the launcher (copy of the b1 smoke launcher with the section 7 arm).
- **Self-test:**
  - a synthetic passing log built from the real line formats;
  - each QF row broken once (must flip exactly that row);
  - plus a known real log: the 11-24 smoke must read QF-FLAG FAIL ("not on") and the QF rows "no drill", proving the reader does not pass an un-drilled run.
- **Done when:** the self-test passes. The live drill smoke itself is the next step after landing, not part of this task.

## rev3a (2026-11-25, after the final review; Tasks 6-7 amendments)

- **7, turn naming:** the more recent of the latest `answer queue: start` and the latest `dispatch: answer` (see 7).
- **4.3, Live-router answers:** a claimed full line whose text equals a `[RouterAnswer]` `kind:"live"` capture after the pair's start is written by the Live router: `answeredBy = gemini-3.8-live` (never null, never a hedge model whose `(hedge)` line landed first). `--calibrate` checks label and text for every Live-delivered pair (11-23: 20 of 47; 11-25: 24 of 47).
- **7, QF-CHAIN:** when the Live router showed the drilled turn (a live capture equals the full text, or there is no full line), the chain is read from that turn's `[RouterAnswer]` `shadow`/`appended` capture, with the same 0 `__CUES__` / 0 `__MORE__` / 0 fence bar, and the reading says so.
- **7, guard:** the QF launcher calls `guard-qf.mjs`, a generated COPY of guard-b1.mjs (the b1 guard is not edited): the 8 QWEN/DRILL names join the `.env` name list, and a row q1 checks the exact QF env values, the BUILT startup line and the BUILT drill parse (5 tokens); the two new app files join the stale-build list.
- **7, b1 rows the drill can move:** S-H (drilled dispatches are INFO, not counted unanswered), S-CUE (counts every answer, drilled Qwen ones included; read QF-CHAIN beside it), D1/D2 (only if a drilled answer falls in their windows, reported). S-SL, S-FLAG, OBS, S-R1/S-R2 are not moved.
