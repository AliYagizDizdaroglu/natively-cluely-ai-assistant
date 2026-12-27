# S2 — a re-ask after a FAILED answer is dropped as already answered

2026-10-20 · systematic debugging phases 1–3 only · code read in MAIN (read-only) · no model/API calls, no .env.

**Verdict: REAL by code reading.** The answer is marked done when it is dispatched, before any token exists. Nothing un-marks it on failure. Placeholder failures even end as `completed`. Log evidence covers the mechanism (32 same-utterance drops while the answer was failing). It does NOT cover a true re-ask: 0 found, because the flight rosters never repeat a question.

## 1. Symptom

The answer fails: error, empty, aborted, or every hedge leg fails. The interviewer repeats the question within 60 s. The app drops the repeat as already answered, and the candidate gets nothing.

## 2. Code path (file:line, MAIN)

| Step | Where | What |
|---|---|---|
| Mark at dispatch | `electron/main.ts:2242-2244` | `// answer — mark first so a duplicate arriving during generation is dropped` → `this.chipDeduper.markAnswered(verdict.id)`, then `turn.answered` (2246), `liveRouter.noteAnswered` (2247), `routerWiring.answered` (2248), then `void this.answerDetection(d)` (2249). |
| Failure is invisible | `main.ts:2250` | `.catch` only logs. `runWhatShouldISay` never throws for these cases (see next rows). |
| Empty answer | `electron/IntelligenceEngine.ts:524-525, 544` | An answer under 5 chars becomes the "Could you repeat that?" placeholder with `endKind = 'completed'`. |
| All legs fail | `electron/llm/WhatToAnswerLLM.ts:466-476` | The catch yields a `[No answer — …]` sentinel as ordinary tokens, and the engine ends `completed`. |
| Thrown error | `IntelligenceEngine.ts:548-551` | Default `endKind='failed'` (280); `suggested_answer_end` is emitted (556). |
| Abort | `IntelligenceEngine.ts:517-521` | `endKind='aborted'`. |
| End event consumer | `main.ts:2669-2671` | Goes only to `routerWiring.onEnd`. The deduper is never told. |
| `markAnswered` / no un-mark | `electron/services/ChipDeduper.ts:210-214` | Sets `answered=true` and `answeredSeq`. There is no inverse. |
| Answered entries outlive the base window | `ChipDeduper.ts:144-145, 162` | `windowMs` 20 s, `answeredWindowMs` 60 s. |
| **Drop point A (auto, mark stage)** | `main.ts:2176-2179` | `isAnsweredDuplicate` (`ChipDeduper.ts:192-203`, the F3 stale-mark guard) matches the latest answered entry within 60 s (similarity, or identical text). The repeat is logged `reason=stale-mark`, so the turn is never marked and never dispatches. |
| **Drop point B (dispatch tail)** | `main.ts:2219-2224` + `electron/services/detectionDispatch.ts:16` | `admit` → `findSimilar` (`ChipDeduper.ts:227-279`) returns the answered entry, and `alreadyAnswered ? 'drop'` applies. Logged `answered=true`. Past 20 s, a short text (< `TAIL_MIN_CONTENT_WORDS`) is skipped (253). Containment or Jaccard ≥ 0.7 still matches up to 60 s. The sameAnchor / CROSS_DETECTOR_MS 5 s rules (237-269) apply only inside 20 s. |
| `entry.at` is the ADMIT time | `ChipDeduper.ts:176` | The 60 s window counts from the first question, not from the failure. |

Typed answers never call `markAnswered`, so the only call site is `main.ts:2244` and typed answers are unaffected.

## 3. Reproduction path (unit level, no model)

1. Use `ChipDeduper` with an injected `now`. Call `admit(Q)` at t=0 and `markAnswered(id)`, as dispatch does.
2. Answer fails. Today nothing happens to the entry.
3. At t=25 s, call `isAnsweredDuplicate(Q)` → `true`: drop A. Call `admit(Q)` → `admitted:false, alreadyAnswered:true`, and `decideDispatch('auto', v)` → `'drop'`: drop B.
4. Live reproduction needs a forced failure, e.g. an invalid key in a shadow env or a fake engine, plus audio that asks the same question twice about 20–40 s apart. No current roster contains that.

