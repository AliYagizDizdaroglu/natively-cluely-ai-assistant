# RECHECK: er-1205 SPEC r2 + PLAN r2 (scoped re-check before implementation)

Reviewer: Opus, 2026-12-05. Read: REVIEW.md, SPEC.md, PLAN.md. Code read-only in MAIN: LLMHelper.ts 3614-3890, qwenFallback.ts
(189-273), qwenLocal.ts, qwenShadow.ts OPTIONS, hedgeTestKit.ts, qwenFallback.hedge.test.ts head, hedgeBaseline.test.ts:95,
LLMHelper.knowledgeBudget.test.ts, WhatToAnswerLLM.ts 375-511, services/faultDrill.ts, vitest.setup.ts. No code run.

## Verdict: FIX FIRST (text-only fixes; no design change except the controller call in item 6)

## What holds
- **F1-F11 are fixed in the body text, not only the tables:** F1 is in 2.1, edge 1, test 11 and plan 4(k). F2 is in 2.5 and B2. F3 is in 2.1, 2.3, 2.7, edge 7 and P3.
  F4 is in 2.1, edge 4, V2 and section 8. F5 is in test 8 / 4(h). F6 is in section 5 and the plan harness. F7 is in test 5 / 4(e). F8 is in 2.3 and 3(c).
  F9 is in section 4 and Task 5. F10 is in 2.1 step 2 and Task 4. F11 is in section 7. Exceptions: item 1 (the F1(c) rows do not measure what the text claims)
  and item 5 (the bar's mechanics).
- **The TDZ claim is true.** The timer is armed after the shadow blocks (~3666). The generator is then parked at `await Promise.race` (3784)
  until the 2.5 s trigger. `const back` (3799) is uninitialised at 1 s, so reading it throws "Cannot access 'back' before initialization".
  (`front`, 3779, is assigned synchronously before that await. Reading it would actually be safe. The ban is conservative and correct.)
- **`roundOutcome` covers every exit:**
  - The wins are 3791 (front first token) and 3886 (race winner).
  - Every failure passes through `if (!winner)` (3860): `throw f.err`, the breaker-back throw, `throw b.err`, and the both-empty `return`.
  - The aborts (3788, 3858) only come from `answerSignal`, which `fire` checks first (`superseded`, which covers the cap too).
  - No other exit exists. `leg.first` catches the leg rejections, and nothing after a win can reopen the round.
- **The `won` skip reason is correct.** After either win point, `startTimer` is cleared in the finally, so no Qwen leg can start.
- **Code facts the plan relies on:**
  - `globalFetch` looks up the global at call time (qwenFallback.ts:189), so the beforeEach warm-up hits the kit stub.
  - Quit goes through `qwenMeetingEnd` (265).
  - `warmCtl` is nulled in `finally` (225).
  - `OPTIONS.num_predict` = 1024 occurs once.
  - The hedgeBaseline regex is at line 95.
  - The import graph is acyclic.
- **The gates are complete:** root tsc, electron tsc with the 6 pre-existing errors, vitest from a temp cwd with `--root W`, the build with cwd = W
  plus the marker, and the Opus review.

## Fix first
1. **The `both@` rows cannot measure the edge-1 residual.**
   - Why: `both@n` rejects every Gemini leg AT ONCE in both rounds (faultDrill.ts:42, 118). So round 1 always logs `round-failed` and
     the redirect logs `tried` (its leg starts at ~0 ms). The ON arm never sends a read on those answers, so ON = OFF by construction.
   - Where it is wrong: SPEC 3.1 ("measured descriptively by the V1 `both@` rows"), section 7 ("edge 1 residual") and section 8 ("Descriptive in V1 only").
   - Fix: re-label the rows as a no-regression check. Expect `round-failed` + `tried` and leg first token ON ~ OFF. Move the residual to
     NOT covered as UNMEASURED. A delayed-fail drill kind would measure it, but it is a scope change (controller call).
2. **The TDZ mutation names the wrong failure.** `fire` is wrapped in a try that warns. So "read `back.settled` in fire" does not make the
   stall test throw at 1000: the ReferenceError is caught, and the read is simply not sent. Name the red test: 4(b), which has no chat call
   at 1000 and an extra `qwen early-read:` warn line.
3. **The kit cannot express three planned tests.** hedgeTestKit.ts is listed only for `OllamaCall.raw`.
   - (a) SDK calls carry no timestamp (22-47), so "SDK call 0 issued at fake time 0" (test 8 / 4(h)) needs an `at` recorded per SDK call.
   - (b) The Ollama stub closes right after an error line (97), and it JSON-encodes every piece. So 3(c)'s "error line followed by the
     done line" and "malformed line followed by more lines" cannot be planned.
   - Fix: name the mechanism, either a kit step `rawLines?: string[]` or a custom `fetchImpl`. With a custom fetch,
     `chatCalls()[0].signal` does not apply, so say where the signal is read. Add the kit edits to the Files table.
4. **Wrong absolute times in k2 / 11(b) and 4(g).** Kit delays count from each leg's own start. A front error before the trigger starts
   the back at that moment (3796-3799).
   - k2: legs `{delay:1500, failWith}` end round 1 at **3000**, not 1500. The redirect t0 is 3000, its read goes out at 4000, its back
     fails at 6000, and its leg starts at 6000.
   - 4(g) `round-failed`: the round ends at ~600, not ~300.
   - The call order and every assertion still hold. Correct the times so that an implementer does not "fix" the test or the code to
     match the text.
5. **The V1 bar is not yet mechanical.** Pin these four things:
   - (a) The p90 method: nearest-rank, the sorted Y at rank ceil(0.9 n), so n = 15 gives the 14th.
   - (b) The B1 join: a `[Drill] gemini-fail answer=n kind=stall round=first` line, then that answer's `qwen leg: start reason=stall`,
     then its `first token ... (leg Y ms)`. Non-drilled live stalls are excluded.
   - (c) The B2 population: legs with a `qwen leg: done ... promptMs=` line. Aborted legs have none.
   - (d) The outcomes left undefined: a second VOID after the one re-run, and B2 FAIL. Proposed: stop, report "premise false / OFF already
     reuses the prefix", no flip, no re-run. The OFF-arm sanity condition itself (B2: `promptMs` p50 > 600) is defined and correct.
6. **An F3-adjacent path is uncovered (controller call).**
   - `warming` covers only a warm-up IN FLIGHT. Two cases slip through:
     - the warm-up failed (its 240 s timeout, qwenFallback.ts:35, or a refusal);
     - the model was evicted mid-meeting (VRAM pressure, an Ollama restart).
   - In either case each read sends `keep_alive:-1` onto a cold load and holds it up to 60 s. Today's leg is cut at 8.3 s.
   - A meeting end during such a read reproduces F3's held-model risk, because the release gives up at 30 s.
   - Fix, pick one:
     - gate on the last warm-up's success (e.g. `skipped reason=not-warm`);
     - list it under NOT covered and add a P3 variant: a read on an UNLOADED model, with the release at +0.5 s.
7. **Minor.**
   - (a) The "Qwen win" case in test 6 / 4(c) has no scenario. A Qwen win before the read ends at 4000 is possible only as breaker-back
     at 2500. Say so, and name how the breaker is forced OPEN (the qwenBreaker.test.ts pattern), or drop the case.
   - (b) Edge 10 says "every existing file unchanged". With the fallback on and the flag off, existing hedge tests now also log
     `skipped reason=off`. Their assertions use `has()` and narrow filters (checked), so they stay green. Reword to "assertions unchanged".

## Not shown
- No test or build was run. The k1 route (knowledge mode reaching the hedge via `streamChat` with an `answerSignal`) was read from code, not
  executed. k1 itself will prove or refute it.
- B2 may well FAIL. With Context ON, consecutive OFF-arm legs share the system prompt and likely the context prefix, so Ollama may
  already reuse most of the prompt. That would void V1 by design (item 5d decides what follows).
