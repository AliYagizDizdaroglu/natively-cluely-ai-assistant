# fix-1119 SPEC + PLAN review (fresh Opus reviewer, 2026-11-19)

**Verdict: READY WITH FIXES.** B, F and G1 can be built now as written. A needs C1 and I1 applied to SPEC/PLAN before Task 2 starts. I2 and I3 should land in the same tasks. Every fix below is exact and small.

Counts: Critical 1, Important 3, Minor 7.

Scope of this review: read-only on MAIN @ 063c7712 (`fix/coding-style-suffix-all-gemini`). Evidence run is 2026-11-17T05-22-59-b1-final.

What I verified:

- **F:** I ran the plan's exact F change against every run folder in a scratch copy of `interview60.metrics.mjs` and `interview60.lib.mjs`. The result matches SPEC F.3 exactly:
  - totals: doubles 65 to 46, race losses 45 to 30, answers to nobody 11 to 11;
  - 11-17: no double, no race loss, 47 answered;
  - the EF06 double in the 11-11 10:01 smoke is kept;
  - st25 races are kept (17-38: ST02, ST03, ST04; 21-26: ST02, ST03 plus the SQ01 double);
  - owner-only changes appear in 10-11 b1-final and 11-11 00:07.
- **F test:** I ran the plan's synthetic F test against both module versions.
- **F root cause:** confirmed on the 11-17 log:
  - RH02 played 05:17:51.0 (window ends 05:18:52.6);
  - RH15's answer dispatch is at 05:18:43.105 (L3944);
  - RH15's mark at 05:18:42.224 is the -72 ms one;
  - RH02's own answer is at 05:17:55.925 (L3779).
- **B evidence:** confirmed. 11-17 has 10 `other=failed` lines (all `won by gemini-3.1-flash-lite`, so the front failed), 2 `reason=front-error` lines and 42 `reason=trigger` lines.
- **EF01 chain:** confirmed. L755 won at 2378 ms, L759 `Stream failed` 74 ms later, L766 the `[Answer] full:` line, L768 `kind=completed`.

---

## Critical

### C1. The typed-chat path uses the hedge directly. After A, a mid-answer death there would show `__answer_restart__` as text, followed by a second answer.

**Evidence**

- `electron/ipcHandlers.ts:538-600`: a typed, non-coding question on a Gemini-family selection (the default is `gemini-3.1-flash-lite`) calls
  `llmHelper.streamVerbalWithGeminiFlash(userContent, verbalSystemPrompt, undefined, selectedModel)` (L587).
- That call passes no answer signal. It goes to `streamGeminiWithStallFallback` and then to `streamGeminiWithHedge` (LLMHelper.ts:3499-3500).
- Its consumer loop (L591-600, L622-635) only knows `__model_source:` chunks. Every other chunk goes to:
  - `gemini-stream-token` (the bubble);
  - `PhoneMirrorService.publishToken`;
  - `fullResponse` (history).
- After A, `deliverWithMidAnswerReask` (PLAN L322/L326) yields `ANSWER_RESTART`, then the label, then the re-ask, on this path too. The reader would see the dead partial, a literal `__answer_restart__`, then the whole new answer. That is the double answer A exists to prevent, plus a leaked sentinel.
- SPEC A.3/A.4 and the PLAN never mention this consumer.
- Today the same failure shows the partial and then an error, which is strictly better.

**Exact fix:** re-ask only for callers that honour the sentinel. The minimal gate is the engine's answer signal:

- Every engine generation passes one: `IntelligenceEngine.ts:483` passes `answerAbort.signal`, WhatToAnswerLLM forwards it on all three verbal calls (L357, L369, L463), and `streamChat` forwards it at L2758.
- The typed path and every other caller pass none.

In PLAN Task 2 Step 5, `deliverWithMidAnswerReask`, change the catch to:

