# bundle-2 build report (Sonnet 5.5, 2026-11-11)

Worktree: `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\.claude\worktrees\agent-a5059998af21beaaa`, branch `feat/bundle-2` from 26b3f24e. Clean tree. No Electron start, no subagents, no review request, no dependency, `NATIVELY_HAIKU_SHADOW` untouched. B10 (lab launchers, guards, `read-smoke-b1.mjs`, build, smoke) was NOT done: not in the brief.

## Commits (oldest first)
| sha | content |
|---|---|
| 154650ba | V16: expected crash note logged as `[Archive] note ...` (R20) |
| c0004608 | D2: caption credits an utterance only in its last 10 s (R13), env + startup line |
| c9810b66 | hedge trigger 2500 (R15), H1/H2 |
| 8538281b | turn machine: seal (R5-R7, QI2), rescue (R10), `completeQuestion` |
| cabaab33 | `answerQueue.ts` (R22, QB1, QB2, QB3, QI3) |
| 2aad10f1 | `turnFeed.ts`: flags, startup lines, `sealedLine`, `staleDrop`, `answerStart`/`commitAnswer`/`commitSupersede` |
| a168b7e7 | main.ts + ipcHandlers wiring |
| 726178cd | engine: per-generation AbortController (R16b) + first-token cap (R16) |
| abfbf3bb | replay harness, K1-K6, RS1 fixture, RP3 extension, B9 gate, pass record + INDEX row |
| 62034201 | pin fix (bundle1Wiring) |

## Requirement -> change -> proving test (and break-check)
All flags default ON (unset = on, `0` = off, junk throws); factory defaults of `createInterviewerTurn` stay off.
| Req | Change | Proving test | Break-check (mutation -> failing) |
|---|---|---|---|
| R20 V16 | `InterviewArchive.ts` `fail(..., {expected:true})` -> `console.log('[Archive] note ...')`, only the close note uses it | `InterviewArchive.test.ts` V1 (in test 8), V2 (in N2); the `:911` comment-assert updated | dropping `{expected:true}` -> test 8 fails |
| R13 D2 | `earSilence.ts` `tailMs` option (default off at factory), `earSilenceTailMsFromEnv`, `describeEarSilenceAtStartup`; main passes the env value | `earSilence.test.ts` D2-1, D2-1b, D2-2, D2-3, D2-4 (real runs) | tail rule removed -> D2-1, D2-1b, D2-4 fail (N reads 6) |
| R15 H1/H2 | `llm/verbalHedge.ts:20` 2500; `LLMHelper.verbalHedge.test.ts` edges 2499/2500 | H1 in `verbalHedge.test.ts`, H2 + edge test in `LLMHelper.verbalHedge.test.ts`; `interview60.pass-record.test.ts:231` | default back to 5000 -> 5 tests fail |
| R5-R7 seal, QI2 | `interviewerTurn.ts`: `completeQuestion`, `sealedAt`, `sealClose`, VAD inheritance for the fresh turn (a voice that is on stays on), `sameAnchor` re-announcement rule, absorb keyed on the seal | `interviewerTurn.bundle2.test.ts` CQ1, S1, S2, S3, S5, S5b, S6, S6b, S7, VAD-inherit, 4 copies of the flipped cases | no seal-close -> S1/S7/S5* fail; no QI2 -> S5/S5b fail; no inherit -> inherit test fails; no sameAnchor -> S6 fails |
| R10 rescue | `rescue(at,text)` (parked turn, or `lastDeclined` for revive off; Rm2 rules), `FRAME_WORDS` exported | `interviewerTurn.rescue.test.ts` RS1-RS5 (19), `interviewerTurn.rescue.fixture.test.ts` RS1 on the committed Q1 RH19 window (revive on/off, rescue off), RP3 extension in `reviveReplay.test.ts` (hits only on RH19, 7 runs x 2 arms) | shared/terminator/window/newer-turn rules each mutated -> RS2/RS5/RS3/RS4 fail |
| R11 seam | `turnFeed.staleDrop`, called from main on `reason==='stale-mark'` | `turnFeed.test.ts` (whisper only, flag off, revived line + tick) | `source` check removed -> Live test fails |
| R22 queue | `answerQueue.ts` | `answerQueue.test.ts` Q1, Q2, Q2b, Q2c, Q3, Q4, Q5, Q5b, Q6, Q7, Q7b (26) | kind-based release -> Q2b/Q2c fail; stall off -> Q7 fails; typed hold ignored -> Q5b fails; queued supersede ignored -> Q3 fails |
| R23/QB3/QI1/QI4 | `turnFeed.answerStart` (fresh/inPlace), `commitAnswer` (null turn id bypasses), `commitSupersede`; main uses them; dedup mark at submit, un-mark via `onDrop` | `turnFeed.test.ts` (start-time effects, Q8 bypass, queue-off direct path, QB3 fresh commit), `main.answerQueueWiring.test.ts` (source pins: clear in `resetTurn`, meeting end and non-auto mode go through it, token/end feeds, startup lines, typed hold in 3 IPC handlers), `answerUnmarkWiring.test.ts` updated | bypass removed -> Q8 fails; clear removed -> wiring pin fails |
| R24/QI3 typed | `AppState.holdAnswerQueueForTyped()`; `generate-what-to-say`, `answer-detected-question`, `answer-now-fast` hold + release in `finally`; hold expires at 60 s (above the slowest answer, 36.6 s) | Q5b, expiry test, wiring pin | see above |
| R16b | `IntelligenceEngine.startGeneration()` aborts the previous controller; signal is the 10th arg of `generateStream`; a superseded stream ends `aborted` (no final, no error) | `IntelligenceEngine.answerCap.test.ts` AB1, supersede-without-token, AB2 | abort removed -> AB1 fails |
| R16 cap | `AnswerTimeoutError`; cap armed per generation, disarmed at the first emitted token, cleared in `finally`; hedge (front race, winner race, delivery), stall race, redirect round and `withVerbalFallback` honour the signal; failure text `[No answer — no answer in time (30 s) — ask again]` -> end `failed` | same file H3, H3 calibration (cap 0 waits at 60 s), H3b (503s at 29 s + redirect), H3c (first token 5 s, stream to 35 s intact) | disarm removed -> H3c fails; cap never armed -> H3/H3b fail; winner race without abort -> H3 fails |
| B0 | `interviewerTurn.logReplay.ts` optional fields; `interviewerTurn.bundle2Replay.ts` (stand-ins, oracle, delivery models, stretch) | `interviewerTurn.logReplay.b2.test.ts` K1-K6 + stretch (16) | delivery edge, queue max, flap period, stuck mutated -> K5/K3/K4 fail |

