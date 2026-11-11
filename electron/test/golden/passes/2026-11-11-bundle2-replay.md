# bundle-2 REPLAY gate (B9), 2026-11-11

Produced by `electron/services/interviewerTurn.bundle2Replay.test.ts` (reads `electron/test/golden/interview60.runs`, untracked; `NATIVELY_RUNS_DIR` overrides). The lines below are the test's own `B9 ` output, verbatim.

- Runs: N `2026-11-11T00-07-51-b1-smoke`, Q1 `2026-11-10T15-58-43-b1-smoke`, Q2 `2026-11-09T09-02-01-b1-smoke`, R6 `2026-11-04T12-59-46-b1-final`.
- Arms: BEFORE = new flags off, delivery model `today`, revive ON (as flown). AFTER = seal + rescue + answer queue, delivery model `queue`, revive ON (as flown) and revive OFF (the default path).
- Stand-ins for the energy VAD (never logged): `logged`, `flap`, `stuck` (SPEC-bundle-2.md 6.1). A verdict holds only under every stand-in.
- Grader: none (this gate counts delivery, it grades no answer text).
- Provenance of two harness constants: real voice off = clip end minus 470 ms (the gate-derived VAD stops of Q1/Q2/R6 sit 455 / 467 / 480 ms before the clip end, median over 46-47 items each); TTS sentence pause 1000 ms and a final trails its voice stop by 700 ms (turn constants).

## Verdict

- Q1, Q2, R6 calibrate exactly (BEFORE under `logged` reproduces 48 / 49 / 49 dispatches, 0 supersedes, and Q1 loses RH19).
- Q1 / Q2 / R6, AFTER, both revive arms: all PASS rules hold under `logged` and `flap`; under `stuck` two cells FAIL (Q2, a new double RH16, both revive arms). See the verdict block.
- **Accepted residual (controller ruling 2026-11-11 on the review, I2):** the Q2 `stuck` RH16 double is a stuck VAD the new turn cannot see (SPEC-bundle-2.md 8.1, bundle-3), not a seal defect. On a noisy machine a question whose first STT final ends in `?` is answered in two parts; today it is merged invisibly (RH16: today one answer, after two). The gate test now asserts every rule under all three stand-ins and allowlists exactly `Q2|stuck: RH16` (any other split, loss or double fails); resmoke on a quiet machine (S-QUIET).
- **N is VOID**: no stand-in reproduces >= 12 of the 16 recorded supersedes and >= 10 of the 15 multi-item answers (best: 3/16 and 1/15). The energy VAD of that run is not recoverable from the log with these three stand-ins. N rows are printed for the record and decide nothing.
- Stretched pauses: RH09, RH17, RH18 stay ONE answer at 1.5 s and 2.5 s; RH07 is TWO ordered answers at 2.5 s in all three runs and at 1.5 s in Q1 and R6 (Q2 merges it into one: the detector positive lands after the voice resumed); RH06 is one answer (the recorded STT lost the first part's question mark, so the head is not a complete question). The delivery-model calibration holds (under `today` with Q1's p90 slow-regime delays RH07 delivers one answer).

## Output

```
B9 N  logged BEFORE           dispatches 44 supersedes  5 delivered 44 multi-item  3 complete-merges 3 no-answer [] doubles [] waits n=0 p50=- max=- oracle 5 (5 items) rescued 0 sealed 0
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

```