```ts
    } catch (err) {
      // Only the engine's generations carry an answerSignal, and only they honour ANSWER_RESTART (WhatToAnswerLLM → engine →
      // arbiter → renderer). The typed-chat IPC path (ipcHandlers gemini-chat-stream) streams this hedge with no signal and would
      // print the sentinel and append a second answer: it keeps today's propagation.
      if (!answerSignal || answerSignal.aborted) throw err;
      failure = err;
    }
```

Tests, tasks and docs that follow from this:

- **PLAN Task 2 tests:** in the new describe, use a signal-carrying technical helper:
  `const technicalA = (h: LLMHelper, s: AbortSignal = new AbortController().signal) => h.streamChat('how do you make ingestion idempotent', undefined, undefined, VERBAL_WHAT_TO_ANSWER_PROMPT, false, 'gemini-3.1-flash-lite', undefined, s);`
  Use it in A1, A1b, A2, A3, A6 and A7 instead of `technical(...)`.
- **New test A9 (scope pin, typed path):**
  - `plan.push(MID())`;
  - `drainUntilError(new LLMHelper('fake-gemini-key').streamVerbalWithGeminiFlash('what is a docker image', VERBAL_WHAT_TO_ANSWER_PROMPT, undefined, 'gemini-3.1-flash-lite'))`;
  - expect `err.message === 'Incomplete JSON segment at the end'`, `asked()` length 1, and no `ANSWER_RESTART` in the chunks.
  - This passes before and after the fix. Add it to Step 4's "already PASS" list.
- **PLAN Task 4:**
  - W1 and W2 must pass a signal as `generateStream`'s 10th argument: `..., (c) => cues.push(c), undefined, new AbortController().signal)`; W2 likewise with `undefined` for onCues.
  - Without it, W1 stays red after Task 4.
- **PLAN Task 11 probe, L1078:** pass `undefined, new AbortController().signal` after the cue callback. Otherwise the post-fix probe reads `restarts:0` and fails for the wrong reason.
- **Gate list:** add `electron/ipcHandlers.typedPrompt.test.ts` to Task 10's vitest list.
- **SPEC A.3:** add a sentence naming the typed-chat consumer and why it is excluded.
- **SPEC A.8:** add the row "no answerSignal (typed chat): unchanged | A9".

---

## Important

### I1. Task 3's `cutAtWordBudget` test can never pass. It would push the implementer to bend the code.

**Evidence**

- PLAN L448-456 uses `{ limit: 80, floor: 40 }` and the source `'One two three. Four fi'`, then `ANSWER_RESTART`.
- In stream mode, `cutAtWordBudget` (verbalStreamFilter.ts:955-979) emits `"One two three."`. It then emits `" Four fi"` at once:
  - there is no sentence end after it;
  - there is no trailing terminator, so nothing is held;
  - `emitted` (3) is below `floor`.
- So `"Four"` is already out before the sentinel, and `expect(out.join('')).not.toContain('Four')` fails with or without the fix.
- In the app, SPOKEN_WORD_GUARD (200/200/200) holds only a trailing terminator, so the "held tail" this test claims to cover needs buffer mode to exist.

**Exact fix (PLAN L448-456):** use `floor: 2` so the tail is really held. Assert on each side of the sentinel:

```ts
    it('fix-1119 A: ANSWER_RESTART passes through, drops the dead stream\'s held tail and restarts the count', async () => {
        async function* src() { yield 'One two three. Four fi'; yield ANSWER_RESTART; yield 'Alpha beta.'; }
        const done: any[] = []; const out: string[] = [];
        for await (const c of cutAtWordBudget(src(), { limit: 80, floor: 2, onDone: (r) => done.push(r) })) out.push(c);
        const at = out.indexOf(ANSWER_RESTART);
        expect(out.slice(0, at)).toEqual(['One two three.']);   // " Four fi" was held (buffer mode past floor) and is dropped
        expect(out.slice(at + 1).join('')).toBe('Alpha beta.');
        expect(done).toEqual([{ words: 2, cut: false, allowance: false }]);
    });
```

