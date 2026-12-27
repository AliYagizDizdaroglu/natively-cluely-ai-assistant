# SPEC bundle-2: sealed complete questions + one-at-a-time answer queue, RH19 rescue, ear-failover straddler fix, earlier hedge back + first-token cap, archive crash note

Author: Opus. Revision 2, 2026-11-11.
- Rev 0 is `SPEC-bundle-2.rev0.md`; rev 1 is `SPEC-bundle-2.rev1.md`.
- Reviews answered: `SPEC-bundle-2.review.md` (rev 0) and `SPEC-bundle-2.recheck.md` (rev 1), plus the controller rulings.

## Revision 2 changelog
- **RB1/RI1/RI2:** rev 1's per-turn parallel generations, renderer per-turn cards and turn-tagged hedge lines are REPLACED by an answer QUEUE in main (R22-R24). At most one answer streams at a time, exactly as today.
  - A sealed question dispatched while another turn's answer is in flight (or queued) waits. It starts the moment that answer ends (completed, failed or capped) and never aborts it.
  - A true supersede (a merge into the same incomplete-head turn) still aborts as today. A queued turn that is superseded before it starts is merged and answered once.
  - All of a turn's answer-commit side effects (the `live-question` broadcast etc.) move to its start, so the renderer sees today's strictly sequential stream. No renderer change.
  - Typed/manual questions keep today's behaviour (they abort the current answer and take over); documented in R24.
  - Tests Q1-Q6. The queue latency cost is measured (§1.6).
- **RB2:** the 30 s cap is a FIRST-TOKEN cap. It is disarmed the moment the first visible token is emitted, so it never cuts a streaming answer. The failure text appears only when no token arrived. New test H3c.
- **RI7:** words-gated voice (rev 1 R1-R4b, W1-W8, the 5 s word gate, `NATIVELY_TURN_WORDS`) and the 12 s "delayed" status UI (rev 1 R17, H4-H6) are DEFERRED to §8 "Bundle-3 (deferred)". Their analysis is kept there. N's replay PASS rows are relaxed accordingly.
- **RI4:** worded-only utterance counting and the `NATIVELY_EAR_SILENCE_K` switch are cut. D2 = the straddler fix only (R13 + `NATIVELY_EAR_SILENCE_TAIL_MS` rollback); k stays 5.
- **RI3:** obsolete. The W3 word-injection helper went with the words gate, to §8, where the recheck's fix is recorded.
- **RI5:** the rescue call and the seal log now go through a tested pure seam (`turnFeed.ts`); the queue is a tested pure module (`answerQueue.ts`). The replay harness gets known-answer unit tests (B0-K1..K6).
- **RI6:** the REPLAY is stated as the deciding gate for seal, queue, rescue and D2 (revive OFF and ON). The smoke proves each fix is ACTIVE and that nothing regressed, through new rows:
  - startup `on` lines;
  - `turn: sealed` count;
  - `revived source=whisper-stale` count, with a FAIL rule;
  - median `back started at` 2500 ± 200 ms;
  - queue lines.
