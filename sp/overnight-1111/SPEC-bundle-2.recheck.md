# Re-check: SPEC-bundle-2 Revision 1 (independent Opus, 2026-11-11)

I wrote neither the spec nor the first review. This was read-only: the spec (rev 1 and rev 0), the review, LEDGER.md rulings, and MAIN @ 26b3f24e (`fix/coding-style-suffix-all-gemini`; HEAD verified). I did not start the app, did not open a db, and printed no keys, prompts or answers.

## Verdict: APPROVE_WITH_FIXES

Revision 1 answers the first review faithfully, and no body text contradicts a ruling, with one exception: R14 goes beyond the I6 ruling. The per-turn generation model is right in the engine and the router arbiter. The arbiter is already keyed per turn (`routerArbiter.ts:318-357`), and the hedge and `WhatToAnswerLLM` hold no per-call instance state.

Two holes have to be closed before Sonnet starts:
- the renderer side of B1 is not specified well enough to be safe (RB1);
- the 30 s cap is never disarmed once tokens flow (RB2).

The rest are amendment-sized.

---

## First-review findings: status

| # | Status | Note |
|---|---|---|
| B1 | **Partial** | The engine is fixed (R22, AB1-AB3) and so is the replay delivery model. The renderer (RB1) is under-specified. Interplay with other modes and with supersede is open (RI1). |
| B2.1 flag parse | Fixed | Convention block. |
| B2.2 factory default | Fixed | |
| B2.3 revive | Fixed per ruling | The rescue is independent of revive. The smoke still runs `REVIVE=1`, which is stated in §7 (see RI6). |
| B2.4 launchers | Fixed | B11: CLEAR list, guard refuses, S-FLAG. |
| B2.5 §6.2 | Fixed | |
| B2.6 §7 | Fixed | |
| B2.7 rollback switches | Fixed | Env vars added. See RI4 on the K switch. |
| B2.8 R19 pins | Fixed | |
| B3 | **Partial** | There is one path, it is raced ahead of the abort rejections, and the timers are cleared. The cap is not bounded to "before the first token" (RB2). |
| I1 | Fixed | 5 s pre-dispatch gate; the on-transition rule; W7/W8; residual risk restated. |
| I2 | Fixed per ruling | Merge iff the head is incomplete. |
| I3 | Fixed per ruling | Punctuation signature, RS5, ratio dropped. |
| I4 | Fixed | Oracle, VOID bound, all drop reasons re-applied. |
| I5 | Fixed | Stand-ins pinned; stretched-pause case calibrated against `engine: 'today'`. |
| I6 | **Over-applied** | The straddler fix is in. R14 (worded-only) is extra (RI4). |
| I7 | **Partial** | The `turnFeed` seam is tested. R11, the earSilence feed and the live-question turnId sit outside it, untested (RI5). |
| I8 | **Partial** | The helper is specified but emits words retroactively (RI3). |
| M1-M8 | Fixed | M6 says 14/16. The hedge counts are still internally inconsistent (Rm3). |

---

## Blocking

### RB1. R24 (renderer per-turn cards) cannot be built safely as written. Concurrent turns re-create the glue the bundle exists to remove.
**Evidence (MAIN):**
- `live-question` carries no turnId: `main.ts:2292` (`{ question, intent, source, replace:false }`) and `:1108` (the supersede). So "the card keyed by that turnId, created at that turn's `live-question`" has nothing to key on.
- `applyLiveQuestion` with replace rewrites the **last** 🎙 bubble (`answerMessages.ts:262-278`), not the turn's own bubble.
- Today's unkeyed path appends a token to the **last** message when it is a streaming what_to_answer bubble (`unkeyedStreamingTarget`, `answerMessages.ts:92-102`, `:198-206`). A pipeline bubble with a turnId stays unkeyed: it is keyed only for Live or an append (`keyedGate`, `:41-44`).
- Trace under R22 with this code:
  1. Turn 1 is streaming.
  2. Turn 2's 🎙 bubble is pushed.
  3. Turn 1's next token finds the last message is a 🎙, so it opens a new bubble below turn 2's question.
  4. Turn 2's tokens then append to that bubble, so turn 2's text lands in turn 1's answer.

  That is the glue again, visible.