With `floor: 2` this fails before the fix: the sentinel is glued into the held buffer. Traced through L953-1018 it passes after the fix.

### I2. The 8000 ms deadline rests on an unmeasured "2 s already spent". The state it guards against ends worse than today.

**Evidence**

- QB1 (`answerQueue.ts:138-150`) restarts its stall timer on every engine `suggested_answer_token` (main.ts:2775), meaning every visible token.
- It releases the queue `stallMs` after the last visible token, and only matters when another turn is queued. That release starts the next answer, whose `startGeneration()` aborts this generation (IntelligenceEngine.ts:102-104).
- SPEC A.4.1 / PLAN L371-373 subtract a fixed 2 s for "time already spent since the dead stream's last token". Nothing measures it. The 11-17 death came 74 ms after the first token (L755 to L759), but a socket that hangs and then closes can die seconds after its last chunk.
- The deadline also bounds only the re-ask's first raw chunk. The queue clock keeps running until the re-ask's first visible token, which comes after its cue block has streamed and been stripped.
- If the release lands inside the re-ask, the generation is aborted:
  - the re-ask returns quietly (SPEC A.4.1 "Generation signal fires");
  - the engine ends `aborted` (IntelligenceEngine.ts:548-555) with no `suggested_answer`, no history and no `[Answer] full:` line;
  - the bubble is left on the dead partial.
- Today the same turn shows the partial, then the failure text, and ends `completed` with an `[Answer] full:` line the grader reads.

**Exact fix:** in `deliverWithMidAnswerReask`, time the dead stream's last chunk. Hand the remaining budget to the re-ask, and skip it when too little is left:

```ts
    let failure: unknown;
    let lastChunkAt = Date.now();
    try {
      for await (const chunk of delivered) { lastChunkAt = Date.now(); yield chunk; }
      return;
    } catch (err) { ... as C1 ... }
    // QB1: the queue releases (and the next answer aborts this one) `stall` ms after the last VISIBLE token; the re-ask must show its
    // first words inside what is left, less 2 s for its own cue block. Too little left: today's handling.
    const stall = answerStallMs() || DEFAULT_ANSWER_STALL_MS;
    const deadlineMs = stall - (Date.now() - lastChunkAt) - 2_000;
    if (deadlineMs < 1_000) { console.warn(`[LLMHelper] verbal re-ask: skipped, ${Date.now() - lastChunkAt}ms since the last token of ${model} (${(failure as Error)?.message ?? String(failure)}); ending the answer as before`); throw failure; }
    yield* this.reaskAfterMidAnswerFailure(model, failure, userMessage, imagePaths, systemInstruction, answerSignal, deadlineMs);
```

Notes on this change:

- `for await` with `yield chunk` keeps today's close semantics: a consumer's `.return()` closes `delivered` through IteratorClose.
- `reaskAfterMidAnswerFailure` takes `deadlineMs` as a parameter instead of computing it.
- A1-A8 are unchanged, because the fake dies at once and the deadline stays 8000.

Add one test: `{ chunks, thenError }` plus a delay before the throw, i.e. extend MidStep with `afterMs`, where the fake waits `afterMs` after its chunks. With `afterMs: 7500`, expect:

- no second request;
- the original error;
- one `verbal re-ask: skipped` warn.

Also:

- **SPEC A.4.1:** replace the provenance sentence.
- **SPEC A.8:** add the row "queue released during the re-ask: quiet `aborted` end, partial on screen (residual, bounded by the above)".

### I3. The restart flag is sent even when nothing of the turn is on screen. The arbiter tests miss the Live-shown and appended modes, and Task 6 test 1 cannot fail.

**Evidence**