## Gates
- `tsc -p electron/tsconfig.json`: 6 errors before, 6 after (same six). Root `tsc`: exit 0.
- Full `vitest run` (with `NATIVELY_RUNS_DIR` = MAIN's runs folder): 2251 passed, 9 skipped, 1 file failed = `interview60.prompts.test.ts` (needs `dist-electron`, absent in a fresh worktree; not touched by this work). Per-area runs: archive 42/42, earSilence 17/17, IntelligenceEngine*/LLMHelper*/llm/* 701/701.
- Flags-on pass of the existing suites (temporary env hack, removed): lateFinal, followUpLate, revive, reviveReplay all green; interviewerTurn.test.ts had exactly the 4 flips the spec predicted; the s50a/after9 replay is now parametrized (factory off, and seal + rescue on): 116/116 once, 0 supersedes, 0 early, 15/15 + 6/6 long whole in both.

## REPLAY gate (B9): excerpt (abbreviated and paraphrased; the verbatim lines are in the appendix at the end)
Full verbatim output (96 lines) is in `MAIN... \electron\test\golden\passes\2026-11-11-bundle2-replay.md` of the branch (`electron/test/golden/passes/2026-11-11-bundle2-replay.md`). The BEFORE/AFTER rows:

```
B9 N  logged BEFORE           dispatches 44 supersedes  5 delivered 44 multi-item  3 complete-merges 3 no-answer [] doubles [] oracle 5 (5 items) sealed 0
B9 N  logged AFTER-revive-on  dispatches 47 supersedes  2 delivered 47 multi-item  2 complete-merges 0 no-answer [] doubles [] oracle 5 (5 items) sealed 35
B9 N  flap   BEFORE           dispatches  8 supersedes 40 delivered  8 multi-item  5 complete-merges 29 no-answer [] doubles [] oracle 0
B9 N  flap   AFTER-revive-on  dispatches 37 supersedes 11 delivered 37 multi-item  9 complete-merges 0 no-answer [] doubles [] oracle 0 sealed 36
B9 N  stuck  BEFORE           dispatches 48 supersedes 13 delivered 48 multi-item  0 complete-merges 4 no-answer [] doubles [] oracle 9 (9 items)
B9 N  stuck  AFTER-revive-on  dispatches 52 supersedes  9 delivered 52 multi-item  0 complete-merges 0 no-answer [] doubles [RH04,RH07,RH08] waits n=2 p50=7946 max=7946 oracle 11 (11 items)
B9 Q1 logged BEFORE           dispatches 48 supersedes  0 delivered 48 ... no-answer [RH19]
B9 Q1 logged AFTER-revive-on  dispatches 49 supersedes  0 delivered 49 ... no-answer [] waits n=1 p50=6765 max=6765 rescued 1 sealed 37
B9 Q2 logged BEFORE / AFTER   49 / 49 dispatches, 0 supersedes, no-answer [], doubles [], rescued 1 (AFTER)
B9 R6 logged BEFORE / AFTER   49 / 49 dispatches, 0 supersedes, no-answer [], doubles [], rescued 1 (AFTER)
B9 N calibration logged: supersedes reproduced 1/16, multi-item answers reproduced 0/15 -> does not hold
B9 N calibration flap  : supersedes reproduced 2/16, multi-item answers reproduced 1/15 -> does not hold
B9 N calibration stuck : supersedes reproduced 3/16, multi-item answers reproduced 0/15 -> does not hold
B9 N calibration verdict: VOID (no stand-in reproduces the recorded merges)
B9 verdict summary: 2 of 18 clean-run cells fail a rule (Q2 stuck, both revive arms: new doubles [RH16])
B9 stretch RH07 pause 1500 delivered answers per run: {"Q1":2,"Q2":1,"R6":2}
```
(AFTER-revive-off rows equal the revive-on rows in every column; the 36-row table and the 18-cell verdict block are in the pass record.)

Verdict:
- Calibration: Q1/Q2/R6 hold exactly (48/49/49 dispatches, 0 supersedes, Q1 loses RH19 only). **N is VOID** (best stand-in reproduces 3/16 supersedes and 1/15 multi-item answers; bar 12 and 10). The log shows the real VAD was on almost continuously in N (a `speech-started vad=true` every 2-4 s, `gate=24060`, `gate=8005` fail-safe dispatches); the three specified stand-ins do not recover that. N rows decide nothing; under every stand-in N shows 0 complete-question heads after the fix and supersedes 2 / 11 / 9 (bar 4 only meaningful if calibrated).
- Q1/Q2/R6 AFTER, both revive arms: all rules hold under `logged` and `flap`. Under `stuck`, Q2 FAILS (new double RH16, both arms): a stuck VAD makes the fail-safe dispatch the sealed head of a multi-part question before its second part, so seal splits it. This is the spec's own residual risk ("split multi-part questions"), reproduced by the harness; a stuck VAD on a clean run is the pessimistic stand-in.
- Q1 RH19 is delivered once from its own finals in both revive arms under every stand-in; coverage >= 0.8 of its script (asserted under `logged`). Rescue fires only on RH19 across all 7 runs since 2026-10-12 (RP3).
- Stretched pauses: RH09/RH17/RH18 stay ONE answer at 1.5 s and 2.5 s; RH07 is TWO ordered answers at 2.5 s in all three runs, at 1.5 s in Q1 and R6 but ONE in Q2 (detector positive 0.9 s after the final lands after the voice resumed at +1.5 s); RH06 is ONE (recorded STT lost the first part's `?`, it ends in a comma, so the head is not a complete question; the spec expected two). Delivery-model calibration holds (under `today` with Q1's p90 slow-regime delays RH07 delivers one).
- Queue waits reported: Q1 AFTER 1 wait of 6.8 s (the RH19 rescue lands in front of RE10); Q2/R6 none.

## Unexercised states / not shown
- No live exercise: nothing here ran in the Electron app (no smoke). The seams the unit tests mocked (`answerQueue` fed by the real `suggested_answer_*` events in main, the typed IPC hold, the env reaching the process, the built artifact) are covered by source pins only. A launch with the new startup lines (`turn seal: on`, `turn rescue: on`, `answer queue: on`, `answer cap: 30000`, `answer stall: 10000`, `ear silence k=5 tail=10000`, `verbal hedge: on trigger=2500ms`) and one hands-free question is required before relying on it.
- M3 late-tail absorb needs interim provenance, which logs do not carry: the replay never exercises it (S5/S5b prove it in unit tests only).
- Gemma and non-verbal paths ignore the answer signal (cap is verbal-path only; a Gemma-selected verbal answer is unbounded as before).
- Stall bound (QB1) constant 10 s is the recheck's placeholder: run logs hold no per-token times, so no inter-token gap could be derived.
- The stall release relies on the next generation's R16b abort to stop the stalled request; with nobody queued the stalled stream is not aborted until the next answer starts.
- `NATIVELY_ANSWER_QUEUE=0` and every other `0` path are proven by seam tests, not by a running app.

## Concerns / deviations
1. N is VOID (see above); the deciding replay is therefore Q1/Q2/R6 only, and it FAILS one cell family (Q2 under `stuck`, new double RH16).
2. A lone Live claim that matches nothing (unreconciled) now opens a fresh turn immediately after a sealed dispatch (S6, as specified); before, it was absorbed for 8 s. The after9 fixture showed it (L02F2 double) when its dropped detections were fed; the golden test therefore feeds only detections the recorded app let through when flags are on. In production main's reconcile/dedup decides what reaches `liveClaim`; this is unmeasured.
3. A sealed head dropped as a duplicate (never answered) can still absorb its late tail (QI2 keys on the seal): rare, words lost.
4. RS1/RP3 harness assumptions: clip tail silence 470 ms (derived), TTS pause 1000 ms, final trail 700 ms (turn constants); real-voice on at `playedAt` (the spec's 1.15 s timeline offset did not match the logs: gate-derived stops sit 0.46 s before the clip end, so no offset was applied).
5. 2026-10-26T17-33-25 reads 6 utterances (not 5) for D2: its straddler was really heard 2.2 s before the mute, which no tail rule may discount. The D2-4 bar (<= 5) is pinned on the four runs the spec measured (N, Q1, Q2, S4: all 5); the other drill runs are printed.
6. Typed hold: any typed/manual answer now also makes a hands-free question that arrives during it wait (previously it aborted the typed answer). 60 s expiry.
7. Queue-start wait for a screenshot-referencing question captures the screen when it starts, not when asked (Qm1, accepted).
8. Lab pins (R19: `guard-b1.mjs` 5000 -> 2500, CLEAR list, cal cases) and the smoke reader rows (B10) are not done.


## Appendix: B9 lines verbatim from the pass record

```nB9 N  logged BEFORE           dispatches 44 supersedes  5 delivered 44 multi-item  3 complete-merges 3 no-answer [] doubles [] waits n=0 p50=- max=- oracle 5 (5 items) rescued 0 sealed 0
B9 N  logged AFTER-revive-on  dispatches 47 supersedes  2 delivered 47 multi-item  2 complete-merges 0 no-answer [] doubles [] waits n=0 p50=- max=- oracle 5 (5 items) rescued 0 sealed 35
B9 N  logged AFTER-revive-off dispatches 47 supersedes  2 delivered 47 multi-item  2 complete-merges 0 no-answer [] doubles [] waits n=0 p50=- max=- oracle 5 (5 items) rescued 0 sealed 35
B9 N  flap   BEFORE           dispatches  8 supersedes 40 delivered  8 multi-item  5 complete-merges 29 no-answer [] doubles [] waits n=0 p50=- max=- oracle 0 (0 items) rescued 0 sealed 0
B9 N  flap   AFTER-revive-on  dispatches 37 supersedes 11 delivered 37 multi-item  9 complete-merges 0 no-answer [] doubles [] waits n=0 p50=- max=- oracle 0 (0 items) rescued 0 sealed 36
B9 N  flap   AFTER-revive-off dispatches 37 supersedes 11 delivered 37 multi-item  9 complete-merges 0 no-answer [] doubles [] waits n=0 p50=- max=- oracle 0 (0 items) rescued 0 sealed 36
B9 N  stuck  BEFORE           dispatches 48 supersedes 13 delivered 48 multi-item  0 complete-merges 4 no-answer [] doubles [] waits n=0 p50=- max=- oracle 9 (9 items) rescued 0 sealed 0
B9 N  stuck  AFTER-revive-on  dispatches 52 supersedes  9 delivered 52 multi-item  0 complete-merges 0 no-answer [] doubles [RH04,RH07,RH08] waits n=2 p50=7946 max=7946 oracle 11 (11 items) rescued 0 sealed 38
B9 N  stuck  AFTER-revive-off dispatches 52 supersedes  9 delivered 52 multi-item  0 complete-merges 0 no-answer [] doubles [RH04,RH07,RH08] waits n=2 p50=7946 max=7946 oracle 11 (11 items) rescued 0 sealed 38
B9 Q1 logged BEFORE           dispatches 48 supersedes  0 delivered 48 multi-item  0 complete-merges 0 no-answer [RH19] doubles [] waits n=0 p50=- max=- oracle 0 (0 items) rescued 0 sealed 0
B9 Q1 logged AFTER-revive-on  dispatches 49 supersedes  0 delivered 49 multi-item  0 complete-merges 0 no-answer [] doubles [] waits n=1 p50=6765 max=6765 oracle 0 (0 items) rescued 1 sealed 37
B9 Q1 logged AFTER-revive-off dispatches 49 supersedes  0 delivered 49 multi-item  0 complete-merges 0 no-answer [] doubles [] waits n=1 p50=6765 max=6765 oracle 0 (0 items) rescued 1 sealed 37
B9 Q1 flap   BEFORE           dispatches 48 supersedes  0 delivered 48 multi-item  0 complete-merges 0 no-answer [RH19] doubles [] waits n=0 p50=- max=- oracle 2 (2 items) rescued 0 sealed 0
B9 Q1 flap   AFTER-revive-on  dispatches 49 supersedes  0 delivered 49 multi-item  0 complete-merges 0 no-answer [] doubles [] waits n=1 p50=6801.5 max=6801.5 oracle 2 (2 items) rescued 1 sealed 37
B9 Q1 flap   AFTER-revive-off dispatches 49 supersedes  0 delivered 49 multi-item  0 complete-merges 0 no-answer [] doubles [] waits n=1 p50=6801.5 max=6801.5 oracle 2 (2 items) rescued 1 sealed 37
B9 Q1 stuck  BEFORE           dispatches 48 supersedes  0 delivered 48 multi-item  0 complete-merges 0 no-answer [RH19] doubles [] waits n=0 p50=- max=- oracle 2 (2 items) rescued 0 sealed 0
B9 Q1 stuck  AFTER-revive-on  dispatches 49 supersedes  0 delivered 49 multi-item  0 complete-merges 0 no-answer [] doubles [] waits n=1 p50=6801.5 max=6801.5 oracle 2 (2 items) rescued 1 sealed 37
B9 Q1 stuck  AFTER-revive-off dispatches 49 supersedes  0 delivered 49 multi-item  0 complete-merges 0 no-answer [] doubles [] waits n=1 p50=6801.5 max=6801.5 oracle 2 (2 items) rescued 1 sealed 37
B9 Q2 logged BEFORE           dispatches 49 supersedes  0 delivered 49 multi-item  0 complete-merges 0 no-answer [] doubles [] waits n=0 p50=- max=- oracle 0 (0 items) rescued 0 sealed 0
B9 Q2 logged AFTER-revive-on  dispatches 49 supersedes  0 delivered 49 multi-item  0 complete-merges 0 no-answer [] doubles [] waits n=0 p50=- max=- oracle 0 (0 items) rescued 1 sealed 37
B9 Q2 logged AFTER-revive-off dispatches 49 supersedes  0 delivered 49 multi-item  0 complete-merges 0 no-answer [] doubles [] waits n=0 p50=- max=- oracle 0 (0 items) rescued 1 sealed 37
B9 Q2 flap   BEFORE           dispatches 49 supersedes  0 delivered 49 multi-item  0 complete-merges 0 no-answer [] doubles [] waits n=0 p50=- max=- oracle 0 (0 items) rescued 0 sealed 0
B9 Q2 flap   AFTER-revive-on  dispatches 49 supersedes  0 delivered 49 multi-item  0 complete-merges 0 no-answer [] doubles [] waits n=0 p50=- max=- oracle 0 (0 items) rescued 1 sealed 37
B9 Q2 flap   AFTER-revive-off dispatches 49 supersedes  0 delivered 49 multi-item  0 complete-merges 0 no-answer [] doubles [] waits n=0 p50=- max=- oracle 0 (0 items) rescued 1 sealed 37
B9 Q2 stuck  BEFORE           dispatches 49 supersedes  1 delivered 49 multi-item  0 complete-merges 1 no-answer [] doubles [] waits n=0 p50=- max=- oracle 2 (2 items) rescued 0 sealed 0
B9 Q2 stuck  AFTER-revive-on  dispatches 50 supersedes  0 delivered 50 multi-item  0 complete-merges 0 no-answer [] doubles [RH16] waits n=0 p50=- max=- oracle 3 (3 items) rescued 1 sealed 37
B9 Q2 stuck  AFTER-revive-off dispatches 50 supersedes  0 delivered 50 multi-item  0 complete-merges 0 no-answer [] doubles [RH16] waits n=0 p50=- max=- oracle 3 (3 items) rescued 1 sealed 37
B9 R6 logged BEFORE           dispatches 49 supersedes  0 delivered 49 multi-item  0 complete-merges 0 no-answer [] doubles [] waits n=0 p50=- max=- oracle 0 (0 items) rescued 0 sealed 0
B9 R6 logged AFTER-revive-on  dispatches 49 supersedes  0 delivered 49 multi-item  0 complete-merges 0 no-answer [] doubles [] waits n=0 p50=- max=- oracle 0 (0 items) rescued 1 sealed 37
B9 R6 logged AFTER-revive-off dispatches 49 supersedes  0 delivered 49 multi-item  0 complete-merges 0 no-answer [] doubles [] waits n=0 p50=- max=- oracle 0 (0 items) rescued 1 sealed 37
B9 R6 flap   BEFORE           dispatches 49 supersedes  0 delivered 49 multi-item  0 complete-merges 0 no-answer [] doubles [] waits n=0 p50=- max=- oracle 1 (1 items) rescued 0 sealed 0
B9 R6 flap   AFTER-revive-on  dispatches 49 supersedes  0 delivered 49 multi-item  0 complete-merges 0 no-answer [] doubles [] waits n=0 p50=- max=- oracle 1 (1 items) rescued 1 sealed 37
B9 R6 flap   AFTER-revive-off dispatches 49 supersedes  0 delivered 49 multi-item  0 complete-merges 0 no-answer [] doubles [] waits n=0 p50=- max=- oracle 1 (1 items) rescued 1 sealed 37
B9 R6 stuck  BEFORE           dispatches 49 supersedes  0 delivered 49 multi-item  0 complete-merges 0 no-answer [] doubles [] waits n=0 p50=- max=- oracle 1 (1 items) rescued 0 sealed 0
B9 R6 stuck  AFTER-revive-on  dispatches 49 supersedes  0 delivered 49 multi-item  0 complete-merges 0 no-answer [] doubles [] waits n=0 p50=- max=- oracle 1 (1 items) rescued 1 sealed 37
B9 R6 stuck  AFTER-revive-off dispatches 49 supersedes  0 delivered 49 multi-item  0 complete-merges 0 no-answer [] doubles [] waits n=0 p50=- max=- oracle 1 (1 items) rescued 1 sealed 37
B9 N calibration logged: supersedes reproduced 1/16, multi-item answers reproduced 0/15 -> does not hold
B9 N calibration flap  : supersedes reproduced 2/16, multi-item answers reproduced 1/15 -> does not hold
B9 N calibration stuck : supersedes reproduced 3/16, multi-item answers reproduced 0/15 -> does not hold
B9 N calibration verdict: VOID (no stand-in reproduces the recorded merges)
B9 verdict Q1 logged AFTER-revive-on  PASS
B9 verdict Q1 logged AFTER-revive-off PASS
B9 verdict Q1 flap   AFTER-revive-on  PASS
B9 verdict Q1 flap   AFTER-revive-off PASS
B9 verdict Q1 stuck  AFTER-revive-on  PASS
B9 verdict Q1 stuck  AFTER-revive-off PASS
B9 verdict Q2 logged AFTER-revive-on  PASS
B9 verdict Q2 logged AFTER-revive-off PASS
B9 verdict Q2 flap   AFTER-revive-on  PASS
B9 verdict Q2 flap   AFTER-revive-off PASS
B9 verdict Q2 stuck  AFTER-revive-on  FAIL: new doubles [RH16]
B9 verdict Q2 stuck  AFTER-revive-off FAIL: new doubles [RH16]
B9 verdict R6 logged AFTER-revive-on  PASS
B9 verdict R6 logged AFTER-revive-off PASS
B9 verdict R6 flap   AFTER-revive-on  PASS
B9 verdict R6 flap   AFTER-revive-off PASS
B9 verdict R6 stuck  AFTER-revive-on  PASS
B9 verdict R6 stuck  AFTER-revive-off PASS
B9 verdict N  logged AFTER-revive-on  supersedes 2 (limit 4), complete-question heads 0 (limit 0), oracle items 5 (limit 3)
B9 verdict N  logged AFTER-revive-off supersedes 2 (limit 4), complete-question heads 0 (limit 0), oracle items 5 (limit 3)
B9 verdict N  flap   AFTER-revive-on  supersedes 11 (limit 4), complete-question heads 0 (limit 0), oracle items 0 (limit 3)
B9 verdict N  flap   AFTER-revive-off supersedes 11 (limit 4), complete-question heads 0 (limit 0), oracle items 0 (limit 3)
B9 verdict N  stuck  AFTER-revive-on  supersedes 9 (limit 4), complete-question heads 0 (limit 0), oracle items 11 (limit 3)
B9 verdict N  stuck  AFTER-revive-off supersedes 9 (limit 4), complete-question heads 0 (limit 0), oracle items 11 (limit 3)
B9 verdict summary: 2 of 18 clean-run cells fail a rule
B9 stretch Q1 RH06 pause 1500: dispatches 1 supersedes 0 delivered 1 [1794325609128-1794325619189] oracle 1 parts [71,21]
B9 stretch Q1 RH06 pause 2500: dispatches 1 supersedes 0 delivered 1 [1794325610128-1794325620189] oracle 1 parts [71,21]
B9 stretch Q1 RH07 pause 1500: dispatches 2 supersedes 0 delivered 2 [1794325471314-1794325478888][1794325480626-1794325488200] oracle 1 parts [33,111]
B9 stretch Q1 RH07 pause 2500: dispatches 2 supersedes 0 delivered 2 [1794325471314-1794325478888][1794325481626-1794325489200] oracle 1 parts [33,111]
B9 stretch Q1 RH09 pause 1500: dispatches 1 supersedes 0 delivered 1 [1794325653799-1794325662228] oracle 1 parts [27,380]
B9 stretch Q1 RH09 pause 2500: dispatches 1 supersedes 0 delivered 1 [1794325654799-1794325663228] oracle 1 parts [27,380]
B9 stretch Q1 RH17 pause 1500: dispatches 1 supersedes 0 delivered 1 [1794325972532-1794325977404] oracle 1 parts [77,22]
B9 stretch Q1 RH17 pause 2500: dispatches 1 supersedes 1 delivered 1 [1794325973532-1794325978404] oracle 1 parts [77,22]
B9 stretch Q1 RH18 pause 1500: dispatches 1 supersedes 0 delivered 1 [1794326208152-1794326213018] oracle 1 parts [39,36]
B9 stretch Q1 RH18 pause 2500: dispatches 1 supersedes 0 delivered 1 [1794326209152-1794326214018] oracle 1 parts [39,36]
B9 stretch Q2 RH06 pause 1500: dispatches 1 supersedes 0 delivered 1 [1794214207041-1794214212472] oracle 1 parts [74,21]
B9 stretch Q2 RH06 pause 2500: dispatches 1 supersedes 0 delivered 1 [1794214208041-1794214213472] oracle 1 parts [74,21]
B9 stretch Q2 RH07 pause 1500: dispatches 1 supersedes 0 delivered 1 [1794214078564-1794214082728] oracle 1 parts [33,111]
B9 stretch Q2 RH07 pause 2500: dispatches 2 supersedes 0 delivered 2 [1794214069383-1794214073547][1794214079564-1794214083728] oracle 1 parts [33,111]
B9 stretch Q2 RH09 pause 1500: dispatches 1 supersedes 0 delivered 1 [1794214251726-1794214257274] oracle 1 parts [27,380]
B9 stretch Q2 RH09 pause 2500: dispatches 1 supersedes 0 delivered 1 [1794214252726-1794214258274] oracle 1 parts [27,380]
B9 stretch Q2 RH17 pause 1500: dispatches 1 supersedes 0 delivered 1 [1794214570447-1794214574622] oracle 1 parts [77,22]
B9 stretch Q2 RH17 pause 2500: dispatches 1 supersedes 1 delivered 1 [1794214571447-1794214575622] oracle 1 parts [77,22]
B9 stretch Q2 RH18 pause 1500: dispatches 1 supersedes 0 delivered 1 [1794214806034-1794214809725] oracle 1 parts [39,36]
B9 stretch Q2 RH18 pause 2500: dispatches 1 supersedes 0 delivered 1 [1794214807034-1794214810725] oracle 1 parts [39,36]
B9 stretch R6 RH06 pause 1500: dispatches 1 supersedes 0 delivered 1 [1793796471480-1793796475472] oracle 1 parts [71,21]
B9 stretch R6 RH06 pause 2500: dispatches 1 supersedes 0 delivered 1 [1793796472480-1793796476472] oracle 1 parts [71,21]
B9 stretch R6 RH07 pause 1500: dispatches 2 supersedes 0 delivered 2 [1793796333668-1793796342371][1793796342982-1793796351685] oracle 1 parts [33,111]
B9 stretch R6 RH07 pause 2500: dispatches 2 supersedes 0 delivered 2 [1793796333668-1793796342371][1793796343982-1793796352685] oracle 1 parts [33,111]
B9 stretch R6 RH09 pause 1500: dispatches 1 supersedes 0 delivered 1 [1793796516157-1793796520503] oracle 1 parts [27,380]
B9 stretch R6 RH09 pause 2500: dispatches 1 supersedes 0 delivered 1 [1793796517157-1793796521503] oracle 1 parts [27,380]
B9 stretch R6 RH17 pause 1500: dispatches 1 supersedes 0 delivered 1 [1793796834807-1793796838926] oracle 1 parts [77,22]
B9 stretch R6 RH17 pause 2500: dispatches 1 supersedes 1 delivered 1 [1793796835807-1793796839926] oracle 1 parts [77,22]
B9 stretch R6 RH18 pause 1500: dispatches 1 supersedes 0 delivered 1 [1793797070360-1793797075367] oracle 1 parts [39,36]
B9 stretch R6 RH18 pause 2500: dispatches 1 supersedes 0 delivered 1 [1793797071360-1793797076367] oracle 1 parts [39,36]
B9 stretch RH07 pause 1500 delivered answers per run: {"Q1":2,"Q2":1,"R6":2}
```n

## Fix round 1 (2026-11-11, commit 2ebbba56; review task-b2-review.md, controller rulings)

| Item | Change (file) | Proving test | Break-check (mutation -> caught) |
|---|---|---|---|
| I1 no-first-token bound | `services/answerQueue.ts`: `begin()` arms a timer of `startStallMs` (log `[Main] answer queue: release reason=no-first-token turn=<id> idleMs=<n>`), calls `onNoFirstToken(turnId)` then releases; the first `token()` disarms it; `NATIVELY_ANSWER_STALL_MS` still controls only the post-token stall (token() no longer returns early on stallMs 0 before disarming). `services/turnFeed.ts`: `NATIVELY_ANSWER_START_STALL_MS` (`answerStartStallMs`: unset = cap + 5 s = 35 000, follows `NATIVELY_ANSWER_CAP_MS`, 0 = off, junk throws) and startup line `[Main] answer start stall: 35000`. `main.ts`: queue gets `startStallMs: answerStartStallMs()` and `onNoFirstToken: () => this.intelligenceManager.abortCurrentAnswer()`; `IntelligenceEngine.abortCurrentAnswer()` (= `startGeneration()`) and the manager pass-through | `answerQueue.test.ts` Q7c x5 (34 999 waits / 35 000 starts + abort + log; calibration: token at 1 s then 90 s of tokens never released; clock starts at START not at queueing; off by 0 and by ended(); post-token stall 0 does not turn it off); replaces the old `:255` test that pinned the hole. Non-Gemini path: `IntelligenceEngine.answerCap.test.ts` NF1 (abort fires the signal, ends aborted, no final) and NF2 (real queue + real engine, a generateStream stand-in that never yields: turn 1 aborted at 35 s, turn 2 answered, ends [1 aborted, 2 completed]); `turnFeed.test.ts` (default 35 000, follows the cap, 0 off); `main.answerQueueWiring.test.ts` pins `startStallMs` / `onNoFirstToken` and the startup line | timer never armed -> 3 Q7c fail; `abortCurrentAnswer` emptied -> NF1 fails; `onNoFirstToken` removed from main -> pin fails |
| I2 strict gate | `interviewerTurn.bundle2Replay.test.ts`: the PASS rules (complete merges 0, nothing undelivered that BEFORE delivered, new doubles == allowlist, count <= BEFORE + allowlist, RH19 once with coverage >= 0.8, MULTI_PART one answer with coverage >= 0.8, both revive arms) now run for Q1/Q2/R6 x logged/flap/stuck; `ALLOWED_NEW_DOUBLES = { 'Q2|stuck': ['RH16'] }` with the comment citing the review; the verdict block asserts the failing cells are exactly those two. Residual added to `SPEC-bundle-2.md` 7.1 and to the pass record | gate test (49 tests, 18 clean-run cells) | allowlist emptied -> 2 tests fail |
| m1 | `answerQueue.ts`: `orphanEnds` (a stall or no-first-token release records the turn's outstanding ends; `ended()` consumes them first, even when the same turn is in flight again; `clear()` forgets them); `supersede()` of an unknown turn uses `fresh` unless it starts at once (idle, no typed hold, empty queue) | `answerQueue.test.ts` "m1" x3 (late old-generation end does not release the merged answer; typed hold and another in-flight turn give a fresh commit) | `owed` branch off -> 1 fails; always inPlace -> 2 fail |
| m4 | `ipcHandlers.ts`: clarify, code-hint, brainstorm, follow-up, recap, follow-up-questions and submit-manual-question hold the queue (`holdAnswerQueueForTyped`) and release in `finally` (small change, so done, not residual) | `main.answerQueueWiring.test.ts` m4 pin over the 7 channels | (source pin) |
| m7 | `LLMHelper.ts` `streamGeminiWithStallFallback`: the listener is a named function removed in a `finally` (the hedge's `deliverUntilAbort` already removed its own) | `LLMHelper.verbalHedge.test.ts` m7 (every `abort` listener added to the signal is removed after the answer is drained, hedge off) | removeEventListener deleted -> fails |

Residuals listed (SPEC 7.1, not fixed): m2 (and the correction of Qm2: a queued turn is never shown by Live; the deadline is start + 2000 ms), m3 (a queued turn's prompt built at start can carry a later question), m5 (golden flags-on arm skips recorded drops), m6 (rescue discards a newer Live-only turn), the Q2 stuck RH16 residual (accepted, allowlisted), and a new one from I1: a no-first-token abort could hit a typed answer that took over inside the 35 s window (needs a 35 s hang plus a typed question; the typed generation's start normally releases the hands-free turn first). I3 (lab B10/R19) not done, by ruling: the controller does it after landing; the S-FLAG row must also expect `answer start stall: 35000` and `answer stall: 10000`.

Gates after the round:
- Root tsc exit 0; electron tsc 6 errors (the same six).
- Full vitest (`NATIVELY_RUNS_DIR` set): 176 files passed, 1 failed (the pre-existing `interview60.prompts` dist-electron import), 2277 tests passed, 9 skipped (was 2251).
- Replay gate: unchanged numbers. Verdict: 16 of 18 clean-run cells PASS; the 2 failing cells are exactly the allowlisted Q2 stuck RH16 (both revive arms); N still VOID; pass-record B9 lines unchanged.
- Break-checks run with a script that restores each file in a `finally`: 7 of 7 mutations caught, tree restored.
- Not shown: nothing here ran in the app; the no-first-token abort is proven over the real engine with a stand-in generator, not over a real hung Ollama/Gemma/coding stream; the `NATIVELY_ANSWER_START_STALL_MS` env reaching the process is covered by source pin only.