- Untagged typed or manual tokens (`ipcHandlers.ts:2401`, `:2425`) still use "last streaming bubble". Under R22 a turn dispatch no longer aborts them, so they can join a turn card, or a turn's tokens can join theirs.
- The UI state assumes a single stream:
  - `sm.start()`/`setSource('…')` on every live-question resets turn 1's metrics (`NativelyInterface.tsx:859-861`);
  - any final clears `isProcessing`/`inFlightQuestion` while the other turn is still streaming (`:931-933`);
  - the negotiation-coaching token branch writes into the last streaming bubble (`:904-911`), and so does the final's coaching branch.

**Fix.** Amend R24 to name each change:
- (a) `live-question` gains `turnId` (main `:2292`, `:1108`, `preload.ts`, `electron.d.ts`). `applyLiveQuestion` creates or rewrites the 🎙 bubble of that turnId.
- (b) Every pipeline token or final with a turnId takes a turn-keyed path, keyed by (turnId, origin, append) like `lastStreamingMatch`. Insert at that turn's position: after its 🎙, before any later turn's 🎙. A replace rewrites only that turn's bubbles. Live and append keep their current keyed rules.
- (c) The unkeyed path (no turnId) never selects a bubble that has a turnId.
- (d) For a tagged stream, use the per-bubble metrics (`bubbleMetricsRef`) instead of `sm`. `isProcessing`/`inFlightQuestion` clear only when no turn is pending.
- (e) The coaching branches address the turn's bubble.

Tests:
- interleaved T1/T2 tokens with T2's 🎙 arriving mid-T1 → two cards in turn order, each card's text unmixed;
- a typed answer streaming during T2 → three separate bubbles;
- T1 shown as Live with T2 on the pipeline;
- a coaching sentinel on T1 while T2 streams;
- a T1 replace while T2 streams → only card 1 rewritten.

### RB2. The 30 s per-answer cap is never disarmed at the first token. It can cut a good answer that is still streaming.
**Evidence:**
- R16 arms an engine `AbortController` at generation start. It passes the controller through the redirect and stall paths, and "clear[s] the listener on a win" only inside the hedge.
- Nothing says the engine cap stops at the first visible token. A screenshot or coding answer (`main.ts:2317-2320` turns hands-free screen references into coding answers with an image) can stream for more than 30 s.
- If the cap fires mid-stream, the outer catch (`WhatToAnswerLLM.ts:471-482`) yields the sentinel after prose that is already shown. `fullAnswer` then does not *start* with the sentinel, so the generation is not a `placeholderFailure` (`IntelligenceEngine.ts:528-533`). It ends `completed`, with a failure text glued into the answer and its history.
- The provenance cited (won-by > 30 s: 1 of 238) measures time to first token, not total duration.

**Fix.**
- Define the cap as "no visible token by 30 s from generation start". Disarm it at the first emitted token, the same as the 12 s timer.
- Add H3c: the first token at 5 s, still streaming at 35 s → not cut, ends `completed`, no sentinel.

---

## Important

### RI1. The per-turn engine leaves its interplay with the other modes and with supersede unspecified, and R23's claim is false.
**Gaps:**
- `currentGenerationId` is shared with `runFollowUp`/recap/clarify/follow-up-questions and the other modes (`IntelligenceEngine.ts:592, 668, 726, 793, 902, 977`). `reset()` bumps it to break every stream (`:1041`).
- R22 does not say:
  - whether those modes, and `reset()`, still abort turn generations held in the new `Map`;
  - whether a turn dispatch still aborts an in-flight recap or clarify, as it does today.
- AB3 keeps untagged calls aborting every turn generation. So cross-turn aborts DO still exist (typed or manual during a hands-free answer). R23 ("no cross-turn aborts exist any more") and the S-GLUE row ("no cross-turn `aborted`") contradict that.
- Such an abort ends `aborted` with a generation id. `isAnswerFailure` reads that as not a failure (`answerOutcome.ts:7-9`), so the question stays marked with nothing delivered. That is today's behaviour, but the spec should say so.
- Today the abort is noticed only when the old stream yields its next token (`:486-494`). A superseded generation still waiting for its first token keeps both hedge legs and its timers alive until that token arrives. Under R22 plus trigger 2500 in an overload, that is wasted concurrent requests.

