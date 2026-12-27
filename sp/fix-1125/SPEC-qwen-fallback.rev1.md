# SPEC: local-Qwen fallback leg (NATIVELY_QWEN_FALLBACK), rev 1

- Design approved by the user in chat on 2026-11-24.
- Grounded in MAIN f5179279.
- rev0 (SPEC-qwen-fallback.rev0.md) was reviewed in SPEC-qwen-fallback.review.md: READY_WITH_FIXES, F1-F15. Every finding is addressed here under the controller's rulings. The `[F#]` tags mark where.
- Implementation: Sonnet, test first. Review: Opus.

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
- (b) `other=` in `won by` keeps naming the Gemini non-winner. When Qwen wins, it names the earlier-started Gemini leg. Qwen's own state appears only on `qwen leg:` lines. The `won by` format the readers parse is unchanged.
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
- Drilled legs count only for drill kind `b31` (section 7).

**States** [F6]:
- **CLOSED to OPEN.** After N = 3 counted failures in a row, the breaker opens for M = 10 min.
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

## 4. Answer source end to end [F1]

1. **Stream.**
   - The hedge yields `__model_source:qwen-local (hedge)__`. It matches `HEDGE_WINNER`, and the engine's `[^_]+` regex keeps it, so main logs `[Main] answer source: qwen-local (hedge)`.
   - `won by qwen-local at <ms>ms; other=<gemini leg state>` keeps its format.
   - The Ollama tag contains `_` and is never used as the label.
2. **App record.**
   - `IntelligenceEngine` keeps `answeredBy` = the model of the LAST `(hedge)`/`(fallback)` source sentinel seen in the stream. The head label is not used. Null if none.
   - It passes `answeredBy` in the `pushUsage({ type:'assist', ... })` entry (~590).
   - `DatabaseManager` (~1063) writes `metadata_json = JSON.stringify({ answeredBy })` for `assist` rows with `answeredBy`. Today those rows store null. The reader at ~1222 ignores non-array metadata, so loading is unchanged.
   - `electron/archive/interviewFormat.ts` `buildTimeline` renders the ANSWER header as `ANSWER [assist] by <answeredBy>` when present.
   - `renderInterviewJson` already emits the raw rows.
   - `scripts/export-interview.mjs` needs no change: it uses interviewFormat.
   - Tests: `interviewFormat.test.ts` (header with and without the field) and a DatabaseManager round-trip case.
3. **Grading pairs.** In `electron/test/golden/interview60.judge.mjs`:
   - `pairAnswers` adds `answeredBy`: the model of the LAST `[Main] answer source: (\S+) \((hedge|fallback)\)` line positioned after the pair's effective start (`effIdx`) and before its `[Answer] full:` line. Every answer first logs the plain head label, which must be skipped. If there is no suffixed line, use `null`.
   - `baseOf` (245) carries `answeredBy`, so `interview60.judge.pairs.json` has it.
   - Test in `interview60.judge.test.ts`: a log with head label + `(hedge)` line gives the hedge model. Mutation: taking the first source line gives `gemini-3.1-flash-lite` for every answer, and the test must fail.
4. **Lab tally.** New `natively-lab\sp\fix-1125\grade-1125\tally.mjs`, copied from `fix-1123\grade-1123\tally.mjs`:
   - joins verdicts to `<run>\interview60.judge.pairs.json` by id;
   - prints acceptable/weak/wrong per `answeredBy`, plus a row `qwen-local n=<k>`.
   - Calibration: on the 11-23 b1-final run, the per-`answeredBy` counts must equal that run's `won by` split from check-smoke-cues line 94, minus unpaired answers.
5. **score-b1.mjs.**
   - Its K1 rule (`R4.models`, line 36) applies only to `--label b1-final-r4|r6`.
   - It must not VOID on `qwen-local`: add `'qwen-local'` to `R4.models` and a count `qwen-local <n>` to `ROW ANSWER-MODEL`.
   - It is a pinned, registered scorer (sha pins), so the edit goes in with a written amendment, and only if an r-labelled flight is planned. The b1-final flights use path 4.