- The arbiter already strips `replace` when a turn has shown nothing (`routerArbiter.ts:368`, fix4: "replace:true overwrites the previous bubble, so it is kept only when this turn already has visible text"). `restart` gets no such guard.
- Pending mode: `onRestart` drops the held tokens (PLAN L785-788), so the released restart token is the turn's FIRST visible token but still carries `restart:true`.
- Same when the dead stream died before any visible token, e.g. inside its cue block. The engine still sets `restartNext` (PLAN L713-719).
- On the unkeyed renderer path, `applyAnswerToken` would then REPLACE the text of whatever `unkeyedStreamingTarget` returns (answerMessages.ts:89-101). That is the last streaming, unkeyed what_to_answer bubble. It need not belong to this turn: a stall-released, aborted previous answer never gets its final, so it stays `isStreaming`.
- PLAN Task 6 test 1 (L746-759), router down, pipeline mode, passes on 063c7712 unchanged:
  - `sendPipeline` spreads `o.p`, so `restart:true` reaches `sent[3]` without any code change;
  - nothing else it asserts depends on `onRestart`;
  - so Step 2's "expect FAIL" is false for it.
- Live-shown turns (19 of 51 showed Live on 11-17, per SPEC "Not shown") get no arbiter test at all. In `live` mode the shadow is held and later captured or appended.

**Exact fix**

- **Engine (PLAN L713-719):** set `restartNext = fullAnswer !== '';`. Nothing visible means the next token is an ordinary first token. Keep the log line.
- **Arbiter `sendPipeline` (after routerArbiter.ts:368):**
  `if (!t.visible && o.ch === 'token' && o.p.restart) { const { restart: _r, ...p } = o.p; o = { ch: 'token', p }; }`
  with the comment "fix-1119 A: as fix4 for replace: a restart rewrites the bubble, so only a turn that has shown text keeps it".
- **Task 6, test 2 (pending):** add `expect((h.sent[1] as any).p.restart).toBeUndefined();`. That is red until the strip above lands.
- **Task 6, test 1:** replace it with a Live-shown turn, set up like the existing shadow-capture tests in `routerArbiter.test.ts`:
  - router up, a Live turn decided `live`;
  - pipeline `src`, `tok('Half ')`, `tok('Whole.', { restart: true })`, `fin('Whole.')`, `end`, with no `hist`;
  - assert the `[RouterAnswer]` shadow capture's `text === 'Whole.'`. On 063c7712 it reads `'Half Whole.'`.
  - Keep the pipeline-mode case only as a pin, and say so in Step 2.

---

## Minor

- **M1. PLAN L919-923, L946.** The F control ("two real answers to the one-word item are still a double") does NOT pass before the fix: the old rule gives RH02 3 dispatches (I ran it). Change Step 2 to "the synthetic main case, its control and the 11-17 case FAIL; the real-ones calibration PASSES". It is green after the fix (2 dispatches, `surfacedMulti` 1).
- **M2. PLAN L438-444.** The streamTaps test is red before the fix only through `heads`. `firsts` has length 1 either way, because the sentinel itself is counted as the first token. Optional fix: feed `[ANSWER_RESTART, '', 'Hi']` and assert `heads` only, or drop the `firsts` line.
- **M3. PLAN L1001.** "`npx tsc --noEmit` → 0 errors" should read "the same as Task 0's baseline". Task 0 records the baseline but never asserts it is zero.
- **M4. Engine event path, for the implementer.** `IntelligenceManager.forwardEngineEvents` (IntelligenceManager.ts:223-239) re-emits with `...args`, so the 7th argument survives with no edit there. Say so in Task 5 so nobody "fixes" it.
- **M5. PLAN L175-179.** "Copy them verbatim" must include the describe-scope `savedHedge`/`savedTrigger`/`savedLevel` consts (verbalHedge.test.ts:111-113), or the copied `afterEach` does not compile.
- **M6. PLAN L426-427.** The A3 calibration (`deadlineMs + 1`) fails by vitest's 5 s test timeout, not by an assertion: slow but valid. Say so. After I2, calibrate with `- 2_000` changed to `- 1_999` instead; that fails at the `7999` step.
- **M7. B scope note (SPEC B).** The both-legs-failed branch (LLMHelper.ts:3700-3705) still logs only `front error, back error`. The back's message is lost there, while the front's reaches the redirect warn. 0 such lines on 11-17, so it is out of this scope; list it under "not shown".