**Fix.**
- Say that the other modes and `reset()` abort every in-flight turn generation (today's behaviour), and add an AB4 for `reset()`.
- Correct R23 and S-GLUE: cross-turn aborts happen only from untagged calls.
- The same-turn supersede calls the old generation's `AbortController.abort()` at once (legs stopped, 12 s and 30 s timers cleared), not at its next token. Assert this in AB2: the old legs' stop signals fire at the supersede.

### RI2. Under overlapping generations, the log lines the gates pair by order carry no turn id.
**Evidence:**
- `verbal hedge: won by` / `back started` (`LLMHelper.ts:3623, 3629, 3650`) and `[Main] answer source:` (`main.ts:2729`) have no turn id.
- B0(f)'s first-visible proxy, S-TTFT (won-by split, back requests per answer, front p50) and S-GLUE need per-turn attribution. Once two hedges overlap, their lines interleave.

**Fix.** Pass `turnId` into the hedge (it already rides `options`) and log `turn=<id>` on these three lines and on the answer-source line. The readers key on it. Add a `--self-test` case with two interleaved hedges.

### RI3. The W3 helper emits words after the fact, so "decision-for-decision equality" fails for reasons unrelated to the fix.
**Evidence.** The helper emits `words(x)` for x = onAt … < t only when `speech(false, t)` arrives:
- Any tick inside a speech interval longer than 5 s sees a stale `lastWordsAt`, so `voiceOn` turns false (R2 pre-dispatch gate) and the machine can dispatch mid-speech.
- `interimsSeen` is false for the whole first interval.

**Fix.** Before forwarding any call or tick at time T while the wrapped VAD is on, the wrapper emits the pending `words(x, {interim:true})` for x ≤ T at 1000 ms steps from onAt. Each final also emits `words(at)`. Calibrate it: a 7 s speech with a tick at +6 s must not dispatch through the wrapper.

### RI4. R14 (worded-only utterances) goes beyond the I6 ruling and is not supported by any measurement.
- The ruling: "I6 straddler only, threshold stays 5".
- The first review measured tail10 alone at a healthy histogram of 0:20 1:14 2:2 3:4, with N judged after 5. The spec's tail10 + worded gives the same histogram and the same drill counts. R14 changes no measured outcome.
- R14 adds a new feed (`earSilence.words`) from main and a new way the detector can go blind: an interviewer STT outage would stop every utterance from counting.
- `NATIVELY_EAR_SILENCE_K` is a switch for a constant this bundle does not change.

**Fix.**
- Cut R14, D2-3, the B6 feed and the `K` env var. Keep R13 plus the `TAIL_MS` rollback.
- Or get an explicit controller ruling to keep R14.

### RI5. Wiring outside the seam has no failing test, and B0 has no tests of its own.
**Untested wiring:**
- R11, the rescue call in `main.ts:2219-2223`: gating on `stale-mark` + `whisper` + flag, the `revived source=whisper-stale` line, `turnTick()`. The replay models main here, not main itself.
- The `earSilence.words()` feed (if R14 stays).
- The `live-question` turnId (RB1).

**B0.** B0 adds a parser, three VAD stand-in generators, live re-filtering through a real ChipDeduper, an oracle and a delivery model. The only checks on them are the downstream calibration rows.

**Fix.**
- Route R11 through `turnFeed` (`staleDrop(d)` → rescue + log) and test it in `turnFeed.test.ts`.
- Give B0 known-answer unit tests (rule 8):
  - the `flap` generator on a 10 s span yields the pinned on/off instants;
  - the gate-derived off equals dispatch minus N;
  - the delivery model marks a dispatch aborted exactly when a later dispatch starts before its `shownAt` (today) and never across turns (perTurn);
  - the oracle-use counter increments.

### RI6. On a quiet machine the smoke cannot fail if most of the fixes are absent. The spec should say which gate is discriminating.
**Without the fix, on a quiet machine:**
- **S-GLUE** passes (Q1/Q2/R6: 0 supersedes).
- **D2** passes at 5 (Q1/Q2/S4).
- **Healthy-regime S-TTFT** passes (Q2 4.4 s, S4 5.1 s, against a bar of ≤ 5.1).
- **RH19** can pass through a Live revive (R6/Q2), because the smoke runs `NATIVELY_TURN_REVIVE=1`, which is not the default configuration.

**Fix.**
- State in §6.2 that the replay is the discriminating gate for seal, words, D2 and rescue. The smoke proves flags-on, delivery and no regression.
- Add rows that show each fix is in effect:
  - `back started at ~2500ms reason=trigger` (median within ±200 ms);
  - the `revived source=whisper-stale` count (report it, and FAIL if RH19 was answered only by a Live revive while a qualifying stale drop occurred);
  - `turn: sealed` count ≥ 1.
- Consider running the smoke with `NATIVELY_TURN_REVIVE` unset, so the default configuration flies at least once.

### RI7. Scope: the words-gated voice (R1-R4b, most of B1/B4, the stand-in machinery) is outside the agreed direction.
- The ledger's agreed direction: merge rule + no merge once shown (since ruled as merge iff the head is incomplete), an earlier hedge + cap, RH19, D2, V16. The VAD/words gate is not in that list.
- It addresses N's noise cause, and it is the riskiest change:
  - human fillers (dispatch at last words + 5 s);
  - a pre-dispatch gate measured on TTS only;
  - the quiet smoke cannot exercise it (S-QUIET is VOID on noise);
  - three stand-ins and an oracle carry the replay.
- Seal alone fixes the user's stated complaint, glued complete questions (12 of N's 16 supersedes replaced a complete question).