## 5. Never block Gemini; warm and hold the model [F2]

**Warm-up at meeting start.** Flag on only, from main.ts `startMeeting` (2064), fire-and-forget:
- send `POST /api/generate {model, keep_alive: -1}` with no prompt, which loads the model;
- then read `/api/ps`;
- log `[LLMHelper] qwen warm: ok <ms> vram=<MB>` or `qwen warm: failed <msg>`;
- the request has a 120 s timeout and never awaits meeting start.

**Holding the model.**
- During a meeting every Qwen request also sends `keep_alive: -1`, so a leg never shortens the hold.
- `endMeeting` (2609) sends `keep_alive: 0` (unload) and logs `qwen warm: released`.
- The VRAM cost is measured in the spike (SP4) and stated in the pass record; the model holds it for the whole meeting.
- A leg allowed before the warm-up finishes still runs; its 6 s deadline covers a cold model.

**Fast failure, no extra waits.**
- The leg's fetch is created only at its trigger. A refused connection or non-200 settles it `error` at once.
- Gemini legs never await Qwen.
- There is no `/api/ps` probe per leg.

**Log lines**, prefix `[LLMHelper] qwen leg:` [F3a, F15]:
- `start reason=<stall|both-failed|breaker-back> round=<first|redirect> model=<tag> at <ms>ms`
- `first token at <ms>ms (leg <ms>ms)`
- `done promptTok=<n> promptMs=<ms> evalTok=<n> evalMs=<ms> doneReason=<r>`
- `skipped reason=<images|no-signal|tried|hedge-off>`
- `aborted reason=<deadline 6000ms|lost|answer-aborted|consumer-closed>`
- `failed: <message, 160 chars>`

**Model.** `NATIVELY_QWEN_FALLBACK_MODEL`, default `QWEN_SHADOW_DEFAULT_MODEL` (`qwen3.8-27b:ud-q3_k_xl`) [F15].

## 6. Flag, and the shadow [F3]

**`NATIVELY_QWEN_FALLBACK`:**
- exactly `'1'` is on;
- unset or empty is off;
- anything else is refused at startup.

**Startup line.** `[Main] qwen fallback: on model=<m> stall=<ms> first-token=<ms> breaker=<N>/<M>min` or `[Main] qwen fallback: off`.

**Shadow rule (controller ruling, simplest correct).** With `NATIVELY_QWEN_FALLBACK=1` the Qwen SHADOW is disabled:
- `qwenShadowEnabled()` returns false when the fallback flag is `'1'`;
- main logs `[Main] qwen shadow: disabled (NATIVELY_QWEN_FALLBACK=1)`;
- so no shared lock, no preemption, and no prompt-cache flattery: the leg's TTFT is the production TTFT;
- LLMHelper's shadow call lines (pinned by `qwenShadow.test.ts`) are untouched; the check lives inside `qwenShadowEnabled`;
- the shadow-vs-app side-by-side comparison runs in a separate flight with the fallback OFF.

Two Qwen calls can still overlap: the aborted loser of answer k and answer k+1's leg. The abort-in-`finally` guarantee (section 1) is what prevents this, and the spike's SP2 measures what an overlap costs.

**Flag off is byte-identical.** Every yielded chunk, every SDK/fetch call, and every per-answer log line is unchanged. The breaker does not count. The exceptions are:
- the startup line;
- the DB `answeredBy` metadata (section 4.2), which is written with the flag off too, so baseline flights get the split as well. This is an observability field, not behaviour.

## 7. Fault-injection drill [F10, F11, F15]

**`NATIVELY_DRILL_GEMINI_FAIL`**, a comma list. `parseGeminiFailDrill(spec, { packaged, harness, qwenOn })` goes in `electron/services/faultDrill.ts`. Refusal order: `packaged`, `not-harness`, `qwen-off`, `parse`.

It is armed in `startMeeting` for every live mode, unlike `armFaultDrill`, which needs Live. The answer ordinal resets to 0 at arm time. The ordinal is counted once per `answerSignal` at round-1 hedge entry, and probe questions count.