- **RI1** (the parts still relevant): when a new generation starts, the engine aborts the previous generation's request at once through its per-generation AbortController (R16b), not at its next token.
- **Rm1:** resolved by the queue (a queued turn's prompt is built when it starts, after the previous answer is in history).
- **Rm2:** specified. A rescued closed turn routes to the pipeline (the arbiter has closed it); a newer open turn with no finals is discarded; one with finals blocks the rescue.
- **Rm3:** the hedge counts are restated from one run: 247 hedges, 238 won, 9 both-failed; the pooled stats use the 232 front-3.5 hedges.
- **Rm4:** new tests for `completeQuestion` edge cases (CQ1) and for a fresh whisper `detected()` on a sealed turn (S6b).
- **Rm5:** moot (deferred).
- **Rm6:** lab scripts are cited by full path.
- Flags now: `NATIVELY_TURN_SEAL`, `NATIVELY_TURN_RESCUE`, `NATIVELY_ANSWER_QUEUE`, `NATIVELY_ANSWER_CAP_MS`, `NATIVELY_EAR_SILENCE_TAIL_MS`. All default ON with a `0` rollback; launchers never set them.

Base: MAIN `fix/coding-style-suffix-all-gemini` @ 26b3f24e. Read-only investigation; no app started, no db opened.

Evidence runs (MAIN `electron/test/golden/interview60.runs/`):

| Id | Folder | Note |
|---|---|---|
| N | `2026-11-11T00-07-51-b1-smoke` | 02:45 TST, noisy machine |
| Q1 | `2026-11-10T15-58-43-b1-smoke` | 18:35, Gemini overload |
| Q2 | `2026-11-09T09-02-01-b1-smoke` | clean |
| R6 | `2026-11-04T12-59-46-b1-final` | |
| S4 | `2026-11-04T10-49-20-b1-smoke` | |

All five play the same 47-item roster, with 20.0 s between a clip's end and the next clip.

Scripts (ids and counts only) are in `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\overnight-1111\b2-scripts\`: `b2-glue2`, `b2-supshown`, `b2-staledecl2`, `b2-d2c`, `b2-d2healthy3`, `b2-hedge`, `b2-answerdur`, `b2-words`, `item-trace`.
- Those needing `./logReplay.cjs` take an esbuild bundle of MAIN's `interviewerTurn.logReplay.ts`.
- Rebuild it beside them with `node_modules\.bin\esbuild electron\services\interviewerTurn.logReplay.ts --bundle --platform=node --format=cjs --outfile=<dir>\logReplay.cjs`.

Out of scope (unchanged): Haiku (stays off), models, prompts, the classify prompt, the renderer.

Flag and constant convention (R-1):
- **Switches** use the `verbalHedgeEnabled` shape (`llm/verbalHedge.ts:24-29`): unset, `''` or `'1'` = on; `'0'` = off; anything else throws at startup.
- **Constants** use the `verbalHedgeTriggerMs` shape: a positive whole number; `'0'` = feature off where stated; junk throws.
- **Startup lines**, next to `main.ts:3755-3758`, must read `on` with the variable unset:
  - `[Main] turn seal: on|off`
  - `[Main] turn rescue: on|off`
  - `[Main] answer queue: on|off`
  - `[Main] answer cap: <ms>|off`
  - `[Router] ear silence k=5 tail=<ms>|off`
- `createInterviewerTurn()`'s factory defaults stay OFF: absent `TurnOptions` fields give today's machine, so the existing `interviewerTurn*.test.ts` keep their semantics. Only main's env reader defaults ON.
- **Smoke launchers** never set the new variables:
  - they add them to the CLEAR list in `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\bundle-1\smoke\gen-launchers-b1.mjs:40-43`;
  - `...\bundle-1\smoke\guard-b1.mjs` refuses any of them that is set;
  - `...\bundle-1\smoke\guard-b1-cal.mjs` gets a calibration case per variable, styled like `check('hedge variable set', …)` at `:87`.

---

## 0. Summary of root causes

| Item | Symptom | Root cause (one line) | Bundle-2 fix |
|---|---|---|---|
| 1 MERGE | N: 16 supersedes, 15 answers covering 2-6 roster items; S-H: 19 ids "lost" | The merge rule joins ANY later final into a dispatched turn, even after a complete question (12 of 16 replaced a complete question; 14 of 16 fired after an answer was on screen). Machine noise kept those turns open, through the energy VAD. | Seal complete questions; merge only an incomplete head; queue answers one at a time. The noise path is deferred to bundle-3 (§8). |
| 2 RH19 | lost in S4 and Q1 | STT loses RH19's `?`, so classify says no and the turn is declined. The detector's positive is worded as the previous answered question (RE09), so it is dropped as `stale-mark` before the turn sees it. Live missed it in S4/Q1. | A stale-positive rescue of the declined turn. |
| 3 D2 | failover judged after 6 utterances in N (bar <= 5) | The utterance straddling the mute was credited with a caption from 14 s BEFORE the mute, through the start-anchored lead window. | The caption must fall in the utterance's last 10 s. |
| 4 TTFT | p90 10.4 / 16.3 s in slow runs | The back leg starts at 5000 ms; 3.5-lite HIGH is never under 2009 ms and its p50 is about 6.5 s in the slow regime; the first-token wait has no bound (max 31.3 s). | Trigger 2500 ms; 30 s first-token cap. |
| 5 V16 | `[ERROR] [Archive] FAILED step=close` for an expected crash note | `fail()` logs every manifest failure through `console.error` "FAILED". | The expected note logs as a normal `[Archive] note` line; the manifest is unchanged. |

---

## 1. MERGE / GLUE: seal complete questions, queue the answers

### 1.1 Symptom and quantification (dispatches mapped to roster items BY TIME)
Method (`b2-glue2.cjs`):
- each recorded `dispatch: answer` or `dispatch: supersede` takes the `finals=N` of the `turn: gate=` line just before it;
- the turn's last N interviewer finals are mapped to the roster item whose play window `[playedAt, playedAt + clip + 4 s]` contains each final;
- "complete question" = `completeQuestion(text)` (R5).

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
- RH19+RE10, then RH19+RE10+RE11
- EF05+RH12+RH13 [C]
- RE12+RE13, then +RH17
- RE14+RH02
- RE17+EF07 [C]
- RH18+RE18 [C], growing to RH18+RE18+RH20+RE19+RE20

Delay of each supersede after its head (`b2-supshown.cjs`), in seconds: +8.1 (probe, nothing shown), +23.8, +5.0 (RH07 part 2, nothing shown), +5.6, +24.1, +28.0, +25.1, +12.5, +42.2, +21.9, +27.7, +23.0, +11.0, +29.7, +21.4, +21.8.
- **14 of 16** had a pipeline first token on screen before they fired.
- Every supersede later than the 8 s continuation window was held open by noise (§8.1).

### 1.2 Candidate causes
1. **Deepgram `speech-started` events extend the turn.** Rejected: `main.ts:1336-1340` feeds them only to `turn.voiceHeard()`, which records `voiceOnsAfterDispatch` for the D2 absorb rule and nothing more.
2. **The energy VAD reports machine sound as voice.** This holds turns open and dispatches fresh turns mid-question (`main.ts:1042` -> `interviewerTurn.ts:247, :250, :218, :224-233, :398`; `open()` ignores a VAD already on, `:183-207`). Evidence is in §8.1. This is a cause, and it is deferred to bundle-3 (ruling RI7).
3. **The merge rule joins any final within the window** (`:285`, `:384-397`), even after a complete question. This is the cause of the glue the user saw:
   - it turned item 2's held-open turns into glued complete questions;
   - it glued the probe pair (two complete questions 8.1 s apart) with no noise involved.
4. **Answers abort each other.** Today any new answer generation aborts the in-flight one (`IntelligenceEngine.ts:299-302, :457, :487-494`). Sealing alone would therefore make the next turn's dispatch abort a sealed head's answer before it shows (the probe pair: head answer not shown at +8.1 s). A cause of the merge being "needed", and the reason for the queue.

### 1.3 Why the fix addresses the cause
- **Sealing (R5-R7)** removes cause 3 for complete questions. A complete question never absorbs a later utterance; the next utterance is its own turn.
- **The queue (R22-R24)** removes cause 4. The next turn waits for the sealed answer to finish; nothing is aborted. Both answers are delivered in order, each in today's sequential card flow. The queued turn's prompt is built when it starts, so it sees the previous question AND its answer.
- **The merge stays where it was built (I2).** A head that is not a complete question (a lead-in, a context sentence, a clause cut by a pause) is superseded in place whether or not its answer shows. This covers the mid-pause protection: the invented lead-in answer is replaced.
- **Long multi-sentence questions** stay whole:
  - every multi-sentence roster item was whole before dispatch in Q1/Q2/R6 (0 supersedes in 146 dispatches);
  - the s50a/after9 replay is 15/15 + 6/6 long whole (`interviewerTurn.replay.test.ts:135-142`).
- **Chosen behaviour:** a multi-part question whose first part ends in `?`, after a pause over 1.2 s, becomes two delivered answers, in order. §6.1 pins this.
- **N under bundle-2:** the 12 complete-head supersedes become sealed separate turns. The 4 incomplete-head merges and the 2 pre-dispatch glues come from noise and stay until bundle-3. The replay rows are relaxed for N (§6.1).

### 1.4 Requirements
Sealing (`NATIVELY_TURN_SEAL`, default on):
- **R5** `completeQuestion(text) = readsFinished(text) && /\?["'”’)\]]*$/.test(text.trim())`, exported next to `readsFinished` (`:82`).
- **R6** A dispatch or supersede whose text is a complete question seals its turn at that moment (`sealedAt`). The seam logs `[Main] turn: sealed turn=<id>`. A turn whose dispatched text is NOT a complete question merges later finals and supersedes in place, exactly as today (`:384-397`, `main.ts:1086-1112`), whether or not its answer is showing.
- **R7** New evidence on a sealed turn starts a fresh turn. In `final()`, `liveClaim()` and a fresh `detected()` (no `forTurn`), after `reopenIfStale`:
  - close the sealed turn with `closedAt = sealedAt`, snapshotting `voiceAfterDispatch` over (dispatch, now] (keeps G8);
  - run the D2 absorb check (`:276-280`);
  - open a fresh turn.

  Exception: a `liveClaim` or `detected` text that `sameAnchor()`s the sealed text is a re-announcement and opens nothing.

  M3: a late tail final whose interim began before the dispatch is absorbed rather than merged (S5, §7).

The answer queue (`NATIVELY_ANSWER_QUEUE`, default on; it is the companion of the seal):
- **R22 Pure module `electron/services/answerQueue.ts`**, used by main's `dispatchDetection` answer branch (`main.ts:2289-2298`).
  - State: `inFlight: { turnId, supersedesPending } | null` and a FIFO of `{ turnId, start: () => void }`.
  - `submit(turnId, start)` starts at once when idle, else queues and logs `[Main] answer queue: wait turn=<id> behind=<inFlight id>`.
  - `supersede(turnId, start)`:
    - for the in-flight turn: today's path (run now; the engine aborts the old generation) and `supersedesPending++`;
    - for a QUEUED turn: replace that entry's `start` (merged input; answered once) and log `answer queue: merged turn=<id>`;
    - for an unknown turn: `submit`.
  - `ended(turnId, kind)` comes from `suggested_answer_end` (`main.ts:2733`):
    - for the in-flight turn with `kind === 'aborted'` and `supersedesPending > 0`: decrement and keep it in flight (its replacement is running);
    - otherwise: release, start the next entry, and log `answer queue: start turn=<id> waitedMs=<n>`.
  - `clear()` runs in `resetTurn()` (`main.ts:1150`), on meeting end (`:2574`) and on Live mode off (`:2162`). Queued entries are dropped with `answer queue: dropped turn=<id> reason=reset`.
- **R23 What moves into `start`.** Every answer-commit side effect moves out of the answer branch (`main.ts:2290-2298`) into the queued `start`:
  - the `live-question` broadcast;
  - `turn.answered(turnId)`;
  - `liveRouter.noteAnswered()`;
  - `routerWiring.answered(turnId)`;
  - `answerOutcome.dispatched`;
  - `answerDetection(d)`.

  `turnDedupId` and `chipDeduper.markAnswered` stay at submit, so a duplicate is still dropped while its turn waits. The supersede branch (`main.ts:1098-1111`) goes through `answerQueue.supersede`. Result: the renderer receives question, answer, question, answer strictly in sequence, as today.
- **R24 Typed and manual questions** (ipcHandlers' `runWhatShouldISay` without a turnId) keep today's behaviour: they abort the in-flight answer and take over.
  - The aborted hands-free turn ends `aborted` with no supersede pending, so the queue releases it.
  - The next queued turn then starts, and per today's engine it aborts the typed answer ("latest wins", unchanged).
  - Today, too, a typed question while hands-free answers stream is overtaken by the next dispatch. Documented in §7.
- **R16b Immediate abort** (`IntelligenceEngine.ts:457`): each generation gets an `AbortController`. When a new generation starts (any caller), the previous generation's controller is aborted at once, stopping its requests and hedge legs. Today they stay alive until the old stream's next token (`:487-494`). The token check is unchanged.

### 1.5 Queue cost (measured, `b2-answerdur.cjs`: `[Router] dispatch` -> `answer end kind=completed`)

| Regime | Runs | dispatch -> end p50 / p90 / max | answer remaining 8 s after dispatch, p50 / p90 |
|---|---|---|---|
| Healthy | Q2 / R6 / S4 | 3.7-3.9 s / 4.5-6.2 s / 6.4-10.9 s | 0 / 0 |
| Slow | N / Q1 | 8.5 s / 11.0-15.4 s / 18.3-36.6 s | 0.5 s / 3.0-7.4 s |

Pooled (218 answers): p50 4.2 s, p90 9.9 s; 2 answers were still running 20 s after dispatch.

A question that follows its predecessor by 8 s therefore waits about 0 s in the healthy regime and 0.5 s (p50) to 7.4 s (p90) in the slow regime.

### 1.6 Failing tests first
`electron/services/interviewerTurn.bundle2.test.ts`, with options `TurnOptions { seal: true }`:
- **S1 A complete head seals.** "What is a pod?" is dispatched; "and how does it differ from a deployment?" arrives 2.5 s later. Result: no supersede, a fresh turn, its own dispatch.
  - Under seal=on this flips `interviewerTurn.test.ts:336-345, :347-361, :411-417, :428-443`.
  - Those tests keep passing unchanged under the factory default (off); new copies assert the seal outcome.
- **S2 An incomplete head merges.** A lead-in "Let's do a design question." (dispatched by the unfinished hold) plus the body 2.5 s later gives `supersede` with both.
- **S3 An incomplete head merges after its answer showed.** As S2, with the body at +6 s: still `supersede`, replaced in place.
- **S5 Tail absorb on a sealed turn.**
  - A late final with onset < sealedAt and no voice-on after dispatch is absorbed, and its words appear in no dispatch (M3, documented loss).
  - With a voice-on after the dispatch, it opens a fresh turn (G8).
- **S6 Live re-announcement.** A Live claim that `sameAnchor()`s the sealed text opens nothing; a different Live claim opens a fresh turn carrying it.
- **S6b Fresh whisper positive (Rm4).** A whisper `detected()` with new text on a sealed turn opens a fresh, detected turn. One that `sameAnchor()`s the sealed text opens nothing.
- **S7 Probe pair.** Two complete questions 8.1 s apart give two dispatches and 0 supersedes.
- **CQ1 `completeQuestion` (Rm4).**
  - Ends `?"` or `?)`: true.
  - `?` mid-text with a final `.`: false.
  - A 3-word fragment ending in `?` that fails `readsFinished`: false.
  - Trailing comma: false.

`electron/services/answerQueue.test.ts`:
- **Q1 Order.** Two sealed turns back to back: turn 2's `start` runs only after `ended(1,'completed')`, and the order is 1 then 2. Same with `ended(1,'failed')` (including the cap failure).
- **Q2 In-flight supersede.** A supersede of the in-flight turn runs at once; its `aborted` end keeps the turn in flight; the replacement's end releases the queue.
- **Q3 Queued supersede.** A supersede of a QUEUED turn replaces its start. It runs exactly once, with the merged input; the original start never runs.
- **Q4 Clear.** `clear()` drops the queued entries (none of them ever starts) and resets `inFlight`.
- **Q5 Typed takeover.** An `aborted` end with no supersede pending releases the queue and starts the next turn.
- **Q6 Ignored ends.** An `ended` for a turn neither in flight nor queued changes nothing.

Main wiring, through `turnFeed`/main seam tests (in the style of `turnDispatch.test.ts`):
- a queued turn's `live-question` broadcast, `turn.answered` and `routerWiring.answered` happen at its start, not at its submit;
- `markAnswered` happens at submit.

Engine:
- **AB1 (R16b).** Generation 1 is waiting for its first token when generation 2 starts: generation 1's AbortController fires at once (its fake legs see their stop signal), not at its next token.
- **AB2.** `reset()` still breaks every stream (today's behaviour).

Regressions (green under the flags on AND under factory off):
- `interviewerTurn.replay.test.ts` (116/116 answered once, 0 supersedes, 0 early, long whole);
- `.lateFinal`, `.followUpLate`, `.revive`, `.reviveReplay` (RP1/RP1b/RP3);
- `turnDispatch.test.ts`;
- `IntelligenceEngine.turnEvents.test.ts`.

---

## 2. RH19 LOST: the rescue (`NATIVELY_TURN_RESCUE`, default on, independent of `NATIVELY_TURN_REVIVE`)

### 2.1 Symptom and evidence (`item-trace.cjs`, `b2-staledecl2.cjs`)
Q1 (18:35). RH19 was played at 15:49:06.94; times below are from playedAt.

| Time | Event |
|---|---|
| +1.61 s | First final (2 words). |
| +3.56 s | Detector positive with RE09's text (q.len 64 = RE09 exactly, overlap 1.00). Main drops it `stale-mark`. |
| +7.41 s | The rest of the question arrives; the trailing `?` is lost and the text ends with a comma. |
| +8.09 s | `turn: classify finals=2`. |
| +8.41 s | `detected=false`, then `turn: declined finals=2 turn=26`. |
| +9.91 s | RE09-worded positive again, dropped `stale-mark`. No Live claim. |
| +16.42 s | `turn: close reason=not-a-question`. RH19 is lost. |

Every revive-era run (6 runs):
- 12 declines. 5 stale-mark drops landed while a turn was declined, and **all 5 are RH19**: 4 shared topic words each, with the declined text's last final ending in `,`.
- The other 7 declines are RH10 once (ends `,`, no stale drop) and RE14 six times (ends `.`, revived by Live).
- RH19 was revived by Live in R6 (0.82) and Q2 (0.90), and lost in S4 and Q1.
- In N, RE09 was never dispatched (noise), so RH19 was glued instead.

### 2.2 Candidate causes
1. **The F3 stale-mark guard** (`ChipDeduper.ts:224-237`, `main.ts:2219-2223`) drops the declined turn's only whisper positive. It works as designed on its text, but the positive was triggered by RH19's new finals.
2. **Classify false negative** on the comma-ended text (3 of 3). Out of scope (prompt).
3. **Live missed RH19.** Not fixable here.
4. **Revive could not use the dropped text anyway:** 4/9 < 0.5, because frame words count (`interviewerTurn.ts:73-75, :332-334`).

**Cause:** 1 + 4. **Fix:** a narrowly gated rescue.

### 2.3 Requirements
- **R10 Machine method** `rescue(at, text): DetectedOutcome | void`. It acts on the most recent DECLINED turn:
  - revive on: the open parked turn;
  - revive off: the turn last closed `not-a-question`, kept as `lastDeclined = { id, finals, verdictAt }`.

  It revives iff ALL hold:
  - (a) It is called only for a whisper QuestionDetector positive (detected=true) that main dropped with reason `stale-mark` (enforced by the seam, R11).
  - (b) `at - verdictAt <= 20_000`.
  - (c) `shared >= 2`, where `shared = |topic(text) ∩ topic(declined turn's joined finals)|`. `topic()` = contentWords (`:76`) minus ChipDeduper's `FRAME_WORDS` (`ChipDeduper.ts:139`, exported).
  - (d) The declined turn's last final does not end in `.` or `!` (after closing quotes or brackets).

  Effect:
  - **Revive on:** the revive branch (`:328-337`) plus `t.detected = true; t.detectedAt = at` (`:352-353`, M4).
  - **Revive off (Rm2):** if the open turn has no finals, it is discarded silently; if it has finals, no rescue. Then `lastDeclined` is reopened as the open turn with its finals, `detected = true`. The router arbiter has already closed that id, so the turn routes to the pipeline (stated, acceptable).
  - Outcome `revived`. The turn dispatches its OWN finals at the gate.
- **R11 Seam** `turnFeed.staleDrop(d, rescueOn)`, called from `main.ts:2219-2223` when `dup.reason === 'stale-mark'`. It calls `turn.rescue(now, d.question)` only for `d.source === 'whisper'`. On `revived` it logs `[Main] turn: revived source=whisper-stale shared=<n> turn=<id>` and returns `tick: true`; main calls `turnTick()`. The drop line is still logged.
- **R12** Live `late-echo` drops, other drop reasons and non-declined turns are untouched.

### 2.4 Failing tests first
- **RS1** Fixture `electron/test/golden/fixtures/turn-rescue-RH19.json`, Q1 RH19's window extracted after B0.
  - Rescue on: exactly 1 dispatch, from the turn's own 2 finals; outcomes `['declined','revived']`; within 3.0 s of the second stale drop. This must hold with revive on AND revive off.
  - Rescue off: 0 dispatches.
- **RS2 F3 statements** (from the `ChipDeduper.staleMark.test.ts` cases):
  - answered "Why that one?" + a declined statement with a re-emission (shared 0): no revive;
  - "Do you have any questions for us?" + a declined thank-you (shared 1): no revive.
- **RS3** A stale positive at the verdict + 20.5 s: no revive.
- **RS4** No declined turn, a dispatched or undetected turn, or a revive-off case where a newer turn has finals: nothing happens. A newer turn without finals is discarded and the rescue happens.
- **RS5 On-topic comment.** The previous question was about caching; a declined comment ending in `.` shares 3 topic words; a stale re-emission arrives: no revive. Variant: the same comment unpunctuated revives. This documents exactly where the rule stops.
- **Seam** (`turnFeed.test.ts`):
  - a Live stale-mark or a whisper `late-echo` never calls rescue;
  - flag off never calls it;
  - `revived` writes the line and returns `tick: true`.
- **Regression:** RP3 (`interviewerTurn.reviveReplay.test.ts:49-74`) is extended so that `revived source=whisper-stale` appears only on RH19 items across all runs since 2026-10-12, with revive on and with revive off.

---

## 3. D2: the straddler (k stays 5)

### 3.1 Evidence (`b2-d2c.cjs`; failover in seconds after `[Drill] ear-mute`)

| Run | failover | utterances judged (reader) | first utterances after T (s, relative to T) |
|---|---|---|---|
| N | +138.1 | 6 | -12.8..8.2 (21 s), 9.8..39.1, 40.1..59.2, 63.4..82.5, 87.4..104.6, 107.6..127.8 |
| Q1 | +123.1 | 5 | 4.6..12.2, ... |
| Q2 | +127.6 | 5 | 15.0..19.7, ... |
| S4 | +134.6 | 5 | 15.9..23.8, ... |

In N, the first utterance started 12.8 s before the mute. Its window `[start - 2 s, end + 10 s]` contains the last pre-mute caption (-14.1 s), so it was credited.

### 3.2 Candidate causes
1. **The straddler is credited through the start-anchored lead** (`earSilence.ts:69`). This is the bar failure, N only.
2. **k = 5 at the roster's ~23 s pace** gives 123-135 s by construction. Time is not the bar; ruling: k stays 5.
3. **Grace 10 s.** Adds time, not utterances.

**Cause:** 1.

### 3.3 Requirements
- **R13** A caption credits an utterance only if it lies in `[max(s - leadMs, u - tailMs), u + graceMs]`.
  - `EAR_SILENCE_TAIL_MS = 10_000`, env `NATIVELY_EAR_SILENCE_TAIL_MS` (`0` = today's window).
  - `EAR_SILENCE_K` stays 5 (no switch).
  - Tail 15 s gives identical histograms.
- **Provenance** (`b2-d2healthy2.cjs`: 42 runs, outside drill windows, before any failover):
  - tail10 healthy histogram: 0:20, 1:14, 2:2, 3:4;
  - healthy max 3 (s50f, s50j, 10-01 cuesmoke, h40d);
  - both real deaf episodes (7, 10) still fire.
- **Drills** with tail10 + k5: N +115 s after 5, Q1 +123 s after 5, Q2 +127 s after 5, S4 +134 s after 5.

### 3.4 Failing tests first (`earSilence.test.ts`)
- **D2-1** A straddler (s = T-12.8 s, u = T+8.2 s) with a caption at T-14.1 s is uncaptioned (today: captioned). A caption at u-9 s is captioned.
- **D2-2** The lead-edge case (`:41`) is unchanged for short utterances.
- **D2-3** `NATIVELY_EAR_SILENCE_TAIL_MS=0` reproduces today's verdicts on D2-1's timeline; a junk value throws.
- **D2-4** Healthy replay over `NATIVELY_RUNS_DIR` (skipIf absent): no run reaches 5 outside a drill window except the two known episodes; each drill is judged after <= 5.
- The existing "4 uncaptioned -> null; the 5th -> silent" (`:24`) is kept.

---

## 4. TTFT: earlier back leg + a first-token cap

### 4.1 Evidence
One run of `b2-hedge.cjs` over N, Q1, Q2, R6, S4: 247 hedges, 238 won, 9 both-failed. The pooled statistics use the 232 hedges with front 3.5-lite at trigger 5000.

| Run | hedges | front won < 5 s | front won after 5 s | back won | won-by p50 / p90 / max (ms) | > 12 s | > 30 s | both failed |
|---|---|---|---|---|---|---|---|---|
| N | 48 | 10 | 19 | 16 | 7228 / 9934 / 12458 | 1 | 0 | 2 |
| Q1 | 53 | 11 | 17 | 13 | 7534 / 14799 / 31311 | 6 | 1 | 7 |
| Q2 | 49 | 48 | 1 | 0 | 2977 / 3833 / 5794 | 0 | 0 | 0 |
| R6 | 49 | 43 | 3 | 3 | 3229 / 5627 / 10736 | 0 | 0 | 0 |
| S4 | 48 | 46 | 0 | 2 | 3177 / 4238 / 8688 | 0 | 0 | 0 |

- **Front first token:** 198 known, **min 2009 ms**, p50 3457, p90 7699; 92% > 2500 ms.
  - Healthy (Q2/R6/S4): p50 3117, p90 4144.
  - Slow (N/Q1): p50 6465 (censored: the true values are higher).
- **Back, from its own start:** 30 known, p50 3454, p90 5723.
- **Report TTFT p90:** Q2 4.4 s, S4 5.1 s, R6 6.1 s, N 10.4 s, Q1 16.3 s.

### 4.2 Candidate causes
1. **The trigger is too late for the slow regime.** Main cause.
2. **The HIGH front is slow.** Out of scope.
3. **The first-token wait has no bound.**

### 4.3 Requirements
- **R15** `DEFAULT_HEDGE_TRIGGER_MS = 2500` (`llm/verbalHedge.ts:20`). `NATIVELY_VERBAL_HEDGE_TRIGGER_MS` is the rollback.

  Estimated first token = min(front, trigger + back), with censored fronts treated as never arriving:

  | Trigger | pooled p50 / p90 (ms) | healthy p50 / p90 | slow p50 / p90 | back requests (pooled; healthy / slow) |
  |---|---|---|---|---|
  | 5000 | 3601 / 8346 | 3146 / 4455 | 7423 / 9717 | 32%; 6% / 76% |
  | 2500 | 3601 / 6102 | 3146 / 4265 | 5705 / 7217 | 92%; 87% / 100% |
  | 0 | 2904 / 3687 | — | — | 100% |

  Why 2500 and not 0 (M1): at 2500, 3.5-lite HIGH still answers whenever it beats 2.5 s plus the back leg's start, which covers most healthy answers. The healthy-regime quality mix stays on the front. At 0, 3.1-lite LOW would win most answers, which is a model-mix change out of scope.
- **R16 First-token cap per ANSWER (RB2, M2).**
  - The engine arms `ANSWER_CAP_MS = 30_000` (env `NATIVELY_ANSWER_CAP_MS`, `0` = no cap) on the generation's AbortController (R16b) at generation start (`IntelligenceEngine.ts:457`).
  - It is **disarmed at the first emitted `suggested_answer_token`** (`:506`/`:514`), and cleared in `finally` (`:560-564`) and on abort. A streaming answer is never cut.
  - The signal is passed down `generateStream` -> `streamVerbalWithGeminiFlash` -> `streamGeminiWithStallFallback` / `streamGeminiWithHedge` / the redirect round, so it bounds redirects too.
  - In the hedge (`LLMHelper.ts:3617-3651`):
    - race the front-or-trigger race (`:3620`) and the winner promise (`:3632-3635`) against the abort. The cap must win before the legs' abort rejections settle the `winner === null` branch (`:3636-3641`), which would otherwise throw the leg error and redirect;
    - on abort, `stop.abort()` every leg and throw `AnswerTimeoutError` (new, exported);
    - remove the listener on a win.
  - The stall race and the Gemma path check the signal the same way.
  - `WhatToAnswerLLM.withVerbalFallback` (`:79-80`) rethrows `AnswerTimeoutError` and does not redirect.
  - The outer catch (`:471-482`) yields the existing failure form `${NO_ANSWER_SENTINEL}no answer in time (30 s) — ask again]` for that error only.
  - No token preceded it, so `fullAnswer` starts with the sentinel. That makes it a `placeholderFailure` (`IntelligenceEngine.ts:527-533`): end kind `failed`, main un-marks the question (`main.ts:2733-2741`), and the queue releases (R22). A re-ask is answered.
  - Provenance: 1 of 238 won-by lines exceeded 30 s (Q1, 31.3 s).
- **R18 Quota** (free tier: 500 requests per model per day for each lite model).
  - Per 47-question smoke: 3.5-lite about 49; 3.1-lite rises from about 3-16 (healthy) or about 37 (slow) to about 43-49.
  - A smoke plus a flight in one day is about 145 per model, about 3x headroom.
  - The queue removes answer overlap, so the per-minute rate is as today.
  - Not checked: other 3.1-lite callers (2 warmups per launch).
  - The model mix shifts toward 3.1-lite wins in the slow regime (h40a quality bands tie: 39-41 vs 37-42).
- **R19 Lab and test pins.**
  - `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\bundle-1\smoke\guard-b1.mjs:126` (HEDGE_LINE) and `:130-133` (the literal 5000 in both the check and its message) -> 2500.
  - `...\bundle-1\smoke\guard-b1-cal.mjs` / `guard-b1-cal.txt` expected outputs that pin the line.
  - `MAIN\electron\test\golden\passes\router-default\guard-rd.mjs:167`, if reused.
  - `interview60.pass-record.test.ts:231` -> `on trigger=2500ms`.

### 4.4 Failing tests first
- **H1** `verbalHedge.test.ts:47`: the default is 2500 and the startup line reads `on trigger=2500ms`.
- **H2** Fake legs (the `WhatToAnswerLLM.hedgeCues` / `hedgeRedirect` rig): the front is silent and the back's first token comes at trigger + 1000. The back wins at about 3500 ms, logging `back started at ~2500ms reason=trigger`.
- **H3** Both legs silent: at 30 000 ms from generation start, both stop signals fire. There is no `(fallback)` redirect line. The only token is the `[No answer — no answer in time (30 s) — ask again]` sentinel, the end is `failed`, and main un-marks the question. Calibration: with `NATIVELY_ANSWER_CAP_MS=0` the same timeline still waits at 60 s of fake time.
- **H3b** Both legs fail with 503 at 29 s and a redirect follows: the cap still fires at 30 s from generation start.
- **H3c (RB2)** First token at 5 s, the stream still yielding at 35 s: not cut, end `completed`, no sentinel, the full text intact.

---

## 5. V16: crash note logged as FAILED

### 5.1 Evidence and cause
- `InterviewArchive.ts:516` `fail()` pushes to `failures` AND calls `logFailed` (`:161-163`, console.error `[Archive] FAILED`).
- `:595` calls it for the expected `recording not closed (crash, kill or quit): ...` on every sweep of a killed session.

Candidates:
- (a) The note is not a failure. Rejected: the manifest must stay unchanged (`InterviewArchive.test.ts:780-782, :842-845`).
- (b) The log channel is wrong. This is the cause.

### 5.2 Requirements
- **R20** `fail(step, reason, { expected: true })` pushes the same entry (manifest and the `failures=` count unchanged) and logs `console.log('[Archive] note meeting=<id> step=close reason=<reason>')`. Only `:595` uses it.

### 5.3 Failing tests first (`InterviewArchive.test.ts`)
- **V1** The crashed-session sweep (`:760-790`): no `FAILED` error for step=close; the `[Archive] note ... step=close` log line is present; `man.failures` is unchanged.
- **V2** A db read failure (`:842`) still logs `[Archive] FAILED meeting=A step=db`.
- Update the comment-assert at `:911`.

---

## 6. Task breakdown
Commit-sized; each listed test fails first. Sonnet implements, Opus reviews. Type-check gate per step: root `tsc` and `tsc -p electron/tsconfig.json` (the 6 pre-existing errors only).

### B0 Replay harness (`interviewerTurn.logReplay.ts`)
New fields are optional, so RP1/RP1b/RP3 are unchanged.

Parse:
- (a) `speech-started vad=true|false` samples;
- (b) VAD-off instants from each `turn: gate=N` (dispatch time - N);
- (c) the RAW detection stream: every `dispatch: mark` AND every `dispatch: drop` (fragment, smalltalk, late-final, stale-mark, late-echo, `duplicateOf`), with text kept in memory only;
- (d) per recorded dispatch, the first-visible proxy (`verbal hedge: won by` / `[Main] answer source:` / `[Router] turn=... shown=live` at q_at + live_first_ms) and the answer duration (dispatch -> `answer end`).

`replayLogEvents(ev, { revive, seal, rescue, vadStandIn, engine: 'today'|'queue' })`:
- **Re-filtering.** Detections are re-filtered live as main does: `isFragment` for Live, `isSmallTalk`, `isLateFinalChip` on absorbed finals, `answeredDuplicate` on the replay's own ChipDeduper. A whisper stale-mark goes to `rescue()`.
- **VAD stand-ins** (needed for N; a verdict holds only under every stand-in):
  - `logged`: on at `speech-started vad=true`; off at `speech-started vad=false`, at `utterance-end vad=false`, at the gate-derived offs, and at the synthetic stop `gateMs` before each recorded classify.
  - `flap`: real voice from the timeline (on at playedAt, off at playedAt + clip). Outside the clips, in every span from a `speech-started` to the next `utterance-end` (or + 3 s), toggle on 1000 ms / off 500 ms.
  - `stuck`: on from the first `speech-started` outside any clip to run end; before that, `flap`'s real-voice intervals.
- **Classify oracle.** A classify the recorded run never made gets the recorded detector verdict nearest in time within the same roster item's window; failing that, the roster label (interview60 roster items are questions; an `ST*` id is not). Uses are counted per run, and the run is VOID if oracle verdicts decide more than 3 items.
- **Delivery model.**
  - `today`: answer i starts at its dispatch and is aborted if any later dispatch starts before its `shownAt = dispatch + recorded first-visible delay of the same item` (run median if none).
  - `queue`: answer i starts at `max(dispatch_i, end_{i-1})` and ends at start + the recorded duration of the same item (run median if none). It is never aborted across turns.
  - Both arms: a same-turn supersede replaces.
  - An item is DELIVERED if an answer covering it is not aborted.

**B0 known-answer tests** (`interviewerTurn.logReplay.b2.test.ts`, rule 8):
- **K1** The parser reads a 30-line synthetic log (one of each line type) into exactly the pinned events.
- **K2** The gate-derived off equals the dispatch time - N.
- **K3** `flap` on a 10 s span starting at t yields on at t, t+1500, …, and off at t+1000, t+2500, … (pinned list).
- **K4** `stuck` turns on at the first out-of-clip `speech-started` and never off.
- **K5** Delivery: under `today`, a dispatch is aborted exactly when a later dispatch starts before its `shownAt` (both sides of the edge, ±1 ms). Under `queue`, the same pair gives two delivered answers, the second starting at the first's end.
- **K6** Oracle: an unrecorded classify uses the nearest recorded verdict in its item window, then the roster label; the counter increments once per use.

### Build tasks
| Task | Content | Tests |
|---|---|---|
| B1 | Seal (R5-R7) | S1-S7, S6b, CQ1 |
| B2 | Answer queue (R22-R24) + main wiring | Q1-Q6, main seam tests |
| B3 | Engine per-generation AbortController (R16b) | AB1-AB2 |
| B4 | `turnFeed` seam (sealed log, `staleDrop`, startup lines) + rescue (R10-R12) + fixture + RP3 extension | RS1-RS5, seam tests |
| B5 | earSilence tail + env (R13) | D2-1..D2-4 |
| B6 | Hedge trigger 2500 (R15, R19) | H1-H2 |
| B7 | First-token cap (R16) | H3, H3b, H3c |
| B8 | Archive note (R20) | V1-V2 |

- **B9** Run the replay gate (§6.1). Write the pass record `MAIN\electron\test\golden\passes\<date>-bundle2-replay.md` + INDEX.md, and commit it with the change it measures.
- **B10** Lab work, then build, then smoke:
  - In `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\bundle-1\smoke\`, extend the CLEAR list, the guard and the cal cases (convention block above), and set the guard trigger to 2500.
  - `read-smoke-b1.mjs` gains S-FLAG rows plus S-QUIET, S-SEAL, S-RESCUE, S-HEDGE, S-QUEUE, S-GLUE and S-TTFT (§6.2), with `--self-test` cases.
  - `NATIVELY_TURN_REVIVE` stays as the launchers set it today (=1).
  - Build, checking the marker and timestamp; then run the smoke.

### 6.1 REPLAY gate: the deciding gate
B9: vitest `electron/services/interviewerTurn.bundle2Replay.test.ts`, reading `NATIVELY_RUNS_DIR` (skipIf absent), with committed fixtures for the windows below.

Setup:
- **Runs:** N, Q1, Q2, R6.
- **Arms:** BEFORE (new flags off, `engine: 'today'`) and AFTER (seal + rescue + queue, `engine: 'queue'`). AFTER is run twice: revive ON (as flown) and revive OFF (the default path).
- **Mapping:** each dispatch or supersede is mapped to roster items by time.
- **Printed per run and arm:** dispatches, supersedes, DELIVERED answers, answers covering >1 item, complete-question merges, items with no delivered answer, items with >1 delivered answer, queue waits (count, p50/max ms), oracle uses.

**Calibration** (must hold first, else the run is VOID):
- BEFORE reproduces the recorded mapping exactly on Q1/Q2/R6 (48/49/49 dispatches, 0 supersedes).
- On N, under at least one stand-in, BEFORE reproduces >= 12 of the 16 recorded supersedes and >= 10 of the 15 multi-item answers. The `logged` stand-in alone gives 46/3, which is why the other stand-ins exist.

**PASS** (AFTER, both revive arms, every stand-in):
- complete-question merges = 0 on every run;
- no item without a delivered answer that BEFORE delivered;
- Q1's RH19 is delivered once, from its own finals, in BOTH revive arms;
- no new item with >1 delivered answer (the probe pair counts as its two items);
- each multi-part original (RH06, RH07, RH09, RH17, RH18) is in exactly one delivered answer covering >= 0.8 of its script words on Q1/Q2/R6;
- doubles are not above BEFORE on Q1/Q2/R6;
- N: supersedes <= 4, all with incomplete heads (the noise merges deferred to bundle-3);
- oracle uses are within the VOID bound;
- queue waits are reported.

**Stretched-pause case** (synthetic). Build each multi-part item from its recorded finals with the inner sentence pause set to 1.5 s and to 2.5 s (VAD off in the pause):
- RH09 (lead-in) and RH17/RH18 (statement first): ONE delivered answer.
- RH06/RH07 (first part ends in `?`): TWO delivered answers, in order, the second starting after the first ends.
- Calibration: under `engine: 'today'` the "both delivered" check must FAIL for RH06/RH07, because the head is aborted before it shows when the delays are recorded slow-regime ones. If it passes under `today` with slow-regime delays, the delivery model is broken and the gate is VOID.

**Golden regressions** in the same run: `interviewerTurn.replay.test.ts` (s50a 40 + after9 76: 116/116 once, 0 supersedes, 0 early, long whole), with all flags on.

### 6.2 SMOKE gate: proves the fixes are active and nothing regressed
B10. Quiet machine; bundle-1 launchers with every new variable UNSET.

On a quiet machine the smoke cannot discriminate seal, rescue or D2 (Q1/Q2/R6 pass those rows without the fixes), so those rows prove activity, not effect. The replay decides.

| Row | Requirement |
|---|---|
| S-FLAG | Startup lines `turn seal: on`, `turn rescue: on`, `answer queue: on`, `answer cap: 30000`, `verbal hedge: on trigger=2500ms`, `ear silence k=5 tail=10000`. |
| S-QUIET | VOID (not FAIL) if Deepgram `speech-started` outside the roster clips (+4 s) > 5 (Q1 0, Q2 1, N 248). |
| S-SEAL | `turn: sealed` count >= 1 (every complete-question dispatch seals; expected about 40) and 0 supersedes whose replaced text is a complete question. |
| S-RESCUE | Report the `revived source=whisper-stale` count. FAIL if a qualifying stale drop (whisper, declined turn, within 20 s, shared >= 2, unterminated) occurred and its item was answered only by a Live revive or not at all. |
| S-HEDGE | Median `back started at` in 2500 ± 200 ms over `reason=trigger` lines. Report back requests per answer (expected <= 1.0) and the won-by split. |
| S-QUEUE | Report the wait/start/merged/dropped lines. Every `wait` has a matching `start`. 0 answer ends `aborted` without a supersede or a typed question behind them. |
| S-GLUE | 0 dispatches covering >= 2 roster items. |
| S-H | PASS: 0 lost ids, doubles <= 1, 0 unanswered, 0 hard failures. |
| S-CUE | PASS. |
| S-SL | 0. |
| D1 | PASS. |
| D2 | PASS: <= 5 utterances; report seconds (expected about 115-134 s). |
| S-TTFT | Report the front first-token p50 (the regime marker) and the report's TTFT p50/p90. Healthy (front p50 <= 4.0 s): p90 <= 5.1 s. Slow (front p50 > 5.0 s): p90 <= 9.0 s (against N 10.4 and Q1 16.3). Count `no answer in time` bubbles (each with an un-mark line). |
| V16 | The next app start's sweep logs `[Archive] note ... step=close` and no `FAILED ... step=close` (archive on). |

---

## 7. Residual risks (not covered by the gates)
- **Split multi-part questions.** A human multi-part question whose first part ends in `?` and is followed by a pause > 1.2 s gets two answers in sequence. Part 2's answer waits for part 1's: about 0 s healthy, 0.5 s p50 / 7.4 s p90 slow, measured 8 s after dispatch. Each answer pins only its own part; part 2 sees part 1 and its answer in context. Rollback: `NATIVELY_TURN_SEAL=0`.
- **Queue latency in general.** A second sealed question asked while an answer is in flight waits for it (table in §1.5; worst seen 36.6 s total for one Q1 answer, bounded on the first-token side by the 30 s cap).
- **Typed questions during hands-free answers** keep today's "latest wins": a queued turn starting later aborts the typed answer.
- **Queued turns probably show the pipeline answer.** Their arbiter dispatch (`routerWiring.answered`) moves to the start (R23), so a Live answer that arrived earlier may miss pairing. Unmeasured.
- **Noise.** It still holds turns open for incomplete heads and before dispatch (N: 4 merges and 2 pre-dispatch glues), and fresh turns still dispatch mid-question under a stuck VAD. Deferred to bundle-3 (§8).
- **Late tails (M3).** Under a seal, a late tail final whose interim began before the dispatch is absorbed: its words are in no answer. Finals trail the stop by at most 1041 ms, against the 1.2 s gate + 0.4 s settle.
- **The rescue is fitted to n = 1** (RH19, five times). An unpunctuated on-topic interviewer comment sharing >= 2 topic words with a re-emitted question within 20 s would be answered. The classify false negative remains.
- **Revive defaults OFF in the app; the smoke flies revive=1.** The revive-off rescue path is proven by RS1 and the replay only. With revive off, RE14's earlier revives (by Live) would not happen either; that is a pre-existing default-config gap, not touched here.
- **Replay fidelity.** The energy VAD was never logged, so N rests on three stand-ins; oracle verdicts can decide up to 3 items per run.
- **Hedge.** Trigger 2500 roughly doubles 3.1-lite requests and shifts wins toward 3.1-lite. The slow-regime gains are estimates from censored data (30 known back legs).
- **The first-token cap** is untested against a live overload.
- **V16** is not shown with archive off.

### 7.1 Fix round 1 (review `task-b2-review.md`, rulings 2026-11-11)
- **ACCEPTED RESIDUAL (review B, I2): a stuck / unseen VAD splits single questions.** On a noisy machine (the new turn cannot see a voice that is already on, §8.1), a question whose first STT final ends in `?` seals as a complete head and is answered in two parts. Today the head is superseded invisibly (about 1.2 s later, before any token). Replay cell: Q2 under `stuck`, new double RH16, both revive arms; in that cell today's behaviour is better. The gate test allowlists exactly `Q2|stuck: RH16` and asserts everything else under all three stand-ins. Resmoke on a quiet machine (S-QUIET); bundle-3 (§8) is the fix.
- **No-first-token bound (I1).** The queue aborts an answer that emits no token for `NATIVELY_ANSWER_START_STALL_MS` (default cap + 5 s = 35 000 ms, 0 = off) from its start, on every path (coding, Gemma, Ollama, other providers), and logs `[Main] answer queue: release reason=no-first-token`. `NATIVELY_ANSWER_STALL_MS` still controls only the post-first-token stall. Residual: a hands-free no-first-token abort that fires after a typed answer has taken over would abort the typed answer; the typed answer's own generation start releases the hands-free turn first in practice (its aborted end), so this needs a 35 s hang plus a typed question inside it.
- **Other manual modes (m4)** (clarify, code hint, brainstorm, follow-up, recap, follow-up questions, manual question) now hold the queue like typed questions. The residual line above on typed questions applies to none of them.
- **m2 (corrects Qm2).** A queued turn cannot be shown by Live: seal-close and `syncTurnIdentity` call `turnClosed(A)` while A is queued, so its router turns are unpaired; at start `answered(A)` takes `q = now`, so the deadline is start + 2000 ms, not "already past". The cost is nil in practice (front first token min 2009 ms) and Live text never shows for a queued turn.
- **m3.** A queued turn's prompt is built at its start from the transcript then, so with three questions inside one answer's duration it can carry a LATER question above it as an "earlier unanswered question". Not fixed.
- **m5.** The golden replay's flags-on arm skips recorded `drop` detections, which hides the Live re-announcement class that would open a fresh turn after a seal. The B9 replay (all recorded Live marks through the deduper) shows 0 new doubles on Q1/Q2/R6 under `logged`. Watch S-H doubles in the smoke.
- **m6.** Rescue (revive off) treats a newer turn that holds only Live claims as empty and discards it. Not fixed.
- **Stall release.** After a stall or no-first-token release the released generation keeps running until the next start aborts it (a stall release with nobody queued leaves it running); its late end is now owed to that turn (orphan count) and no longer releases a replacement of the same turn.

---

## 8. Bundle-3 (deferred by ruling RI7): words-gated voice and the delayed status

### 8.1 Evidence and cause (kept from rev 1)
- **Sound without words.** Deepgram `speech-started` outside the clips: N 248, Q1 0, Q2 1, R6 1. Worded events outside the clips: N 5, Q1 0, Q2 0, R6 1 (`b2-words.cjs`).
- **VAD stuck or flapping.** N's `turn: gate=` p90 is 22.8 s (max 38.6 s; 18 of 46 over 3 s), against p90 2.7 / 2.3 s in Q1/Q2.
- **Turns not closing.** `continuation-expired` closes: N 17, Q1/Q2 48/49.
- **Pre-playback sound.** realSec before playback: 55.3 of 59.9 s.
- **Mid-question dispatch.** RH07 in N was dispatched 1.2 s after its first sentence, because a fresh turn opened while the VAD was on starts `speaking=false`.
- **Cause:** the energy VAD's speech(true/false) from noise drives `quiet()`, the continuation close, `effectiveStopAt`, `reopenIfStale` and `failSafeAt` (`interviewerTurn.ts:218-250, :398`). `open()` ignores a VAD that is already on.
- **Words inside clips.** The longest worded gap inside any clip is 1.8 s (p99 1.2-1.5 s), on TTS only. Human fillers carry no words (nova-3 without `filler_words`).

### 8.2 Design carried forward (rev 1 R1-R4b, amended by the recheck)
- **`words(at, {interim})`** is fed from an interviewer interim/final branch in the transcript handler. `interimsSeen` gates the rules.
- **Pre-dispatch word gate:** 5 s (`NATIVELY_TURN_WORD_GATE_MS`, printed as `turn words: on gate=5000`). The post-dispatch grace stays 3 s.
- **Grace anchor:** the first VAD on-transition after the last words that follows >= 1.2 s of VAD off.
- **Effective stop:** the first VAD off after the last words, within 3 s.
- **Word clocks** for the continuation, `reopenIfStale`, declined and fail-safe.
- **VAD inheritance** in `open()`.
- **`turn: vad on|off` log lines**, so future replays are exact.
- **Tests W1-W8** as in rev 1.
- **The W3 helper must emit words at 1000 ms steps BEFORE forwarding any call or tick while its VAD is on.** Calibration: a 7 s speech with a tick at +6 s does not dispatch (recheck RI3).
- **Residual risks:**
  - a human filler longer than 5 s after a marked, finished-reading partial dispatches it early;
  - on a noisy machine, dispatch lands about 5 s after the last word;
  - speech-like noise defeats it.
- **The 12 s "delayed" status** (rev 1 R17, H4-H6) needs the renderer's per-turn handling. It is deferred together with this.

## Amendment A (controller, 2026-11-11 07:4x, binding; from SPEC-bundle-2.recheck2.md — read it for evidence)
- QB1: add a stream-stall bound: once an answer has emitted its first token, if no new token arrives for 10 000 ms the queue releases (the stalled stream is aborted and its partial answer kept as-is, logged `[Main] answer queue: release reason=stall`). Env rollback NATIVELY_ANSWER_STALL_MS (0 = off). Tests Q7, Q7b.
- QB2: release by counting outstanding starts per turn; release only when the count reaches zero, whatever the end kind. Tests Q2b, Q2c.
- QB3: a queued turn's supersede starts as a fresh commit with replace:false (never rewrites the previous turn's bubble).
- QI1: answers without a turn id (non-auto Live modes) bypass the queue; the queue clears when the mode leaves auto. Test.
- QI2: key the late-tail absorb on sealedAt (not answeredAt). Test S5b.
- QI3: a typed/manual question holds the queue: no queued turn starts until the typed answer ends. Test.
- QI4: add the missing failing tests (queue wiring through a named pure seam, clear() call sites, un-mark of a dropped queued question, parsing of every flag, NATIVELY_ANSWER_QUEUE=0 rollback).
- Qm1, Qm2: accepted residual risks (list them in §7). Qm3: fix the section reference; add a typed-question log line for the S-QUEUE row.