**Recommendation.** The controller confirms R1-R4b is in scope. Otherwise defer them to bundle-3:
- drop B1, `NATIVELY_TURN_WORDS` and `WORD_GATE_MS`;
- relax N's PASS rows to "complete-question merges = 0".

R17 (the delayed status: new IPC + UI) is also growth beyond "slow answers". It is ruled, so keep it, but it is the first thing to defer if time is short.

---

## Minor

- **Rm1 Context under overlap.**
  - Turn 2's prompt is built before turn 1's answer exists. It sees turn 1's question (transcript; the ledger write at `IntelligenceEngine.ts:402` is synchronous) but not turn 1's answer. `withParentExchange`/temporal context use the assistant history, and with R22 that history fills in completion order.
  - Add to §7: a split multi-part question's part 2 is answered without part 1's answer.
- **Rm2 Rescue reopen with revive off.**
  - The arbiter already received `turnClosed` for that id, and `turnOpened` does not clear `closedAt` (`routerArbiter.ts:77-91`). So Live router turns cannot pair with it, and it always routes to the pipeline (acceptable, but say so).
  - Also specify what happens to a newer open turn that has no finals at rescue time.
- **Rm3 Hedge counts disagree.** §4.1 says 232 pooled. "7 of 238", "1 of 238" and the table rows sum to 247 (48+53+49+49+48). Restate all of them from the one script run.
- **Rm4 Missing small tests.**
  - `completeQuestion` (closing quote or bracket after `?`; `?` mid-text; a fragment ending in `?` that fails `readsFinished`).
  - R7's fresh whisper `detected()` on a sealed turn (S6 covers only `liveClaim`).
- **Rm5 Word-gate switch not surfaced.** `NATIVELY_TURN_WORD_GATE_MS` is missing from the changelog flag list and from the startup and S-FLAG lines. Print it in `turn words: on gate=5000`.
- **Rm6 Lab paths.** Cite the lab scripts by full path (`natively-lab\sp\bundle-1\smoke\gen-launchers-b1.mjs`, `guard-b1.mjs`, `guard-b1-cal.mjs`, `read-smoke-b1.mjs`). `r2bak`/`r3bak` copies also exist.

## Checked and fine
- Cue blocks per turn: `pendingCues` is local to each call (`IntelligenceEngine.ts:471-477`), and `WhatToAnswerLLM` has no mutable instance state.
- The hedge has no shared state (`LLMHelper.ts:3568-3651`).
- The router arbiter, the history sink and `answerOutcome` are all per turn.
- Supersede still carries its own turnId (`main.ts:1098-1109`).
- Turn identity re-sync on a machine-opened fresh turn already exists (`syncTurnIdentity`, `main.ts:1141-1148`, called at `:2232` and in `turnTick`).
- Turn dispatches pass `bypassCooldown` (`main.ts:2326`), so the 3 s trigger cooldown cannot swallow a sealed split.
- The replay gate fails with each fix absent: seal (N ≥ 12 supersedes against ≤ 2), rescue (Q1 RH19), per-turn (the stretched-pause calibration under `today`).
- The task order B0→B11 is executable test-first once RB1/RB2/RI3/RI5 are amended.

## Not checked
- I did not re-run any b2 script or rebuild `logReplay.cjs`.
- I did not verify R18 quota against per-minute limits with R22 overlap.
- I did not read `preload.ts`/`electron.d.ts` or the `sm` stream-metrics module beyond the call sites cited.