---

## Answers to the brief's questions

**(1) One complete answer everywhere.**

Traced and correct for the engine-driven path once C1, I2 and I3 are in:

- `restartable` abandons the old chain by a throw. None of the stages has a `catch`: verbalStreamFilter.ts has one, around a log write only; unknownMarkerFilter.ts, stripModelSentinel and nameStallSwitch have none. So no flush or callback runs.
- `withVerbalFallback` passes the sentinel (`started` is already true).
- `cutAtWordBudget` restarts, giving one budget line. `tapFirstToken` skips the sentinel.
- The engine clears `fullAnswer`, so the history sink and `[Answer] full:` hold the re-ask only. `endKind` is unchanged.
- The arbiter (`onRestart`, `staleEnds` untouched) and the renderer get one bubble.
- The cue row stays arithmetically consistent: n+1 and present+1 per recovery.
- Abort or supersede during the re-ask, re-ask error, stall, empty, death after the re-ask's own first token, the cap (`throwIfTimeout`), and hedge off are all handled as SPEC A.8 says.

Exceptions:

- the typed path (C1);
- the QB1 release (I2);
- the nothing-visible restart (I3).

**(2) The 8000 ms deadline.**

8000 is the right ceiling, but the "2 s spent" is assumed, and the queue clock is visible-token based. See I2.

**(3) Tests red on 063c7712.**

- Red: B1, B2, A1, A1b, A2, A3, A4, A6, A7, W1, E1, wiring, arbiter test 2, M1/M2 renderer, F synthetic, F 11-17, G1.
- Pins that pass before the fix: A5, A8, B3, F real-ones, arbiter test 1 (wrongly claimed red, see I3).
- Wrong: the cutAtWordBudget test, never green (I1).

**(4) F root cause.**

Confirmed on the log and by the full sweep (above). Real doubles and races are kept.

**(5) G1.**

Correct.

- `REPLAY_BEFORE = '2026-11-12'` keeps exactly the runs through `2026-11-11T10-01-46-b1-smoke`, the only 11-11 run after the 00:07 one.
- Non-date entries that sort after it (`latency-probe`, `*.log` files) have no `natively_debug.log`, so skipping them changes nothing.
- The 657 calibration at `'2026-11-16'` (615 + 42 from 11-15) is consistent with SPEC G1.

**(6) B line.**

Correct for every loser state:

- error after the trigger, either direction: named once;
- `front-error`: named once at 3686, not twice;
- empty or aborted: nothing to name.

Gap noted in M7.

**(7) Executability and gates.**

The files, lines and code match 063c7712 and compile by inspection (TS flow on `first` mirrors `frontFirst`; `turnFeed` has type-only imports). The gate list matches the project:

- root tsc for `src/`;
- electron tsc with the 6 pre-existing errors (tests are inside `electron/tsconfig.json`'s include, so the test code is type-checked too);
- vitest;
- `npm run build:electron` with dist markers and mtimes (`bundle:false`, no minify, so the marker strings and `onRestart` survive).

Add `electron/ipcHandlers.typedPrompt.test.ts` (C1). The renderer has no build marker (Vite serves `src/`), as the plan says.

## Not shown by this review

- I did not run vitest or tsc in a worktree (read-only brief). The A, W, E, arbiter and renderer outcomes above are traced by hand against 063c7712, not executed.
- The F results were executed (scratch copies only).
- I did not check whether any other hidden consumer of `streamChat` passes a prompt containing SPOKEN_LENGTH_AND_DEPTH. The grep found only WhatToAnswerLLM and the typed IPC path (C1). With C1's signal gate, any such consumer stays on today's behaviour anyway.