**Tokens:**
- `both@<n>`: every Gemini leg of answer n, in both rounds, rejects at once with `drill: forced failure`. This exercises E.
- `stall@<n>`: the legs of answer n never yield until stop or answer abort. This exercises S, the 11-24 shape.
- `b31@<a>-<b>`: deterministic breaker. At round-1 hedge entry of each answer a..b, one counted failure is recorded (`drill: synthetic 3.1-lite 503`), and any 3.1 leg of that answer rejects with it. The breaker therefore opens at the N-th drilled answer, whatever 3.5's timing. Ranges must be contiguous and at least N long.

**No SDK call.** A drilled leg never calls `streamWithGeminiModel`.

**Log lines**, once per round (not per leg):
- `[Drill] armed gemini-fail <spec>`
- `[Drill] refused reason=<...>` (already a hard failure in S-H)
- `[Drill] gemini-fail answer=<n> kind=<both|stall|b31> round=<first|redirect>`

**Breaker lines**, prefix `[LLMHelper] qwen breaker:`:
- `reset (meeting start)`
- `3.1-lite failure <k>/<N> (<overload|stall|drill>)`
- `OPEN <M>min`
- `HALF-OPEN`
- `CLOSED`
- `re-OPEN`
- the window line from section 2

The hedge's `verbal hedge: front=X back=qwen-local` line differs from today only while the breaker is OPEN [F15].

**Smoke arm** (about 26 min, about 49 answers including 2 probes):
- `NATIVELY_QWEN_FALLBACK=1`
- `NATIVELY_QWEN_SHADOW` empty
- `NATIVELY_QWEN_BREAKER_MIN=3`, so HALF-OPEN is seen inside the smoke
- `NATIVELY_DRILL_GEMINI_FAIL=both@4,both@8,stall@6,stall@10,b31@32-34`
- `NATIVELY_FAULT_DRILL=router-drop@600,ear-mute@750`, kept as the existing smoke does, so D1/D2 still run
- Drilled ordinals avoid the 600-900 s window (about answers 17-28).

**Reader.** `natively-lab\sp\fix-1125\smoke\read-smoke-qf.mjs`, a copy of `read-smoke-b1.mjs` with every original row plus the rows below. It has a pure `analyze()` and a `--self-test` that breaks each bar once.

- **QF-FLAG.** `qwen fallback: on` and `qwen shadow: disabled` are both logged.
- **QF-E / QF-S.**
  - A drilled answer is **exercised** if no `dispatch: supersede` and no new answer dispatch intervenes before its `won by`.
  - A superseded drilled answer is reported "not exercised", with its turn.
  - For each exercised answer, in order within 30 s of its first drill line:
    - QF-E: `qwen leg: start reason=both-failed round=redirect`;
    - QF-S: `qwen leg: start reason=stall`;
    - then `won by qwen-local`;
    - then `[Main] answer source: qwen-local (hedge)`;
    - with no `answer failed turn=` in between.
  - Bar: at least 1 exercised per kind, and every exercised one passes.
- **QF-B.**
  - `OPEN` follows the 3rd counted `drill` failure line.
  - Every later hedge until `HALF-OPEN` logs `back=qwen-local`, except gated ones: images, which are none in the smoke.
  - `HALF-OPEN` comes 3 min ± 30 s after `OPEN`.
  - The window line is present.
- **QF-ONLY.** Outside drilled answers and the OPEN window, `qwen leg: start` lines are 0. A real-stall `reason=stall` is listed and reported, not failed.
- **QF-CHAIN.** check-smoke-cues is CLEAN on exercised answers. The count of `#` in qwen-local spoken answers is reported as an observation only.
- **QF-TTFT.** Leg ms (first token) p50/max and the `promptMs` of every leg are reported. Bar: all <= 6000.
- **QF-WARM.** `qwen warm: ok` is logged before the first drilled answer.

## 8. First implementation task: live Ollama spike [F2]

