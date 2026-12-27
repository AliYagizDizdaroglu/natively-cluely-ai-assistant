# Wide Version 2 instruction: built, 935d965b on feat/simple-pipeline (not pushed)

**Verdict:** a Version 2 session now sends the lab's wide3 instruction and lean tools by default. NATIVELY_LIVE4_WIDE=0 gives the old instruction and tools. Version 1 is unchanged.

## Built
- routerInstruction.ts: ROUTER4_V2_WIDE_INSTRUCTION, sha256 bf1a4e4c... (1548 chars). System and tools compared with variants.mjs output: both byte-equal.
- LiveRouterSession.ts: variable read in start(); session-connect line shows instruction_sha12 bf1a4e4cd435 (wide) or 053cf6a6ba6c (old); one sha flag covers both.
- setupInfo.ts switch list; golden/routerCapture.mjs preflight expects the right sha for either setting.

## Consumers of the missing fields
- spotter.ts, main.ts: no change needed. show_answer gives no type, so intent falls back to **'verbal'** (main.ts onSpotterMarked). A verified rule or 3.1 detection still replaces that stand-in. hand_off keeps its category.
- **Behavioural question that 4 Live answers:** the shown answer is the same, but the pipeline answer behind it (hidden, or appended/shown when the arbiter rejects 4 Live) is asked as 'verbal', not 'behavioral'. A follower of that turn inherits 'verbal' unless it has its own type. The instruction tells 4 Live to hand off the candidate's own experience, so this should be rare (not measured).
- logAdvice: status and relation are now always "-". question was read by nothing.

## Arbiter limits (unchanged)
- Lab wide3 answers (74): 28-69 words; none over 80, under 8, or with a marker. An 80-word answer passes whole.
- Over 80 words: cut at 80 and the main answer appended. A marker (< > [ ], __x__) does the same from that word.
- **Questions of 20+ words go to the main model whatever 4 Live says.** In set J that was 3 of 19 and 3 of 20 questions 4 Live took, so the app will take fewer than the lab did. Change only with a measurement.
- 2 s deadline: 1 of 74 lab calls came later than 2000 ms after the wav end.

## Checks
- Tests seen failing first (9 failed). Affected tests, one worker: 665 passed, 14 skipped.
- Mutants, all caught: env=0 ignored (2 fail), V1 gets the wide system (6) or tools (5), wide sha unchecked (1).
- tsc: root 0 errors, electron 6 known.
- Source files written at 08:15, after both lab runs' start times.

## Not done
No live session, build, app, full suite or review. The lab-run script, if run again, will now find a changed app default.

## Review fix (808b17cd)
- routerArbiter.ts, wide Version 2 only: main answer with reason two-calls (an earlier 4 Live call of the turn was rejected or not shown) or screen (mentionsScreen). An answer already on screen stays.
- 14 new tests (5 failed first); mutants caught: two-calls 3, screen 1, gate 8. services + router tests: 1717 passed, 83 skipped. tsc: root 0, electron 6 known. No live run.