## 4. Evidence from logs

The probe is `reask.mjs` (scratchpad, throwaway). It scanned 153 unique `natively_debug.log*` files under `natively-lab\sp` and MAIN `electron\test\golden` (deduped by sha1).

- Answer dispatches: 2685. Answers followed by a failure marker before the next dispatch: 88. 59 of those 88 are in one run, `interview60.runs\2026-09-03T05-10-58-after` (118 `Stream failed`-class lines, 2 per answer).
- Drops (`answered=true` or `stale-mark`) of the same question after a failed answer: **32, all in that run, gaps 0.06–4.49 s** (max 4.49).
  - These are the other ear's detection of the same utterance, dropped as answered=true. In several cases the failure lines come AFTER the drop line, e.g. answer L204, drop L212, fail L215/L226; answer L690, drop L696, fail L699. So the question was already "answered" while its only answer was still failing.
  - This proves mark-at-dispatch plus no un-mark in a real run. Without the mark, a second ear arriving after the failure would have been a free retry.
- True re-asks (gap ≥ 8 s) after a failed answer: **0**. The rosters never repeat a question, so the flights cannot show this symptom. Absence here is not evidence that it does not happen.
- Calibration: the probe found the known echo shape (32), and the only difference for the re-ask class is the gap filter. No known late positive exists to calibrate against.

Line ids from that run, all `answered=true`, anchors hashed:

- answer L204 → drop L212
- answer L307 → drop L328
- answer L474 → drop L506
- answer L604 → drop L626
- answer L690 → drop L696
- answer L761 → drop L767
- answer L911 → drop L936
- answer L1103 → drop L1145

## 5. Possible causes

1. **Mark at dispatch with no inverse** (`main.ts:2244`, `ChipDeduper.ts:210`). The deduper records intent to answer, not delivery. *Confirmed by code.*
2. **Failure is classified as success.** The empty placeholder (`IntelligenceEngine.ts:524-525`) and the all-legs-fail sentinel (`WhatToAnswerLLM.ts:474-476`) both end `completed`. So even an un-mark hook on `suggested_answer_end` would miss the two most common failure shapes. *Confirmed by code.*
3. **Window anchored at admit time** (`ChipDeduper.ts:176`), not at the answer outcome. This changes how long the trap lasts, not whether it exists. *Contributing.*
4. *(Ruled out)* The turn machine refusing a new turn: a re-ask is new speech, so it opens a new turn. The drop happens in the deduper (A/B above), not in `turn.answered`.

**Root cause: (1) + (2).** The "answered" state is set optimistically and never reconciled with the outcome, and the outcome signal itself reports two kinds of failure as `completed`.

## 6. Minimal fix design (not implemented)

- **Keep the mark at dispatch.** It is what drops the second ear during generation (the comment at 2242, and the 32 echoes above). Add the inverse: `ChipDeduper.unmarkAnswered(id)` sets `answered=false` and `answeredSeq=0`. The entry then ages out at `windowMs` 20 s like any unanswered entry.
  - Within 20 s, a repeat matches the unanswered entry: `alreadyAnswered:false`, and `decideDispatch` answers (detectionDispatch.ts:16).
  - Past 20 s the entry is gone and the repeat is admitted fresh.
  - Either way the re-ask is answered.