Local Ollama only. No Gemini, no app. The script goes in `natively-lab\sp\fix-1125\spike-ollama\`, the record in `SPIKE-qwen-ollama.md`. Prompts are a fixed synthetic ~4.7k-token text, not a captured prompt.

| # | Question | Method | Decides |
|---|---|---|---|
| SP1 | Does an aborted request keep the cold load going? | unload (`keep_alive:0`); chat; abort at 6 s; wait 30 s; `/api/ps`; chat again, measure TTFT | if the load stops, warm-up is the only path (it already is) and R7 is hard |
| SP2 | Cost of an overlap / preemption | stream A; abort it mid prompt-eval and mid-generation; start B at once; B's TTFT vs the idle baseline (5 reps each) | if B's TTFT > baseline + 1 s, `QWEN_FIRST_TOKEN_MS` = max observed + 1 s, else stays 6000 |
| SP3 | Empty pieces | count NDJSON lines with `content===''` before the first non-empty piece, and done-only streams | `ollamaChatStream` never yields `''` (test T16 either way) |
| SP4 | VRAM and hold | after warm with `keep_alive:-1`: `/api/ps` size_vram and expires_at | the VRAM figure stated in the pass record and the flight's go/no-go |

Constants that change go into qwenFallback.ts with the spike file named as provenance.

## 9. Tests (test first; each names the mutation that must turn it red)

**Harness.** `WhatToAnswerLLM.hedgeRedirect.test.ts` style: the SDK is stubbed by call order. Add a `'stall'` plan step that honours the request's abort signal. Qwen comes from a stubbed global `fetch` returning NDJSON, so the real `ollamaChatStream` is exercised. Fake timers.

**T1 baseline** [F12]. Recorded from f5179279 BEFORE any edit: chunks, SDK calls, console lines.

| # | Case | Red when |
|---|---|---|
| T1 | Flag off, every hedge scenario (front wins, back wins, both fail -> redirect, both stall -> cap) equals the f5179279 baseline; fetch never called. Plus shadow ON + flag OFF: the Ollama request body string is byte-equal to the f5179279 shadow's | the flag check is removed or inverted, or the shadow request changes |
| T2 | S: both stall; Qwen starts at 10 000 ms, wins; label `qwen-local (hedge)`; Gemini legs aborted; `other=` names the Gemini leg | no S timer, or Qwen not added |
| T3 | Round-1 both 503: redirect runs (4 SDK calls), no Qwen | E fires on round-1 errors |
| T4 | All 4 legs 503: Qwen answers; no sentinel | redirect-round E removed |
| T5 | Round-1 both empty: Qwen answers [F8] | the empty case is excluded |
| T6 | Qwen first token at 6 001 ms: `aborted deadline`. Under E the original Gemini error -> sentinel; under S a later Gemini token wins | deadline not armed |
| T7 | A Qwen winner still streaming at request + 8 s is not aborted [F5i] | deadline not cleared at the first token |
| T8 | Consumer `.return()` after Qwen's first token aborts the fetch signal [F5ii] | no abort in `finally` |
| T9 | Ollama refused under S: a Gemini leg answering at 12 s keeps its first-token time (±1 tick) | a Qwen error awaited or thrown |
| T10 | Once per answer: S in round 1, Qwen fails, both rounds fail: no second Qwen | the `qwenTried` check removed |
| T11 | No winner under S, with Qwen failed: the thrown error is the Gemini front's [F4c] | Qwen's error thrown |
| T12 | Same-tick: Gemini token and S timer in one tick: no Qwen start, no breaker (b) count [F4e] | the re-check is removed |
| T13 | Chain: Qwen emits a `__CUES__` block + prose with `**bold**`, a fence, and `__MORE__` offers: `onCues` once, `onSuggestions` once, clean spoken text [F13: no header case] | Qwen bypasses `filteredAndNamed` |
| T14 | Qwen dies after a cue block, before prose: the redirect fronts 3.5-lite; cues are not re-reported [F9] | `pickFallback` changed / once-guard broken |
| T15 | Breaker cases (one mutant each): 3 overload failures -> OPEN, 4th back = `qwen-local`; at +10 min HALF-OPEN; aborted/not-started keep HALF-OPEN; a failure re-OPENs; a 3.1 token CLOSEs; 429 and aborted do not count; meeting start resets [F6, F7] | any transition broken |
| T16 | `ollamaChatStream` with empty first pieces never yields `''`, and the leg is not `empty` [F12] | empty pieces passed through |
| T17 | Typed chat (no signal) and image turns with the flag on and the breaker OPEN: back is 3.1, no fetch [F6] | breaker-back ignores the gates |
| T18 | Drill parse: each refusal in order; grammar; duplicates/malformed -> `parse`; ordinal reset at arm | gate reordered/dropped |
| T19 | Drill effect: `both@2` fails answer 2's legs in both rounds with SDK calls = 0 for answer 2 [F11]; `stall@n` legs are NOT counted by the breaker (they would be under rule (b)) [F12]; `b31@a-b` opens the breaker at the 3rd answer even when 3.5 wins before 2.5 s | drill makes SDK calls, drill stalls counted, or b31 depends on the back starting |
| T20 | Warm-up: flag on + meeting start -> exactly one `/api/generate` warm request; flag off -> none; `endMeeting` -> one unload [F2] | warm-up ungated or missing |
| T21 | Startup: `'1'` on (+ shadow disabled line); `''`/unset off; `'yes'` throws; `qwenShadowEnabled()` false when the fallback flag is `'1'` [F3] | parser loosened / shadow not disabled |
| T22 | `answeredBy`: engine pushUsage, DB metadata round trip, interviewFormat header, judge `pairAnswers` (last suffixed line, not the head) [F1] | head label used / field dropped |

**Gates.**
- root `tsc`;
- `tsc -p electron/tsconfig.json` (6 pre-existing errors);
- Vitest from a temp cwd with `--root MAIN`;
- the existing `qwenShadow.test.ts` unchanged and green;
- the build plus a dist marker.

**Live proof (rule 7):** the spike (section 8), then the drill smoke (section 7). Unit tests are not live evidence.

## 10. Residual risks

- **R2** [F3]. Resolved by the shadow-off rule. The per-leg `promptMs` line still lets a reader spot an unexpected cache hit.
- **R3** [F14]. While the breaker is OPEN, Qwen answers a large share of the window (see the numbers in section 2), at Qwen quality (38/43 acceptable offline, 0 wrong). The window line and the flight's per-reason share make it visible.
- **R4** [F15]. While OPEN, a redirect round still fronts 3.1-lite. That costs about 2.5 s only when 3.1 STALLS: a fast 503 starts the back at once (`reason=front-error`, 11-24 line 4856).
- **R5.** A 429 / daily-quota exhaustion does not trip the breaker. S and E still cover those answers.
- **R7.** Cold start is covered by the meeting-start warm-up and `keep_alive -1`. It remains if Ollama restarts mid-meeting or the warm-up fails (logged). SP1 decides whether an aborted leg at least finishes the load.
- **R8.** Thermal/soak beyond about 20 min of calls is unproven. Holding VRAM for a whole meeting (SP4) may compete with other GPU use.
- **R9.** Qwen's cue/offer blocks may be malformed more often. S-CUE may move on drilled items.
- **R10** [F15]. While OPEN, a 3.5 stall plus a Qwen failure has no third leg: S cannot start a second Qwen and 3.1 is excluded, so the answer waits for the 30 s cap.
- **R11.** The tally's `answeredBy` depends on the `[Main] answer source:` lines being present in the run's debug log. A rotated log loses them, though the DB field keeps the record.

## 11. Not covered

- the `NATIVELY_VERBAL_HEDGE=0` stall race;
- the coding route and screenshot turns;
- typed chat;
- mid-answer death of a Gemini winner (the re-ask is unchanged);
- Qwen as default;
- any quality grade of Qwen answers (the drill smoke is a seam proof);
- the shadow side-by-side flight (separate, fallback OFF);
- Inkling;
- `#`-header stripping (F13);
- score-b1 edits unless an r-labelled flight is planned.
