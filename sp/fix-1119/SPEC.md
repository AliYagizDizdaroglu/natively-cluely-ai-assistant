> AMENDED 2026-11-19 12:5x: every finding of SPEC-PLAN-REVIEW.md (C1 typed chat excluded: re-ask only with an answerSignal; I1; I2 re-ask budget from the dead stream's last chunk; I3 restart flag only with text on screen; M1-M7) is binding over this text. Rulings: RULINGS.md.

# Fix day 2026-11-19 — SPEC (fixes A, B, F, G1)

Author: Opus spec author, 2026-11-19. Base: MAIN `fix/coding-style-suffix-all-gemini` @ 063c7712; work branch `fix/b1-1119`.
Evidence run: `MAIN\electron\test\golden\interview60.runs\2026-11-17T05-22-59-b1-final\` ("11-17"). Line numbers below are MAIN's
working tree as read on 2026-11-19; match by content when they drift. No answer text or captured prompt is quoted here.

Scope is the four fixes the user agreed. Nothing else changes: no prompt, no model, no hedge trigger, no stall-race behaviour.

---

## A. A winner that dies mid-answer is re-asked once; the reader ends with one complete answer

### A.1 Symptom and evidence (11-17, EF01, turn 6)

- `natively_debug.log` L746 hedge start; L755 front 3.5-lite won at 2378 ms (`other=not-started`); L757 cue line; L758 source
  `(hedge)` announced; L759 `[WhatToAnswerLLM] Stream failed: Error: Incomplete JSON segment at the end` (thrown by
  `@google/genai` `processStreamResponse_1`), 14 ms after the source line. L766 `[Answer] full:` = a 4-word fragment followed by
  `[No answer — the answer model failed: Incomplete JSON segment at the end]`. L768 turn ended `kind=completed`.
- The only `wrong` grade of the flight. Report: "hard failures: 1".

### A.2 Root cause

`streamGeminiWithHedge.deliver()` (LLMHelper.ts 3637-3650) ends in `yield* leg.gen`. An SDK error after the first token
propagates unchanged: no hedge code catches it, and `WhatToAnswerLLM.withVerbalFallback` (69-95) deliberately rethrows a failure
once `started` (its comment: "Once a token has reached the bubble we cannot restart"). So a mid-answer death always ends as the
partial plus the failure text. The design lacked a way to *restart* what the reader sees; that is the missing piece, not the re-ask.

### A.3 How the stream is consumed (traced)

`LLMHelper.streamGeminiWithHedge` → `streamGeminiWithStallFallback` → (technical: `streamChat` L2749 / behavioral:
`streamVerbalWithGeminiFlash`) → WhatToAnswerLLM `generateStream`:
`tapFirstToken( cutAtWordBudget( withVerbalFallback( nameStallSwitch( raw, stripUnknownMarkers∘stripSpokenNotation∘stripSuggestionBlock∘filterVerbalLines∘filterCodeFences∘stripCueBlock∘stripModelSentinel ))))`
→ IntelligenceEngine `runWhatShouldISay` loop (505-545: `__model_source` interception, cues ride the first visible token,
`disarmCap()`, `suggested_answer_token`, `fullAnswer +=`) → `suggested_answer` + `SessionTracker.addAssistantMessage` (the
`[Answer] full:` line the judge reads) → main.ts 2772 → `routerWiring.onToken` → `RouterArbiter.forward` (holds/sends/appends;
shadow capture from `pipeText`) → `intelligence-suggested-answer-token` → NativelyInterface 927 → `answerMessages.applyAnswerToken`.

Every filter in the chain keeps state (cue block decided once, line-prefix buffers, the offers block, `cutAtWordBudget`'s word count
and held tail). The answer queue (QB1) releases the next queued turn 10 s after the last token, and that next start aborts this one.

### A.4 Mechanism chosen: re-ask inside LLMHelper + an in-band restart sentinel the consumers honour

1. **LLMHelper (where the exact two strings live).** Both hedge winner call sites (3682, 3715) go through a new
   `deliverWithMidAnswerReask(delivered, model, userMessage, imagePaths, systemInstruction, answerSignal)`. If the delivered stream
   throws (it can only throw after its first token: `deliver` holds the first token already) **and `answerSignal` is not aborted**,
   it calls `reaskAfterMidAnswerFailure`: ONE plain request to the other Flash Lite (3.5-lite HIGH / 3.1-lite LOW, keyed on the
   model as the hedge does) with the same `userMessage` and `systemInstruction`, its own stop controller, raced against
   (a) its own first-token deadline, (b) the generation signal (`abortRace`, listener forwarding — never `AbortSignal.any`).
   - First token: log one line
     `[LLMHelper] verbal re-ask: <dead> died mid-answer (<msg>); <other> restarted the answer, first token at <n>ms`, then yield
     `ANSWER_RESTART` (`'__answer_restart__'`, exported from `electron/llm/streamTaps.ts`), then
     `__model_source:<other> (fallback)__`, then the token, then the rest (`yield*`), closing the request if the consumer stops on a
     hand-yielded chunk (the existing `deliver` pattern) and stopping it on a later `answerSignal` abort (the existing
     `deliverUntilAbort` pattern).
   - Deadline, pre-token error or empty: abort the re-ask, log one warn line
     `[LLMHelper] verbal re-ask: <other> <no first token in Nms|failed: msg|ended empty> after <dead> died mid-answer (<msg>); ending the answer as before`,
     and **throw the original error** — byte-identical downstream to today (`Stream failed`, partial + `[No answer — …]`).
   - Generation signal fires during the wait: abort the re-ask; `throwIfTimeout(answerSignal)`; else return quietly (superseded).
   - A failure of the re-ask after ITS first token propagates (no second re-ask): today's handling.
   - Deadline = `max(1000, (answerStallMs() || DEFAULT_ANSWER_STALL_MS) − 2000)` = **8000 ms** by default: below the queue's 10 s
     QB1 stall bound (which would start the next queued answer and abort this one), with 2 s for time already spent since the dead
     stream's last token. Provenance in a code comment.
2. **WhatToAnswerLLM: a fresh filter chain after the sentinel.** New private `restartable(raw, chain, onRestart)` wraps the existing
   `filteredAndNamed`. It feeds `chain` a segment of `raw`; when `raw` yields `ANSWER_RESTART` the segment throws a private symbol
   through the old chain (so none of its end-of-stream flushes or callbacks run — no filter catches), `restartable` catches only that
   symbol, calls `onRestart()` (resets the cue once-guard so the re-ask's own cue block is reported), yields `ANSWER_RESTART`
   outside the chain, and runs a NEW chain over the rest of `raw`. A consumer that stops early still closes `raw` (segment
   `finally`), as today. Filters themselves are untouched.
3. **Outside the chain:** `cutAtWordBudget` passes the sentinel through and restarts its count (drops the dead stream's held tail),
   so the one `[Answer] budget:` line measures the delivered answer; `tapFirstToken` does not count it as a token.
4. **IntelligenceEngine:** on `ANSWER_RESTART`: log `[IntelligenceEngine] answer restarted turn=<id>: <n> chars of the dead stream
   dropped`, `fullAnswer = ''`, `pendingCues = null`, and mark the next visible token as a restart: it is emitted with a 7th
   argument `true` (`suggested_answer_token(token, q, conf, replace, cues, turnId, restart)`); every other token keeps today's
   6 arguments. History, `suggested_answer` and `[Answer] full:` hold the re-ask's answer only. The cap is already disarmed by
   the first visible token; `endKind` rules unchanged.
5. **main.ts → routerWiring → RouterArbiter:** `restart` rides the token payload (`restart: true`, absent otherwise). The arbiter
   handles it with a new `onRestart(t)` — NOT `onSupersede`: same generation, so no stale end is expected (`staleEnds` untouched)
   and the Live display is not stopped; `pipeText`/`finalText` cleared and held pipeline tokens/final dropped (sources kept), so a
   held or shadow-captured answer is the re-ask only.
6. **Renderer:** `applyAnswerToken(..., meta, restart = false)`: a restart token REPLACES the text of the bubble a plain token would
   append to (keyed: `lastStreamingMatch`; unkeyed: `unkeyedStreamingTarget`), taking the new cues or none. It never touches another
   bubble (a Live bubble beside a "(full answer)" append stays). preload + `electron.d.ts` get `restart?: boolean`;
   NativelyInterface passes `data.restart === true`.

### A.5 Why this mechanism (alternatives rejected)

- **Re-ask in WhatToAnswerLLM** (`withVerbalFallback`'s `started` branch, reusing the pre-token redirect's `makeFallback`): fewer
  moving parts, but it re-asks through `streamVerbalWithGeminiFlash`, whose system prompt is NOT the technical route's
  (`streamChat` builds `finalSystemPrompt` with the knowledge/profile context; 43 of 47 answers on 11-17 were VERBAL-TECHNICAL).
  The brief requires the same prompt. Rejected.
- **Reset-aware filters** (teach 7 stateful stages to reset on a sentinel): larger diff in the most-tested code. Rejected for the
  fresh-chain wrapper.
- **`replace: true` as the restart signal:** the arbiter treats it as a supersede (increments `staleEnds`, expects a second end that
  never comes, drops the turn's real end; stops a Live display), and the keyed renderer path would rewrite the turn's FIRST bubble
  (the Live one). Rejected for a separate `restart` flag.
- **A hedged re-ask** (front other / back the model that just died): the back would be the model that failed seconds ago, and the
  re-ask needs one tight deadline. A single request is minimal.

### A.6 Cue block

The re-ask writes its own cue block (same prompt). The fresh chain's `stripCueBlock` reports it once (`onRestart` resets
`cuesSent`), the engine logs a second `[Answer] cues:` line for that turn and sends the new cues with the restart token; the
renderer replaces the old cues (or clears them if none). Consequence: the flight's cue row counts one extra cue line per recovery.

### A.7 Non-hedge stall race (`NATIVELY_VERBAL_HEDGE=0`): unchanged

The hedge has been the default since h40c (2026-09-29) and every flight since flew it; `=0` is an opt-out nobody flies. Keeping the
stall race byte-identical keeps the diff to the path that failed. A unit test pins that a mid-answer failure there still propagates
with one call. `deliverWithMidAnswerReask` can be applied to the stall race's `yield* primaryStream` later with the same tests.

### A.8 States and how each is exercised

| State | Unit test | Live probe |
|---|---|---|
| Winner dies after first token, re-ask answers | LLMHelper A1, A1b (trigger-path winner 3.1 → re-ask 3.5 HIGH); WhatToAnswerLLM W1; engine E1; arbiter R1/R2; renderer M1/M2 | P-behavioral, P-technical |
| Re-ask fails before its first token | A2; W2 (today's `Stream failed` + `[No answer …]`) | — |
| Re-ask stalls past 8000 ms | A3 (request aborted) | — |
| Supersede during the re-ask wait | A4 (quiet end, request aborted, no sentinel) | — |
| Winner's error after the generation was stopped | A5 (no re-ask) | — |
| Re-ask dies after its own first token | A6 (propagates, 2 calls only) | — |
| Consumer stops on the restart's hand-yielded chunks | A7 (re-ask request aborted) | — |
| Hedge off | A8 (unchanged) | — |
| Cap fires during the re-ask (only possible if nothing visible yet, e.g. died inside the cue block) | not unit-tested; code path = `throwIfTimeout` (existing helper) | — |

### A.9 Residual risks (not covered)

- The renderer/arbiter half is proven by unit tests only; the smoke and flight will almost certainly not trigger it (1 in 47).
  The live probe crosses the built LLMHelper + WhatToAnswerLLM + real SDK, not IPC/renderer.
- A re-ask whose output the fresh chain filters to nothing (only a cue block, then death) leaves the old partial on screen and the
  engine's placeholder failure text as the final — same class as today's empty answer.
- `[RouterAnswer]` capture `firstMs` stays the dead stream's first token.
- Pre-existing, out of scope: the pre-token redirect on the technical route re-asks with the behavioral route's system prompt.

---

## B. The hedge loser's error is logged when the back wins after the trigger

- Evidence: 11-17 has 10 `other=failed` lines and 2 `failed before its first token` lines; 42 of 44 back starts were
  `reason=trigger`. The 2 logged ones are the `reason=front-error` path (L3686 logs before the back starts); the 8 others failed after
  the trigger and line 3712 records only `other=failed`.
- Fix (LLMHelper ~3713): when `reason === 'trigger'` and `loser.settled?.kind === 'error'`, log
  `[LLMHelper] verbal hedge: <loser.model> failed before its first token: <message>` (same text as 3686) before the `won by` line.
  Covers both directions (front failed and back won; back failed and front won). The `front-error` path is not logged twice.
- Tests: B1 front fails after the trigger, back wins (warn names 3.5-lite and its message); B2 back fails, front wins (names 3.1-lite);
  B3 control: a pre-trigger front error yields exactly one such line.

---

## F. Scorer artifacts in `interview60.metrics.mjs`

### F.1 What actually misfires (the brief's two hypotheses are not it)

Both artifacts are ONE misattribution in claim-once (metrics.mjs 237-240), not a timing rule:

- Candidate score = `max(overlap(anchor, item.q), overlap(item.q, anchor), …)`. `overlap(a, b)` = share of a's content words
  (length > 3) found in b. RH02 "Why that one?" has ONE content word, `that`; RH15's anchor contains "shipped that hurt", so
  `overlap(RH02.q, anchor) = 1/1 = 1.00`, beating RH15's own 0.90 (not every scripted word is in the heard anchor). RH02 (played
  45 s earlier, window +60 s) therefore claims RH15's answer dispatch at 05:18:43.105.
- Result: RH02 = 2 surfaced answers (a false "double": its own at 05:17:55.925 + RH15's), RH15 = 0 answers + a `drop` → a false
  race loss. The "mark 72 ms before spokeEnd" is just RH15's `detectMs = -72` (kept by the `> -5000` filter, harmless); the
  "mark plus gated answer" for RH02 is not counted (marks are never surfaces).
- The same theft is in every run since the router smoke of 2026-10-06 (RH02 and RH15 are adjacent in that roster).

### F.2 Fix

Add to `interview60.lib.mjs`: `export const contentWordCount = (s) => norm(s).size;`. In metrics.mjs, the two item→text
directions (`overlap(it.q, d.anchor)` and the paraphrase `overlap(it.q, d.question)`) count only when the played item has at least
`MIN_REVERSE_WORDS = 2` content words. The text→item direction is unchanged, so a short item still claims its own answer (RH02's
own answer anchors on "Why that one?", whose single word is in RH02).

**Tolerance and why 2.** No time tolerance is involved (timing was not the cause). With one content word the reverse overlap is a
yes/no on a single, often generic word; at 2 a full reverse match needs two shared words. Across all 61 run folders only RH02
(`that`), EF07 (`which`), SF01 (none), SF02 (`that`) and ST09 (`interesting`) are under 2.

### F.3 Calibration (old rule → new rule, every run folder; script in the plan)

- 11-17: doubles 1→0, race losses 1→0, answered 46→47 (RH02 2→1 surfaced, RH15 answered). Both artifacts gone.
- Same RH02/RH15 correction in 21 runs from 2026-10-06 to 11-17 (doubles 65→46, race losses 45→30 in total).
- Real ones still counted: 2026-09-02 baseline 12 doubles / 22 race losses; after/after2/after5/after7/after8 (H02)/after9/s50a
  doubles; h40c R18 double; st25 smokes race losses (ST02-ST04; ST02, ST03) and SQ01 double; **EF06 real double in
  2026-11-11T10-01-46-b1-smoke still counted** (doubles 2→1, only RH02's removed). answersToNobody unchanged (11 in total).
- Two merged dispatches change owner (truthfully): 2026-10-11 b1-final, the merged "Why that one? What is the difference…" answer
  goes to RE15 (RH02 was never answered alone there; old rule gave RH02 RH15's answer); 2026-11-11T00-07 smoke, the merged
  "Parquet or CSV… Why that one?" answer goes to RE14 instead of RH02. Counts unchanged in both.
- **r6 correction:** the brief's "r6's RH02 never dispatched" is the same artifact misread. 2026-11-04T12-59-46-b1-final L4019:
  RH02 dispatched at 12:54:42.785 (`question="Why that one?"`), turn 37 ended `completed`; the unanswered item was RH15. New rule:
  r6 answered 47/47. Pass records are not rewritten by this fix (controller's call, below).

---

## G1. Stale count pin in `ChipDeduper.paraphraseReplay.test.ts`

- The pin (`since === 615`, `agree >= 611`, `onlyOn == 2 pinned`) was calibrated on the runs through
  `2026-11-11T10-01-46-b1-smoke` (cumulative Live claims from 10-13: 569 before it, 615 with it). 11-15 (+42) and 11-17 (+47) make
  it 704 today, so the test fails on data growth alone.
- Fix: replay only runs named before `2026-11-12` (`REPLAY_BEFORE`), skipping later runs entirely (counts AND the only-with-flag
  list). The proof is unchanged: the same 615 claims, the same agreement bar, the same two pinned echoes. Re-pinning on newer runs is
  a separate, deliberate step. Calibration: with `REPLAY_BEFORE = '2026-11-16'` the count is 657 and the test fails.

---

## Gates (all on fix/b1-1119)

`npx tsc --noEmit` (root, covers `src/`); `npx tsc -p electron/tsconfig.json --noEmit` (the 6 pre-existing errors only); vitest on
the touched files plus `electron/services` and `electron/llm`; `npm run build:electron`, then a marker per fix in `dist-electron`;
the A live probe on the built module, calibrated first on a pre-fix build.

## Not shown

- The renderer restart is not exercised live (unit tests only); the smoke/flight will very likely not hit A at all.
- Live-mode turns (19 of 51 on 11-17 showed Live) during a restart: arbiter behaviour unit-tested for pending and pipeline modes;
  the appended mode relies on the renderer's keyed path test.
- F changes historical numbers when old runs are re-gated; published pass records keep their old numbers.