- **Classify failure honestly.** In `IntelligenceEngine` set `endKind='failed'` when the answer was empty or replaced by the placeholder, or when the stream produced only the `[No answer —` sentinel. A typed flag from WhatToAnswerLLM is preferable to string matching. The text shown to the user stays the same.
- **Wire it.** In the `suggested_answer_end` handler (`main.ts:2669`), map turnId → dedup id. `turnDedupId` is set at 2243; it needs a per-turn map, because a later turn overwrites it before a slow failure ends. Un-mark only when **all** of these hold:
  - kind ∈ {failed, aborted-not-by-supersede};
  - the turn's latest generation is the one that ended (`endGeneration`), so a superseded answer whose replacement is live keeps the mark, otherwise there is a **double answer**;
  - the router did NOT show a Live answer for that turn (`routerWiring` / arbiter knows). The candidate saw an answer, so the mark stays;
  - the first-token-abort → fallback retry is not still in flight. Un-mark only on the final end of the turn, not on each leg.
- **F3 interplay.** After an un-mark, `isAnsweredDuplicate` picks the previous answered entry as "latest". A re-emission of THAT earlier question within 60 s would now be dropped as stale. Pin this with a test and accept it (it was answered).
- **Hedge.** Only the turn-level end counts. One failed leg with a winning leg ends `completed`.
- **Typed answers** never mark, so they need no change. Optional: a typed answer of the same question could `markAnswered`, but that is out of scope.
- **Retry storm cap.** During an outage, every re-emission of the failed question re-dispatches and fails again. Cap automatic un-marks at one per entry, or one per N s. A real re-ask always counts.

## 7. Failing tests to write first

1. `ChipDeduper.unmark.test.ts`
   - mark + unmark, then `admit(Q)` at +5 s → `admitted:false, alreadyAnswered:false`, and `decideDispatch('auto')` → `'answer'`.
   - At +25 s → `admitted:true`.
   - `isAnsweredDuplicate(Q)` at +25 s → `false`.
   - Control: without the unmark, the same calls give drop / `true`. That is today's behaviour, so the test fails until the fix lands.
2. F3 pin: two answered entries P1 then P2, un-mark P2 → `isAnsweredDuplicate(P1)` within 60 s is `true`. This documents the fallback.
3. `IntelligenceEngine.turnEvents.test.ts` additions:
   - an empty stream → `suggested_answer_end` kind `'failed'` (today `'completed'`);
   - a stream yielding only the `[No answer —` sentinel → `'failed'`.
4. A pure decision helper, e.g. `answerOutcome({kind, superseded, liveShown, legsPending})` → `'unmark' | 'keep'`. Table test:
   - failed → unmark;
   - aborted by supersede → keep;
   - liveShown → keep;
   - completed → keep;
   - leg failed with a fallback pending → keep.
5. A source pin in the style of `ChipDeduper.staleMarkLive.test.ts`: the `suggested_answer_end` handler in main.ts calls the helper and `unmarkAnswered`.
6. Replay (interviewerTurn.replay harness): Q answered with failure at t, the same Q re-asked at t+25 s → exactly one `dispatch: answer` for the re-ask. A control with a successful first answer → re-ask dropped (unchanged).

## 8. Risks

- **Double answers.** This is the main risk. If the un-mark fires for a supersede-abort, a router-shown Live answer, or a mid-hedge leg failure, an echo or re-emission gets a second answer. The generation, liveShown and final-end guards above exist for this.
- **Failure misclassification.** If the "failed" classifier matches a real short answer (< 5 chars) or text that quotes the sentinel, a delivered answer would be un-marked. Use a typed flag, not text.
- **Outage request storm.** Un-marked questions re-dispatch on each re-emission, and Flash quota is 20/model/day. Hence the cap.
- **Stale `turnDedupId`.** The single field is overwritten by the next turn, so a slow failure would un-mark the wrong entry. It must be per-turn.

## Not shown

- No live or flight reproduction of a true re-ask. The rosters never repeat a question, and forcing a failure needs a run. The 32 echo drops come from one 2026-09-03 run (a pre-whole-turn build, probably the masked auth-failure day). They show the mechanism, not this symptom.
- The probe's failure attribution is heuristic: failure markers between consecutive answer dispatches, same-question similarity ≥ 0.5 on content words.
- Arbiter / routerWiring internals were not read, so how to query "Live shown for turn" is unverified.
