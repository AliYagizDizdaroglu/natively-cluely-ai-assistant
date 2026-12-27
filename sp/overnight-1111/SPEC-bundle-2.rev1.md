# SPEC bundle-2: sealed complete questions + words-gated voice, RH19 rescue, ear-failover straddler fix, earlier hedge back + answer cap, archive crash note

Author: Opus. Revision 1, 2026-11-11 (rev 0 kept as `SPEC-bundle-2.rev0.md`). Reviewed by `SPEC-bundle-2.review.md` (APPROVE_WITH_FIXES); this revision answers it plus the controller rulings.

## Revision 1 changelog
- R-1 folded in: every new behaviour defaults ON (unset = on, `0` = off rollback, anything else throws). Flags: `NATIVELY_TURN_WORDS`, `NATIVELY_TURN_SEAL`, `NATIVELY_TURN_RESCUE`. New constants also get env rollbacks: `NATIVELY_ANSWER_CAP_MS`, `NATIVELY_ANSWER_DELAYED_MS`, `NATIVELY_EAR_SILENCE_K`, `NATIVELY_EAR_SILENCE_TAIL_MS`. Launchers do NOT set the new flags; they add them to the CLEAR list, guards refuse them if set, and the reader checks the startup lines read `on`. The appended ruling section is removed (B2, 8 places).
- B1: a sealed complete question KEEPS its answer. Generations are now per turn: a new turn's dispatch never aborts another turn's in-flight answer; both answers finish in their own cards, ordered by turn. Only a true supersede (a merge into the same turn) aborts. The renderer routes every turn-tagged token to that turn's card. The replay and tests count DELIVERED answers, not dispatches (new abort model, R22-R24, AB1-AB3).
- I2 replaces rev 0's "no merge once shown": merge iff the earlier part is NOT a complete question, whether or not its answer is showing (an invented lead-in answer is still replaced in place). A complete question always seals. `shown()`, the shown seal and the `split` decision are removed.
- B3: one ceiling path. At 12 s a "delayed" status. At 30 s per ANSWER (engine clock from generation start, covering redirect rounds; M2) both legs are cancelled, and the existing failure catch yields the existing `[No answer — …]` failure text with "no answer in time — ask again"; the question is un-marked. The 'none' status, `HedgeCeilingError`-without-text and the conflicting H3/H4 are replaced (R16-R17, H3-H4 rewritten). The cap is raced ahead of the legs' abort rejections; timers are cleared on a win and in `finally`.
- I1: a pre-dispatch word gate of 5 s (separate from the 3 s post-dispatch grace). Only the first qualifying VAD on-transition after the last words (one that follows >= 1.2 s of VAD off) grants grace, so flapping cannot renew it. The stop is pinned to the first VAD off after the last words. New tests W7 (filler stretch) and W8 (flapping, pinned dispatch time). Residual risk restated for human fillers.
- I3: the RH19 rescue is tightened and made independent of `NATIVELY_TURN_REVIVE`. It needs a whisper detector question positive dropped as stale-mark, within 20 s of the decline, sharing >= 2 topic words with the DECLINED turn's own text, and a declined text that does not end in `.`/`!`. The 0.5 ratio and the new-words rule are dropped. It works on a parked turn (revive on) and on a just-closed one (revive off). New negative test RS5 (an on-topic comment is not revived).
- I6: straddler fix only (caption must fall in the utterance's last 10 s); k stays 5; only utterances that carried words count. Re-scanned: healthy max still 3 in 42 runs; drills judged after 5 (N included).
- I4: unrecorded-classify oracle defined, with use counted and a VOID bound. The replay re-applies EVERY drop reason live (fragment, smalltalk, late-final, stale-mark, late-echo, deduper).
- I5: VAD stand-ins defined exactly. New synthetic stretched-pause gate case (RH06/RH07/RH09/RH17/RH18 at 1.5 s and 2.5 s). It must FAIL with today's abort model on a split after a `?`, which calibrates it.
- I7: the main wiring moves behind a tested pure seam `turnFeed.ts`, with its own failing tests. The interim branch is written out.
- I8: the W3 word-injection helper is specified; decision-for-decision equality.
- M1: 2500 over 0 justified. Hedge numbers are restated from one reproducible script run.
- M2: the cap is per answer. M3: late-tail absorption under a seal is added to S5 and §7. M4: the R10 revive sets `detected`. M5: W4 rephrased. M6: 14 of 16 (not 13). M7: the renderer ignores a status for a turn with no pending card. M8: the line cite is fixed.

Base: MAIN `fix/coding-style-suffix-all-gemini` @ 26b3f24e. Read-only investigation; no app started, no db opened.

Evidence runs (MAIN `electron/test/golden/interview60.runs/`):
- N = `2026-11-11T00-07-51-b1-smoke` (02:45 TST, noisy machine)
- Q1 = `2026-11-10T15-58-43-b1-smoke` (18:35, Gemini overload)
- Q2 = `2026-11-09T09-02-01-b1-smoke` (clean)
- R6 = `2026-11-04T12-59-46-b1-final`
- S4 = `2026-11-04T10-49-20-b1-smoke`

All of them play the same 47-item roster, with 20.0 s between a clip's end and the next clip.

Scripts (ids/counts only) are in `natively-lab\sp\overnight-1111\b2-scripts\`: `b2-glue2`, `b2-supshown`, `b2-staledecl`/`b2-staledecl2`, `b2-d2`/`b2-d2b`/`b2-d2c`, `b2-d2healthy2`/`b2-d2healthy3`, `b2-hedge`, `b2-words`, `item-trace`. They `require('./logReplay.cjs')`; rebuild it beside them with `node_modules\.bin\esbuild electron\services\interviewerTurn.logReplay.ts --bundle --platform=node --format=cjs --outfile=<dir>\logReplay.cjs`.

Out of scope (unchanged): Haiku (stays off), models, prompts, the classify prompt.

Flag/constant convention for this bundle (R-1):
- Each new switch is parsed in the `verbalHedgeEnabled` shape (`llm/verbalHedge.ts:24-29`): unset/''/'1' on, '0' off, anything else throws at startup.
- Each new constant is read once at startup in the `verbalHedgeTriggerMs` shape: a positive whole number, '0' = feature off where stated, anything else throws.
- Startup lines (beside `main.ts:3755-3758`), each reading `on` with the variable unset: `[Main] turn words: on|off`, `[Main] turn seal: on|off`, `[Main] turn rescue: on|off`, `[Main] answer cap: <ms>|off delayed=<ms>`. The ear watch's numbers are logged as `[Router] ear silence k=<k> tail=<ms>`.
- `createInterviewerTurn()`'s FACTORY defaults stay OFF (`TurnOptions` fields absent = today's machine), so every existing `interviewerTurn*.test.ts` keeps today's semantics. Only main's env reader defaults them ON.

---

## 0. Summary of root causes

| Item | Symptom | Root cause (one line) |
|---|---|---|
| 1 MERGE | N: 16 supersedes, 15 answers covering 2-6 roster items, 19 ids "lost" by S-H | (a) The energy VAD reports continuous machine sound as voice and the machine trusts VAD-on and VAD stops, so turns never close and the next question joins the answered turn. (b) The merge rule joins ANY later final into a dispatched turn, even after a complete question. 14 of 16 supersedes fired 5.6-42 s after an answer was on screen; 12 of 16 replaced a complete question. |
| 2 RH19 | lost in S4 and Q1; revived by Live in R6/Q2 | STT loses RH19's `?` (its text ends with a comma), so classify says no and the turn is declined. The detector's own positive comes back worded as the previous answered question (RE09), so main drops it as `stale-mark` before the turn sees it. Only Live could revive it, and Live missed it in S4 and Q1. N's RH19 loss is item 1. |
| 3 D2 | failover judged after 6 utterances in N (bar <= 5) | The utterance straddling the mute (stretched to 21 s by noise) was credited with a caption 14 s BEFORE the mute through the start-anchored lead window. That pushed the 5-miss count one utterance later. |
| 4 TTFT | slow answers; p90 10.4 / 16.3 s | The back leg starts at 5000 ms. 3.5-lite HIGH never produces a first token before 2009 ms, and in the slow regime its p50 is about 6.5 s. Nothing bounds the wait (max 31.3 s). |
| 5 V16 | `[ERROR] [Archive] FAILED step=close` for an expected crash note | `fail()` logs every manifest failure through `logFailed` (console.error), including the expected "recording not closed" note. |

---

## 1. MERGE / GLUE (+ noise robustness)

### 1.1 Symptom and quantification (dispatches mapped to roster items BY TIME)
Method (`b2-glue2.cjs`):
- Each recorded `dispatch: answer` / `dispatch: supersede` takes `finals=N` from the `turn: gate=` line just before it.
- The turn's last N interviewer finals are mapped to the roster item whose play window [playedAt, playedAt + clip + 4 s] contains each final.
- "Complete question" = `completeQuestion(text)` (R5): `readsFinished()` AND the text ends in `?`.

| Run | dispatches | turn supersedes (replaced text a complete question) | answers covering >1 roster item (earlier item a complete question) | items in no answer |
|---|---|---|---|---|
| N (noisy) | 30 | 16 (12) | 15 (8) | 2 (RH11, RE09) |
| Q1 | 48 | 0 | 0 | 1 (RH19, item 2) |
| Q2 | 49 | 0 | 0 | 0 |
| R6 | 49 | 0 | 0 | 0 |

N's glued answers (ids; [C] = the earlier part was a complete question):
- probe pair [C]
- RE04+EF03 [C]
- RH07 twice within the item
- RH07+RH08
- EF04+RH05 [C]
- RH09+RH10
- RH19+RE10 (pre-dispatch), growing to RH19+RE10+RE11
- EF05+RH12+RH13 [C]
- RE12+RE13, growing to RE12+RE13+RH17
- RE14+RH02 (pre-dispatch)
- RE17+EF07 [C]
- RH18+RE18 [C], growing to RH18+RE18+RH20+RE19+RE20

Delay of each supersede after its head dispatch (`b2-supshown.cjs`): +8.1 s (probe pair, nothing shown), +23.8, +5.0 (RH07 part 2, nothing shown), +5.6, +24.1, +28.0, +25.1, +12.5, +42.2, +21.9, +27.7, +23.0, +11.0, +29.7, +21.4, +21.8 s.
- **14 of 16** had a pipeline first token on screen before they fired (2 of them also a Live answer).
- The continuation window is 8 s, so every supersede past 8 s rode a turn the noise kept open.

### 1.2 Evidence for the noise mechanism
- **Voice events without words.** Deepgram `speech-started` outside the roster clips: N **248**, Q1 0, Q2 1, R6 1. Worded transcript events (non-empty interim/final) outside the clips: N **5**, Q1 0, Q2 0, R6 1 (`b2-words.cjs`).
- **VAD stuck on or flapping.** N's `turn: gate=` (time since main's last VAD off) has p90 **22.8 s**, max 38.6 s, and 18 of 46 over 3 s. Q1/Q2: p90 2.7/2.3 s, max 3.7 s.
- **Turns stayed open.** N's `turn: close reason=continuation-expired` count is **17**, against 48/49 in Q1/Q2.
- **Pre-playback sound.** Archive track stats before playback: interviewer realSec 55.3 of 59.9 s.
- **Mid-question dispatch.** In N, RH07's first final opened a FRESH turn while the VAD was on. A fresh turn starts `speaking=false, vadSeen=false`, so the turn dispatched 1.2 s after the first sentence (`gate=8682`), mid-question.

### 1.3 Candidate causes
1. **Deepgram `speech-started` events extend the turn.** Rejected. `main.ts:1336-1340` feeds them only to `turn.voiceHeard()`, which records `voiceOnsAfterDispatch` (the D2 absorb rule) and extends nothing.
2. **Energy-VAD speech(true/false) from noise extends the turn.** This is a cause. The path is `main.ts:1042` -> `interviewerTurn.ts:261-268`.
   - With the VAD on, `quiet()` (`:247`) is false, and the continuation close needs `!t.speaking` (`:398`).
   - A flapping VAD's stops each fall inside the 3 s grace (`effectiveStopAt`, `:218`), so they refresh the continuation clock, `reopenIfStale` (`:224-233`) and `failSafeAt` (`:250`).
   - a367ad8's grace handles one blip, not continuous sound.
3. **Fresh turns ignore a VAD that is already on** (`open()`, `:183-207`). Only the step-aside path carries it (`:340-347`).
4. **The merge rule joins any final within the window** (`:285`, `:384-397`), even after a complete question. This alone glued the probe pair: two complete questions 8.1 s apart.

### 1.4 Why the fix addresses the cause
- **Words-gated voice (R1-R4)** removes causes 2 and 3: VAD activity counts as voice only while words corroborate it.
  - In the TTS roster, the longest worded gap inside any clip is 1.8 s (p99 1.2-1.5 s) on N/Q1/Q2/R6.
  - The noise carried words 5 times in 20 minutes.
  - Human fillers carry no words (Deepgram runs without `filler_words`). That is why the pre-dispatch gate is 5 s, not 3 s (I1, R2).
- **Sealing (R5-R7)** removes cause 4: a complete question never absorbs a later utterance. The next utterance is its own turn, its own card, its own completed answer (R22-R24). The previous turn's question is in the 120 s transcript window.
- **The merge stays where it was built** (I2): a head that is not a complete question (lead-in, context sentence, clause cut by a pause) is superseded in place whether or not its answer shows.
- **Protections kept:**
  - Mid-pause premature fire: the invented lead-in answer is replaced.
  - Long multi-sentence questions answered as one: every multi-sentence roster item was whole before dispatch in Q1/Q2/R6 (0 supersedes in 146 dispatches), and the s50a/after9 replay gives 15/15 + 6/6 long whole (`interviewerTurn.replay.test.ts:135-142`).
- **Multi-part question whose first part ends in `?`, after a pause > 1.2 s:** it becomes two delivered answers. That is the chosen behaviour, and the synthetic gate case in §6.1 pins it.

### 1.5 Requirements
Words-gated voice (`NATIVELY_TURN_WORDS`, default on):
- **R1 Word evidence.** New input `words(at, { interim })`, where `lastWordsAt = max(lastWordsAt, at)`.
  - It is fed through the `turnFeed` seam (R25). In the transcript handler (`main.ts:1272`), add an interviewer branch that runs on every event:
    `if (speaker === 'interviewer' && this.liveMode === 'auto' && /[A-Za-z0-9]/.test(segment.text)) this.turnFeed.words(Date.now(), !segment.isFinal);`
    It is placed before the existing `if (segment.isFinal && speaker === 'interviewer')` block at `:1307`.
  - `interimsSeen` (machine-wide) becomes true after the first interim. Until then R2-R4 do not apply: an STT without interims keeps today's rules.
- **R2 Effective voice, two graces.**
  - `wordGateMs = 5000` (pre-dispatch; env `NATIVELY_TURN_WORD_GATE_MS`). Provenance: about 2.8x the 1.8 s maximum worded gap, and it covers human fillers up to 5 s.
  - `wordlessGraceMs = 3000` (existing; post-dispatch and declined clocks).
  - Grace anchor `A = max(lastWordsAt, qOnAt)`. `qOnAt` is the FIRST VAD on-transition after `lastWordsAt` that followed >= `gateMs` (1200) of VAD off. Later on-transitions without words in between grant nothing, so flapping cannot renew the grace.
  - `voiceOn(t, now) = t.speaking && now - A < (t.dispatched || t.declined ? wordlessGraceMs : wordGateMs)`.
  - Effective stop `S`:
    - with no words yet on the turn: today's `lastSpeechAt`;
    - otherwise: the first VAD off-transition after `lastWordsAt`, if it lies within `wordlessGraceMs` of `lastWordsAt`, else `lastWordsAt`.
  - `quiet()`, `holdReason()`, the unfinished hold, `tick()`'s dispatched/declined/pending branches and `nextTimerAt()` use `voiceOn`/`S` in place of `t.speaking`/`t.lastSpeechAt`. `nextTimerAt` adds `A + grace` while `t.speaking`.
- **R3 Word clocks** (when `interimsSeen`):
  - the continuation close (`:398`): `!voiceOn && now - max(dispatched.at, lastFinalAt, lastWordsAt) >= continuationMs`;
  - `reopenIfStale` (`:224-233`), `declinedStaleSince` (`:221`) and `failSafeAt` (`:250`) use `lastWordsAt` in place of `effectiveStopAt`/`lastSpeechAt`.
- **R4 VAD inheritance.** A machine-wide `vadOn` is kept, together with the time of its on-transition. `open()` starts a fresh turn with `speaking = vadOn`, `vadSeen = vadOn`.
- **R4b Log** `[Main] turn: vad on|off` on every VAD transition (`main.ts:1039-1043`, through the seam). Future runs then replay the real VAD; today's logs have none (`interviewerTurn.logReplay.ts:4-9`).

Sealing (`NATIVELY_TURN_SEAL`, default on):
- **R5** `completeQuestion(text) = readsFinished(text) && /\?["'”’)\]]*$/.test(text.trim())`, exported beside `readsFinished` (`:82`).
- **R6** A dispatch (or supersede) whose text is a complete question seals its turn at that moment (`sealedAt`). Log `[Main] turn: sealed turn=<id>`.
  - No other event seals: rev 0's `shown()` seal is removed (I2).
  - A turn whose dispatched text is NOT a complete question merges later finals and supersedes in place exactly as today (`:384-397`, `main.ts:1086-1112`), whether or not its answer is showing.
- **R7** New evidence on a sealed turn starts a fresh turn. This applies in `final()`, `liveClaim()` and a fresh `detected()` (no `forTurn`), after `reopenIfStale`:
  - close the sealed turn with `closedAt = sealedAt`, `voiceAfterDispatch` snapshotted over (dispatch, now] (keeps G8);
  - run the D2 absorb check (`:276-280`);
  - open a fresh turn (R4 applies).
  - Exception: a `liveClaim`/`detected` text that `sameAnchor()`s the sealed text is a re-announcement and opens nothing.
  - Late-tail note (M3): a final whose interim began before the dispatch is absorbed, where today it would join (S5, §7).

Delivered answers (always on; it is part of the seal fix, B1):
- **R22 Per-turn generations** in `IntelligenceEngine.runWhatShouldISay`.
  - Today, `currentGenerationId` (`:92`, `:457`, check at `:487-494`) and `assistCancellationToken` (`:299-302`) make ANY new call abort the in-flight one.
  - Change: a call with a `turnId` aborts only an in-flight generation of the SAME turnId, which is the supersede (`replaceAnswer`). Calls without a turnId (typed, manual, chip, other modes) keep today's global behaviour.
  - Keep a `Map<turnId, generationId>`. The per-token check compares the stream's own entry.
  - `setMode('idle')` runs only when no generation is in flight.
  - History (`turnHistorySink`/`addAssistantMessage`) is added per turn when each completes, in completion order. The card order is by turn (R24).
- **R23** `answerOutcome` (`answerOutcome.ts:7-9`): an `aborted` end now means "superseded in its own turn" only; no cross-turn aborts exist any more.
- **R24 Renderer** (`NativelyInterface.tsx:869-` token handler, `:940-` final handler): every token/final carrying a `turnId` goes to the card keyed by that turnId, created at that turn's `live-question` in turn order. It never goes to "the last streaming message", which interleaved concurrent streams would corrupt. Untagged events keep today's path.
- **Rate impact:** two answer requests can now overlap (about 2-4 overlapping legs). It is inside the per-minute limits of the lite models at roster pace, and §6.2 reports it.

The main seam:
- **R25** New pure module `electron/services/turnFeed.ts`, used by main. It owns the calls and log lines main makes into the machine:
  - `words(at, interim)`
  - `vad(changed, speaking, at)`, which logs `turn: vad on|off`
  - `decision(d, id)`, which logs `sealed` and returns what main must do
  - the startup flag lines
  - `main.ts` keeps only one-line calls (`:1039-1043`, `:1272-1324`, `:1062-1121`).

### 1.6 Failing tests first
New file `electron/services/interviewerTurn.bundle2.test.ts`; options passed as `TurnOptions { words: true, seal: true }`.
- **W1 Noise holds nothing.** Dispatched turn, then VAD on/off every 1.5 s for 30 s with no `words()`. It closes `continuation-expired` at lastWords + 8 s; today it never closes while flapping. The next question's final opens a fresh turn.
- **W2 Stuck VAD + real question.** VAD on from before the question; interims every 0.9 s for 7 s; final at +7.2 s; a detection. No dispatch while words flow; dispatch at lastWords + 5.0 s with all finals. This is the RH07-in-N shape, which today dispatches 1.2 s after the first final.
- **W3 Equality on clean speech (I8).** Helper `withWords(turn, { everyMs: 1000 })`: a wrapper that forwards every call and, on each `speech(false, t)`, emits `words(x, { interim: true })` for x = onAt, onAt+1000, ... < t, plus `words(at)` at each `final()`. Every timeline in `interviewerTurn.test.ts`, `.lateFinal`, `.followUpLate` and `.revive` is driven through the wrapper with words on. Each produces the same decision sequence as the flag-off machine, decision for decision (`toEqual`), except the seal-specific cases S1/S7 listed below.
- **W4 The edges (M5).**
  - VAD on with no words: a tick at +4.95 s is voice; a tick at +5.05 s is not; words at +5.1 s make it voice again.
  - Post-dispatch, the same at 2.95/3.05 s.
- **W5 No interims** (only finals call `words`): every rule is today's. Calibration: W1's timeline without interims reproduces today's never-closing turn.
- **W6 Fail-safe.** A detected question, the VAD flapping, no words after the last final. Dispatch comes at max(detected, lastFinal, lastWords) + 8 s and is not pushed by the flapping.
- **W7 Filler stretch (I1).** Words to W; VAD continuously on with no words for 4.0 s (a human "uhhh"); words resume at W + 4.2 s; the question ends at W + 9 s. No dispatch before the real end. Variant: a finished-reading partial + detection before the filler gives no dispatch before W + 5.0 s.
- **W8 Flapping + real question (I1).** VAD flaps on 1000 / off 500 ms throughout (off-phases < gate, so no qualifying on). Words end at W. Dispatch is pinned at W + 5000 ms (+ settle if a final lands later). The stuck-on variant is also pinned at W + 5000 ms.
- **S1 Complete head seals.** "What is a pod?" dispatched; "and how does it differ from a deployment?" 2.5 s later. Result: NO supersede, a fresh turn, its own dispatch. Under seal=on this flips `interviewerTurn.test.ts:336-345, :347-361, :411-417, :428-443`. Those tests stay as they are under the factory default (off) and must keep passing there; new copies assert the seal outcome.
- **S2 Non-complete head merges.** Lead-in "Let's do a design question." (dispatched by the unfinished hold) plus the body 2.5 s later gives a `supersede` with both.
- **S3 Non-complete head merges even after its answer showed (I2).** Same as S2, but the body arrives 6 s later (after a first token in a real run). Still a `supersede`, replace in place.
- **S5 Tail absorb on a sealed turn.**
  - A late final whose interim began before the dispatch (onset < sealedAt, no voice-on after dispatch) is absorbed.
  - With a voice-on after dispatch it opens a fresh turn (G8).
  - M3: assert the absorbed tail is not in any dispatch (documented loss).
- **S6 Re-announcement.** A Live claim that `sameAnchor()`s the sealed text opens no turn; a different Live claim opens a fresh turn carrying it.
- **S7 Probe pair.** Two complete questions 8.1 s apart, nothing shown: two dispatches, 0 supersedes.
- **Engine (B1), `IntelligenceEngine.turnEvents.test.ts` style.**
  - AB1: turn 1 dispatched with a slow fake stream (first token at +6 s); turn 2 dispatched at +2.5 s. Both turns emit their tokens and a `suggested_answer` with their own `turnId`; ends are `completed`/`completed`.
  - AB2: a `replaceAnswer` call for turn 1 aborts turn 1 only (end `aborted`); turn 2 is unaffected.
  - AB3: an untagged call still aborts every in-flight generation (today's behaviour).
- **Renderer (B1).** Two interleaved token streams for turns 1 and 2 build two cards in turn order with unmixed text; a replace for turn 1 rewrites card 1 only.
- **Seam (I7), `turnFeed.test.ts`:**
  - `words` is called for an interviewer interim with text, and not for empty, user or non-auto events;
  - `turn: vad on|off` is written once per transition;
  - `turn: sealed turn=<id>` is written for a complete-question dispatch;
  - the startup lines read `on` with every variable unset and `off` for `0`, and a junk value throws.
- **Regressions, green with the flags on AND under factory off:**
  - `interviewerTurn.replay.test.ts` (116/116 answered once, 0 supersedes, 0 early, long whole);
  - `.lateFinal`, `.followUpLate`, `.revive`, `.reviveReplay` (RP1/RP1b/RP3), `turnDispatch.test.ts`;
  - `IntelligenceEngine.turnEvents.test.ts`, `NativelyInterface.router.test.tsx`.

---

## 2. RH19 LOST: the rescue (`NATIVELY_TURN_RESCUE`, default on, independent of `NATIVELY_TURN_REVIVE`)

### 2.1 Symptom and evidence (`item-trace.cjs`, `b2-staledecl2.cjs`)
Q1 (18:35), RH19 played at 15:49:06.94. Offsets are from playedAt:
- +1.61 s: first final (2 words).
- +3.56 s: detector positive, text = RE09 (q.len 64 = RE09 exactly, overlap 1.00). Dropped as `stale-mark` (RE09 was answered about 20 s earlier).
- +7.41 s: the rest of the question, with the trailing `?` lost (the text ends with a comma).
- +8.09 s: `turn: classify finals=2`.
- +8.41 s: `detected=false` -> `turn: declined finals=2 turn=26`.
- +9.91 s: detector positive again with RE09's text, dropped as `stale-mark`. No Live claim.
- +16.42 s: `turn: close reason=not-a-question`. RH19 is lost.

The same signature in every revive-era run:
- 12 declined turns in 6 runs. 5 stale-mark drops landed while a turn was declined, and **all 5 are RH19**.
- In all 5: shared topic words with the declined text = 4, and the declined text's last final ends in `,`.
- The other 7 declines: RH10 once (ended `,`, no stale drop) and RE14 six times (ended `.`, revived by Live).
- RH19 was revived by Live in R6 (score 0.82) and Q2 (0.90), and lost in S4 and Q1.
- In N, RE09 was never dispatched (item 1), so the RE09-worded positives MARKED the noise-held turn and RH19 was glued instead.

### 2.2 Candidate causes
1. **The F3 stale-mark guard (`ChipDeduper.ts:224-237`, `main.ts:2219-2223`) drops the declined turn's only whisper positive.** It works as designed on its text (RE09's), but the positive was triggered by RH19's new finals.
2. **Classify false negative on the comma-ended text** (3 of 3). True, but out of scope (prompt).
3. **Live missed RH19 in Q1/S4.** True, and not fixable here.
4. **Revive could not use the text even if it arrived:** `overlap(RE09 text, RH19 finals)` = 4/9 < 0.5, because frame words count (`interviewerTurn.ts:73-75, :332-334`).

**Cause:** 1 + 4. The declined turn's positive is intercepted before the machine, and fit is measured on the wrong words.

**Fix:** a narrowly gated rescue. The intercepted positive may revive the DECLINED turn when it is about that turn's words and the turn reads like a question whose punctuation STT lost.

### 2.3 Requirements
- **R10 The rescue method** `rescue(at, text, src: 'detector'): DetectedOutcome | void` acts on the most recent DECLINED turn:
  - with revive on: the open parked turn;
  - with revive off: the turn last closed `not-a-question`, held in `lastDeclined = { finals, closedAt, id }`.

  It revives iff ALL of these hold:
  - (a) `src === 'detector'`: a whisper QuestionDetector positive (detected=true) that main dropped as `stale-mark`. Never a Live claim, never another drop reason.
  - (b) `at - declinedAt <= 20_000`, measured from the not-a-question verdict. For revive-off, also no turn with finals has opened since.
  - (c) `shared >= 2`, where `shared = |topic(text) ∩ topic(declined turn's joined finals)|` and `topic()` = contentWords (`:76`) minus ChipDeduper's `FRAME_WORDS` (`ChipDeduper.ts:139`, exported).
  - (d) The declined turn's last final does not end in `.` or `!` (after closing quotes/brackets).

  Effect:
  - revive on: the revive branch (`:328-337`) PLUS `t.detected = true; t.detectedAt = at` (`:352-353`, M4);
  - revive off: reopen `lastDeclined` as the open turn with its finals, `detected = true`.
  - Outcome `revived`. The turn then dispatches its OWN finals at the gate.
- **R11 Main** (`main.ts:2219-2223`): when `dup.reason === 'stale-mark' && d.source === 'whisper' && rescueEnabled`, call `this.turn.rescue(now, d.question, 'detector')` before returning.
  - On `revived`, log `[Main] turn: revived source=whisper-stale shared=<n> turn=<id>` and call `turnTick()`.
  - The drop line is still logged.
- **R12** Live `late-echo` drops, other drop reasons and non-declined turns are untouched.

### 2.4 Failing tests first
- **RS1** Fixture from Q1 RH19's window: `electron/test/golden/fixtures/turn-rescue-RH19.json`, extracted after B0.
  - With rescue on: exactly 1 dispatch, from the turn's own 2 finals, outcomes `['declined','revived']`, within 3.0 s of the second stale drop. This holds with revive on AND with revive off (reopen path).
  - With rescue off: 0 dispatches.
- **RS2 F3 statements stay dropped.**
  - Answered "Why that one?", then a declined statement plus a re-emission (shared 0): no revive.
  - Answered "Do you have any questions for us?", then a declined thank-you (shared 1): no revive.
- **RS3 Out of window.** A stale positive at declinedAt + 20.5 s: no revive.
- **RS4 Wrong turn or source.** A stale positive with no declined turn, on a dispatched or undetected turn, or from a Live claim: nothing.
- **RS5 On-topic interviewer comment (I3).** Previous question about caching; a declined comment ending in `.` that shares 3 topic words; a stale re-emission. No revive. Variant: the same comment ending without punctuation and sharing 3 words revives. This documents exactly where the rule stops.
- **Regression.** RP3 (`interviewerTurn.reviveReplay.test.ts:49-74`) extended: `revived source=whisper-stale` is allowed only on RH19 items across all runs since 2026-10-12 (expected 5 with revive on; with revive off, the RH19 items whose stale drop lands within 20 s).

---

## 3. D2: ear failover judged after 6 utterances

### 3.1 Evidence (`b2-d2.cjs`, `b2-d2c.cjs`; failover `+s` from `[Drill] ear-mute`)
| Run | failover | utterances judged (reader) | first utterance spans after T (s, rel. T) |
|---|---|---|---|
| N | +138.1 | 6 | -12.8..8.2 (21 s), 9.8..39.1 (29 s), 40.1..59.2, 63.4..82.5, 87.4..104.6, 107.6..127.8 |
| Q1 | +123.1 | 5 | 4.6..12.2, 29.7..37.8, ... |
| Q2 | +127.6 | 5 | 15.0..19.7, 37.0..48.6, ... |
| S4 | +134.6 | 5 | 15.9..23.8, 40.9..48.9, ... |

In N, the first utterance started 12.8 s before the mute. Its window [start - 2 s, end + 10 s] contains the last pre-mute caption (-14.1 s), so it scored "captioned".

### 3.2 Candidate causes
1. **The straddler is credited by a pre-mute caption** through the start-anchored lead (`earSilence.ts:69`). This is the bar failure, in N only.
2. **k = 5 at the roster pace** (about 23 s per question + 10 s grace = 123-135 s). Structural; the bar is utterances, not seconds.
3. **Wordless noise utterances** (I6) could count as misses on a noisy machine; Live never captions noise.

**Fix:** 1 + 3 only. k stays 5 (controller ruling I6): it meets the bar on every drill and adds no false-failover risk.

### 3.3 Requirements
- **R13 Tail window.** A caption credits an utterance only if it lies in `[max(s - leadMs, u - tailMs), u + graceMs]`. `EAR_SILENCE_TAIL_MS = 10_000`, env `NATIVELY_EAR_SILENCE_TAIL_MS` (`0` = today's window).
  - Tail 15 s gives identical histograms (I6); 10 s is kept.
- **R14 Worded utterances.** Only utterances that carried words count (credited or missed): at least one interviewer worded event (R1 feed, `earSilence.words(at)`) in `[s, u + graceMs]`. A wordless utterance is dropped uncounted.
  - `EAR_SILENCE_K` stays 5, with env `NATIVELY_EAR_SILENCE_K` (positive integer) as the rollback/tuning switch.
- Provenance (`b2-d2healthy3.cjs`: 42 runs with captions + utterances, outside drill windows and before any failover):
  - tail10 + worded gives a healthy histogram 0:20, 1:14, 2:2, 3:4. The healthy max is **3** (s50f, s50j, 10-01 cuesmoke, h40d), and both real deaf episodes (7, 10) still fire.
  - Drills with tail10 + worded + k5: N +115 s after 5, Q1 +123 s after 5, Q2 +127 s after 5, S4 +134 s after 5. That is <= 5 on all four.

### 3.4 Failing tests first (`earSilence.test.ts`)
- **D2-1 Straddler.** s = T-12.8 s, u = T+8.2 s, caption at T-14.1 s: uncaptioned (today: captioned). A caption at u-9 s: captioned.
- **D2-2 Short utterance.** The lead edge case (`:41`) is unchanged; for short utterances the tail bound is below s - lead.
- **D2-3 Worded only.** A wordless utterance (no `words()` in [s, u+grace]) neither resets nor advances the count. 5 worded misses: silent once.
- **D2-4 Env.** `NATIVELY_EAR_SILENCE_TAIL_MS=0` reproduces today's verdicts on the D2-1 timeline; a junk value throws.
- **D2-5 Healthy replay** over `NATIVELY_RUNS_DIR` (skipIf absent): no run reaches 5 outside a drill window except the two known episodes; each drill run is judged after <= 5.
- The existing "4 uncaptioned -> null; the 5th -> silent" (`:24`) is kept.

---

## 4. TTFT: earlier back leg + one ceiling path

### 4.1 Evidence
One script run: `b2-hedge.cjs` with N Q1 Q2 R6 S4. Per-run and per-regime rows come from the same script invoked with the subsets.

| Run | hedges | front won < 5 s | front won after 5 s | back won | won-by p50 / p90 / max | > 12 s | > 30 s | both legs failed |
|---|---|---|---|---|---|---|---|---|
| N | 48 | 10 | 19 | 16 | 7228 / 9934 / 12458 | 1 | 0 | 2 |
| Q1 | 53 | 11 | 17 | 13 | 7534 / 14799 / 31311 | 6 | 1 | 7 |
| Q2 | 49 | 48 | 1 | 0 | 2977 / 3833 / 5794 | 0 | 0 | 0 |
| R6 | 49 | 43 | 3 | 3 | 3229 / 5627 / 10736 | 0 | 0 | 0 |
| S4 | 48 | 46 | 0 | 2 | 3177 / 4238 / 8688 | 0 | 0 | 0 |

- **Pooled** (232 hedges with front 3.5-lite at trigger 5000): front first token known for 198, with **min 2009 ms**, p50 3457, p90 7699; 92% > 2500 ms; 31% > 5000 ms.
- **Back** (3.1-lite LOW, from its own start): 30 known, p50 3454, p90 5723.
- **Healthy regime** (Q2/R6/S4): front p50 3117, p90 4144; 87% > 2500.
- **Slow regime** (N/Q1): front p50 6465 (censored, so the true values are higher); 74% > 5000.
- **Report TTFT p90:** Q2 4.4 s, S4 5.1 s, R6 6.1 s, N 10.4 s, Q1 16.3 s.
- **Won-by lines over 12 s:** 7 of 238, all in N/Q1. Over 30 s: 1.

### 4.2 Candidate causes
1. **The trigger is too late for the slow regime.** This is the main cause.
2. **The HIGH-thinking front is structurally slow.** Out of scope.
3. **No bound on the wait.**

### 4.3 Requirements
- **R15 `DEFAULT_HEDGE_TRIGGER_MS = 2500`** (`llm/verbalHedge.ts:20`; `NATIVELY_VERBAL_HEDGE_TRIGGER_MS` remains the rollback).
  - Estimated first token (`min(front, trigger + back)`, censored fronts treated as never):

    | | trigger 5000 | trigger 2500 | trigger 0 |
    |---|---|---|---|
    | pooled p50/p90 | 3601/8346 | 3601/6102 | 2904/3687 |
    | healthy p50/p90 | 3146/4455 | 3146/4265 | — |
    | slow p50/p90 | 7423/9717 | 5705/7217 | — |
    | back requests (pooled) | 32% | 92% | 100% |
    | back requests (healthy / slow) | 6% / 76% | 87% / 100% | — |

  - **Why 2500 over 0 (M1):** at 2500, 3.5-lite HIGH alone answers whenever it beats 2.5 s plus the back leg. That covers 8% of answers outright and most healthy-regime answers, since the back needs about 3.5 s more. The quality mix stays on the front when the front is healthy. At 0, the 3.1-lite LOW leg would win most healthy answers, which is a model-mix change this bundle does not make.
- **R16 One cap per ANSWER** (M2, B3).
  - Engine side, in `runWhatShouldISay`: an `AbortController` per generation, armed at generation start (`IntelligenceEngine.ts:457`). `ANSWER_CAP_MS = 30_000`, env `NATIVELY_ANSWER_CAP_MS` (`0` = no cap).
  - The signal is passed down `generateStream` -> `streamVerbalWithGeminiFlash` -> `streamGeminiWithStallFallback` / `streamGeminiWithHedge` / the redirect round, so it bounds the whole answer including redirects.
  - In the hedge (`LLMHelper.ts:3617-3651`):
    - race the winner promise (`:3632-3635`) AND the front-or-trigger race (`:3620`) against the abort, so the cap wins before the legs' abort rejections can settle the `winner === null` branch;
    - on abort, `leg.stop.abort()` for every leg not yet won, then throw `AnswerTimeoutError` (exported);
    - clear the listener on a win.
  - The stall race and Gemma paths check the signal the same way.
  - `WhatToAnswerLLM.withVerbalFallback` (`:79-80`) rethrows `AnswerTimeoutError` (no redirect).
  - The outer catch (`:471-482`) yields the existing failure form `${NO_ANSWER_SENTINEL}no answer in time (30 s) — ask again]` for that error. Other errors keep their text.
  - The engine already treats a sentinel answer as `placeholderFailure` (`:527-533`), so the end kind is `failed` and main un-marks the question (`main.ts:2733-2741`); a re-ask is answered. Nothing else is substituted.
  - Provenance: 1 of 238 won-by lines exceeded 30 s (Q1, 31.3 s).
- **R17 Delayed status at 12 s.**
  - `ANSWER_DELAYED_MS = 12_000`, env `NATIVELY_ANSWER_DELAYED_MS` (`0` = off). The engine arms the timer at generation start. If no token was emitted for that generation by then, it emits `suggested_answer_status(turnId, 'delayed')` once.
  - The timer is cleared on the first token, on abort (a superseded generation emits no status), and in `finally` (`:560-564`).
  - main forwards it on `intelligence-answer-status` {turnId, state} only when the router flag is off or `routerArbiter.pipelineDecided(turnId)` (`routerArbiter.ts:99`).
  - `preload.ts` (beside `:795-801`), `src/types/electron.d.ts`, `NativelyInterface.tsx` (beside `:1462`): the turn's pending card shows a muted, non-answer line, "Answer delayed - model busy". The first token replaces it. A status for a turnId with no pending card is ignored (M7).
  - No 'none' state: the R16 failure bubble is the failure signal.
  - Provenance: 7 of 238 exceeded 12 s, all in the slow regime (healthy max 10.7 s).
- **R18 Quota** (free tier: 500 requests/model/day per lite model).
  - Per 47-question smoke (about 49 hedges): 3.5-lite about 49 plus redirect rounds; 3.1-lite rises from about 3-16 (healthy) / about 37 (slow) to about 43-49.
  - A day with one smoke and one flight (in-app + both bare arms) is about 145 requests per model, with about 3x headroom.
  - Not checked: other 3.1-lite callers (warmups at startup: 2 per launch) and per-minute limits with the overlapping answers of R22; the smoke reports both.
  - The model mix shifts toward 3.1-lite wins in the slow regime (h40a quality bands tie: 39-41 vs 37-42). The smoke reports the won-by split.
- **R19 Lab and test pins.**
  - `guard-b1.mjs:126` HEDGE_LINE and `:130-133` (the literal 5000 in the check AND its message) -> 2500.
  - `guard-b1-cal.mjs`/`guard-b1-cal.txt` expected outputs that pin the line.
  - `passes/router-default/guard-rd.mjs:167` if reused.
  - `interview60.pass-record.test.ts:231` -> `on trigger=2500ms`.

### 4.4 Failing tests first
- **H1** `verbalHedge.test.ts:47`: default 2500; the startup line `on trigger=2500ms`.
- **H2 Back starts at the trigger** (fake legs, the `WhatToAnswerLLM.hedgeCues/hedgeRedirect` rig). Front silent; back first token at trigger + 1000. The back wins at about 3500 ms, with `back started at ~2500ms reason=trigger`.
- **H3 Both legs silent.**
  - At 30 000 ms from generation start: both legs' stop signals fired; no `(fallback)` redirect line; the stream yields exactly one token, the `[No answer — no answer in time (30 s) — ask again]` sentinel.
  - The engine ends `failed`; main un-marks.
  - Calibration: with the cap env `0`, the same timeline waits (no sentinel by 60 s of fake time).
- **H3b** Both legs fail with 503 at 29 s, followed by a redirect round: the cap still fires at 30 s from generation start, not from the redirect's start.
- **H4 Engine.**
  - No token by 12 000 ms: exactly one `'delayed'` status; a token at 13 000 ms is delivered normally.
  - A generation superseded at 5 s (same-turn replace): no `'delayed'` at 12 s (timer cleared).
  - A generation of another turn running beside it (R22) keeps its own timer.
- **H5 Main forwarding.** A status for a turn the arbiter shows Live is not sent; for a pipeline turn it is.
- **H6 Renderer.**
  - The status line renders in the turn's pending card and is replaced by the first token.
  - It is never copied into the answer text or history.
  - A status for an unknown/superseded turnId is ignored (M7).

---

## 5. V16: crash note logged as FAILED

### 5.1 Evidence and cause
- `InterviewArchive.ts:516` `fail(step, reason)` pushes to `failures` AND calls `logFailed` (`:161-163`, console.error `[Archive] FAILED`).
- `:595` uses it for the expected note `recording not closed (crash, kill or quit): ...` on every sweep of a killed session; the smoke harness ends the app by kill.
- Candidate (a), the note should not be a manifest failure: rejected. The manifest must stay unchanged; `InterviewArchive.test.ts:780-782, :842-845` assert it.
- Candidate (b), the wrong log channel: this is the cause.

### 5.2 Requirements
- **R20** `fail(step, reason, { expected: true })` pushes the same `{ step, reason }` to `failures`, so the manifest and the `failures=` count on the `archived` line are unchanged. It logs `console.log('[Archive] note meeting=<id> step=close reason=<reason>')`. Only `:595` uses it.

### 5.3 Failing tests first (`InterviewArchive.test.ts`)
- **V1** The crashed-session sweep (`:760-790`): no `FAILED` error line for step=close; the `[Archive] note ... step=close reason=recording not closed ...` log line is present; `man.failures` unchanged.
- **V2** A db read failure in the same sweep (`:842`) still logs `[Archive] FAILED meeting=A step=db`.
- Update the `:911` comment-assert.

---

## 6. Task breakdown
Commit-sized. TDD: each listed test fails first. Sonnet implements, Opus reviews. Type-check gate on every step: root `tsc` and `tsc -p electron/tsconfig.json` (only the 6 pre-existing errors).

- **B0 Replay harness** (`interviewerTurn.logReplay.ts`). New fields are optional; RP1/RP1b/RP3 are unchanged.
  - Parse:
    - (a) worded interim/final events -> `words`;
    - (b) `speech-started vad=true|false` samples;
    - (c) VAD-off instants from each `turn: gate=N` (dispatch time - N);
    - (d) `[Main] turn: vad on|off` when present;
    - (e) the RAW detection stream: every `dispatch: mark` AND every `dispatch: drop` (all reasons: fragment, smalltalk, late-final, stale-mark, late-echo, `duplicateOf`), with text kept in memory only;
    - (f) per recorded dispatch, the first-visible proxy (`verbal hedge: won by` / `[Main] answer source:` / `[Router] turn=... shown=live` at q_at + live_first_ms).
  - `replayLogEvents(ev, { revive, words, seal, rescue, vadStandIn, engine: 'today'|'perTurn' })`:
    - Detections are re-filtered live, as main does, using the replay's own state: `isFragment` for Live, `isSmallTalk`, `isLateFinalChip` on absorbed finals, `answeredDuplicate` on the replay's own ChipDeduper. A stale-mark from the detector goes to `rescue()`. So BEFORE and AFTER see the same raw stream (I4).
    - **VAD stand-ins** (I5); a run's verdict needs every stand-in:
      - `logged`: on at every `speech-started vad=true`; off at every `speech-started vad=false`, every `utterance-end vad=false`, every gate-derived off (c), and the synthetic stop `gateMs` before each recorded classify (today's).
      - `flap`: real voice from the timeline, on at playedAt and off at playedAt + clip (synthetic clips have no pause > 1.02 s). Outside the clips, in every span from a `speech-started` to the next `utterance-end` (or + 3 s if none), the VAD toggles on 1000 ms / off 500 ms. Gate-derived offs are ignored.
      - `stuck`: on from the first `speech-started` outside any clip until the run ends, never off. Before that, the `flap` real-voice intervals.
      - `turn: vad` lines (d), when present, replace all stand-ins.
    - **Classify oracle** (I4). A classify the recorded run never made takes:
      1. the recorded detector verdict nearest in time within the same roster item's window (classify return or detector `detect returned`);
      2. else the roster label (every interview60 roster item is a question; an `ST*` id is not).

      Every oracle use is counted and printed per run. A run is VOID if oracle verdicts decide more than 3 items.
    - **Answer delivery model** (B1). Each replayed dispatch gets `shownAt = dispatchAt + d`, where d is the recorded first-visible delay of the same roster item (else the run median). An answer is DELIVERED unless superseded within its own turn, or, under `engine: 'today'`, a later dispatch of ANY turn starts before its `shownAt`. Under `perTurn` (R22) only the same turn's supersede aborts.
- **B1** Words-gated voice + VAD inheritance (R1-R4b) + W1-W8.
- **B2** Sealing (R5-R7) + S1-S7.
- **B3** Per-turn generations + renderer cards (R22-R24) + AB1-AB3 + renderer test.
- **B4** `turnFeed` seam + main wiring + startup lines (R25, R1 hook, R4b) + seam tests.
- **B5** Rescue (R10-R12) + RS1-RS5 + fixture + RP3 extension.
- **B6** earSilence tail + worded + env (R13-R14) + D2-1..D2-5; main feeds `earSilence.words()` from the same branch as R1.
- **B7** Hedge trigger 2500 (R15, R19) + H1-H2.
- **B8** Answer cap + delayed status + IPC + renderer (R16-R17) + H3-H6.
- **B9** Archive note (R20) + V1-V2.
- **B10** Replay gate (6.1) -> pass record `passes/<date>-bundle2-replay.md` + INDEX.md, committed with the change it measures.
- **B11 Lab, then build, then smoke.**
  - Add `NATIVELY_TURN_WORDS`, `NATIVELY_TURN_SEAL`, `NATIVELY_TURN_RESCUE`, `NATIVELY_TURN_WORD_GATE_MS`, `NATIVELY_ANSWER_CAP_MS`, `NATIVELY_ANSWER_DELAYED_MS`, `NATIVELY_EAR_SILENCE_K` and `NATIVELY_EAR_SILENCE_TAIL_MS` to the launcher CLEAR list (`gen-launchers-b1.mjs:40-43`). Launchers never set them.
  - `guard-b1.mjs` refuses any of them set, plus `guard-b1-cal.mjs` cases in the style of `check('hedge variable set', …)` (`:87`).
  - The guard trigger becomes 2500.
  - `read-smoke-b1.mjs` S-FLAG gains rows for `turn words: on`, `turn seal: on`, `turn rescue: on` and `answer cap: 30000`, read from the log, plus new rows S-QUIET / S-GLUE / S-TTFT / S-STATUS (6.2), with `--self-test` cases.
  - `NATIVELY_TURN_REVIVE` stays as the launchers set it today (=1). That is unchanged by this bundle; the default-path rescue with revive off is proven by RS1 + the replay's revive-off arm (§7).
  - Build (marker + timestamp check), then the smoke.

### 6.1 REPLAY gate
B10: vitest `electron/services/interviewerTurn.bundle2Replay.test.ts`. Runs come from `NATIVELY_RUNS_DIR` (skipIf absent); fixtures are committed for the windows named below.
- Runs: N, Q1, Q2, R6. Arms: BEFORE (all new flags off, `engine: 'today'`) and AFTER (words + seal + rescue on, `engine: 'perTurn'`). AFTER runs with revive on (as flown) and with revive off (the default path).
- Mapping: each replayed dispatch/supersede -> roster items by time (the turn's finals -> play windows [playedAt, +clip+4 s]).
- Printed per run and arm: dispatches, supersedes, DELIVERED answers, answers covering >1 item, complete-question merges, items with no delivered answer, items with >1 delivered answer, oracle uses.
- **Calibration** (must hold first, else the run is VOID):
  - BEFORE reproduces the recorded mapping. Q1/Q2/R6 exactly (today's replay already matches 48/49/49 dispatches, 0 supersedes).
  - N, under at least one stand-in: >= 12 of the 16 recorded supersedes and >= 10 of the 15 multi-item answers. Today's parser alone gives 46 dispatches / 3 supersedes, so the `logged` stand-in is not faithful for N; the flap/stuck stand-ins exist for this.
- **PASS** (every run, AFTER, both revive arms, EVERY stand-in):
  - complete-question merges = 0: no supersede whose replaced text is a complete question, and no answer covering >= 2 items whose earlier item's own finals form a complete question;
  - no item without a DELIVERED answer that BEFORE delivered; Q1's RH19 delivered once from its own finals;
  - no new item with >1 delivered answer, except the probe pair counted as its two items;
  - each multi-part original (RH06, RH07, RH09, RH17, RH18) in exactly one delivered answer covering >= 0.8 of its script words;
  - N: answers covering >1 item <= 1, and supersedes <= 2, all with non-complete heads;
  - doubles not above BEFORE on Q1/Q2/R6;
  - oracle uses within the VOID bound.
- **Stretched-pause case** (I5; synthetic, built from each multi-part item's recorded finals with the inner sentence pause set to 1.5 s and to 2.5 s, VAD off in the pause, words throughout the speech):
  - RH09 (lead-in, not complete) and RH17/RH18 (statement first): ONE delivered answer covering the item (merge).
  - RH06/RH07 (first part ends in `?`): TWO delivered answers, the first covering part 1 and the second part 2. Both delivered: the head's answer is not aborted.
  - **Calibration:** the same case under `engine: 'today'` must FAIL the "both delivered" check (the head is aborted when part 2 dispatches before part 1 shows). A run where it passes under `today` means the delivery model is broken, and the gate is VOID.
- Golden regressions in the same run: `interviewerTurn.replay.test.ts` (s50a 40 + after9 76: 116/116 once, 0 supersedes, 0 early, long whole) with all flags on.

### 6.2 SMOKE gate
B11: quiet machine, bundle-1 launchers with every new variable UNSET. Read by `read-smoke-b1` plus the new rows.
- **S-FLAG:** the startup lines read `turn words: on`, `turn seal: on`, `turn rescue: on`, `answer cap: 30000 delayed=12000`, `verbal hedge: on trigger=2500ms`, `ear silence k=5 tail=10000`.
- **S-QUIET** (VOID, not FAIL): Deepgram `speech-started` outside the roster clips (+4 s) <= 5 (Q1 0, Q2 1, N 248). Re-run when quiet.
- **S-H PASS:** 0 lost ids, doubles <= 1, 0 unanswered, 0 hard failures.
- **S-CUE PASS:** v5 CLEAN, well-formed >= 90%, 0 over 3x5.
- **S-SL:** 0.
- **D1 PASS.**
- **D2 PASS:** failover judged after <= 5 utterances (expected 5; report seconds, expected about 115-134 s).
- **S-GLUE:** 0 `dispatch: supersede` whose replaced text is a complete question; 0 dispatches covering >= 2 roster items; report `turn: sealed` counts; every turn with an answer start has an answer end `completed` unless superseded or failed (no cross-turn `aborted`).
- **S-TTFT:** report the front-leg first-token p50 (the regime marker) and the report's TTFT p50/p90.
  - Healthy regime (front p50 <= 4.0 s): p90 <= 5.1 s (median of Q2 4.4 / S4 5.1 / R6 6.1).
  - Slow regime (front p50 > 5.0 s): p90 <= 9.0 s (against N 10.4 and Q1 16.3).
  - Report back-leg requests per answer (expected <= 1.0), the won-by split, and the peak count of overlapping answer generations.
- **S-STATUS:** count of `delayed` statuses; count of `no answer in time` failure bubbles, each with a matching un-mark line; 0 answers whose shown text is a placeholder other than those.
- **V16:** after the smoke, the next app start's sweep logs `[Archive] note ... step=close` and no `[Archive] FAILED ... step=close` (archive on).

---

## 7. Residual risks (not covered by the gates)
- **Multi-part split.** A human multi-part question whose first part ends in `?` and is followed by a pause > 1.2 s now gets two cards and two answers (both delivered, R22). The first answer pins only part 1 and the second only part 2, with part 1 in the transcript window. The quiet smoke cannot show it; the stretched-pause replay case pins it. Rollback: `NATIVELY_TURN_SEAL=0`.
- **Human fillers.** The pre-dispatch word gate is measured on TTS speech only.
  - A human filler or voiced hesitation (VAD on, no words: Deepgram nova-3 runs without `filler_words`) longer than 5 s, after a finished-reading partial a detector already marked, dispatches that partial at last-words + 5 s.
  - Today a working VAD holds it until the 8 s fail-safe.
  - On a noisy machine, dispatch comes about 5 s after the last word instead of about 1.2 s (stuck or flapping VAD, W8).
  - Providers without interims keep today's behaviour and today's noise weakness.
- **Speech-like noise.** A TV or a second speaker produces words, and the gate does not help.
- **Lost late tails (M3).** Under a seal, a late tail final whose interim began before the dispatch is absorbed: its words are not in any answer. Today it would merge. Finals trail the stop by at most 1041 ms against the 1.2 s gate + 0.4 s settle.
- **Replay fidelity.** The logs never recorded the energy VAD, so N's verdict rests on three stand-ins, and on interims whose speaker is not logged (mic interims count as interviewer words; the smoke mic is near-silent). Oracle verdicts can decide up to 3 items per run.
- **Rescue is fitted to one item.** It has n = 1 (RH19, five times) and needs a punctuation-less declined text. An interviewer comment that STT leaves unpunctuated, sharing >= 2 topic words with the re-emitted question, within 20 s, would be answered. The classify false negative itself remains.
- **Smoke vs default path.** The smoke runs `NATIVELY_TURN_REVIVE=1` (launchers unchanged); the default path (revive off) rescue is proven by RS1 and the replay only.
- **Concurrent answers (R22)** can overlap requests and history writes, and change the card flow in the renderer, which is new UI. Per-minute rate limits under overlap are not measured before the smoke.
- **Hedge estimates.** Trigger 2500 roughly doubles 3.1-lite requests and shifts wins toward 3.1-lite. The slow-regime gains are estimates from censored data (back latency known for 30 legs, mostly under overload).
- **Status and cap.** The 12 s status and the 30 s cap are untested against a live overload.
- **Archive off.** V16 is not shown with archive off (the line exists only in archive mode).
