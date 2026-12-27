# Task D report (branch fix/late-live-report, from efe581be)

Status: DONE, both rules implemented. Not pushed, app not started.

## Commits
- 216f0836 D1: drop a late ear report of an already answered question
- 6f04a1c6 D2: revive a declined second half the ear quotes
- Trailer is "Claude Opus 5.6" as the brief asked; the implementer was Sonnet 5.6.

## Replay (D-replay.mts, output D-replay.out.txt)
95 recorded runs with a log, 83 with live detections. 1452 live marks, 2275 live stale-marks.

| rule | changes | right | wrong |
|---|---|---|---|
| D1 drop, stress60 (voice from wav) | 9 (1 in BEFORE 4l, 8 in n24a-vad) | 9: 0 ms voice and no words since the dispatch, so nothing new was asked | 0 |
| D1 drop, other runs (voice unknown) | 38 | 34 same question again, 4 an earlier answered one | 0 |
| D2 revive | 3: B02 in stress-38, stress-4l, n24a-vad (turn 20) | 3 (13 words, 4/4 topic words, ChipDeduper admits the text) | 0 |
| D2 rejected on a declined turn | 2: n24a-vad F14 (already answered from the ear), E11 (2 topic words) | 2 | 0 |

- 9 of the 47 D1 drops had produced a second answer in the record; they cover C08 C09 C12 C14 C16 of n24a-vad.
- D1 did not apply: 904 turn still open, 497 words since the dispatch, 4 no earlier dispatch.
- The 9 stress claims match no roster text (reworded or garbled), so "right" rests on the wav, not on the wording.

## Not shown by the replay
- Conditions are rebuilt from log lines, not by driving the machine (D2's content gates are the real function).
- VAD is not logged. Stress runs: the fixed detector over the wav, not the live loopback. Other runs: voice unknown, so 38 is an upper bound.
- Interims are counted from any speaker. Anchors are logged cut at 80 characters and were rebuilt from the finals.

## Tests
- Seen failing first. New: interviewerTurn.lateReport.test.ts, interviewerTurn.liveRescue.test.ts, main.lateReportWiring.test.ts; turnFeed.test.ts extended.
- Full suite with NATIVELY_RUNS_DIR: 3256 passed / 10 skipped (baseline 3214 / 10). tsc root clean; electron tsc 6 errors (the known count).
- bundle2Replay verdict lines are identical before and after (its two "Q2 stuck FAIL" lines exist at efe581be too).
- Mutants: D1 19, D2 14, all killed (three needed an added test).

## Choices to check
1. "Since that turn's last speech" is implemented as "since its last dispatch/supersede". Counted from the last voice stop, a new question heard only by 3.1 while the answered turn is still open would move that stop and be dropped.
2. main.ts has one line outside dispatchDetection: non-empty interviewer interims call turn.interim().

## Concerns
- Condition (1) as written: any voice-on after the close, even 100 ms, opens a turn that stays open without a detection, so D1 is off for that report. The 500 ms allowance only helps with blips on the still open answered turn. No case in the replay (stress gaps hold 0 ms).
- If an answer failed, a 3.1 re-report with no new voice is now dropped too (the turn still counts as answered).
- A sealed turn counts as answered even if main dropped its dispatch or the queue was cleared.
- A late report that arrives while the answered turn is still open is not covered by D1 (existing dedup only).
- D2 revives only an already declined turn; an ear report that arrives before the verdict is not stored.
- D2 does not require the declined turn to be newer than the last answer; the "under half in the answered question" gate is the guard.
- Not run live.

## Review round (D-review.md F1-F6), commit f5c1d240

Correction to the reason given above and in the brief: the 8 n24a-vad reports are questions the ear invented in noise (0 of 63 topic words in common with the item being played), not re-wordings. Dropping them is right because 0 ms of voice and no words were heard.

| fix | what changed |
|---|---|
| F1 | answerDue at commit (answer branch, supersede), answerFailed at both un-marks; the "sealed = queued" guess is gone, so a dispatch main dropped is not "answered" |
| F2 | a dispatch from the ear alone takes no new words/voice baseline |
| F3 | no drop within 30 s of a worded turn closing unanswered, or of a failed answer |
| F4 | rescueLive gates the ear's own words (liveText) as well as the anchor |
| F5 | rescueLive keeps an open, not declined turn that has live claims |
| F6 | tests for the inherit and supersede mutants. The step-aside line was dead (the stepped-from turn is always unanswered, so condition 2 already blocks): removed, not tested |

### Replay with the new rules (D-replay-v2.mts)
| | before | after |
|---|---|---|
| D1 drops, all runs | 47 | 44 |
| of which n24a-vad | 8 | 8 |
| stress-4l (BEFORE) | 1 | 0 (C16, F3) |
| other runs | 38 | 36 (br1 S2Q01 F2; b1-final RH02 F3) |
| drops that had produced a second answer | 9 | 8 |
| D2 revives (B02 x3) | 3 | 3 |
| D2 rejected / blocked | E11, F14 | E11 (gates), one blocked by F5 |

The review expected about 43. Its F2 cost was 3 drops; this reconstruction finds 1. Not reconciled.
2 further reports are now kept after an "answer failed" line (they were already kept for words).
Replay limits added: F3 and F5 are rebuilt from log lines; a sealed head closed by the next words has no close line; the ear's words are logged cut at 80 characters; the replay was not driven through the machine.

### Tests
- The new tests were run failing on 6f04a1c6 (17 of 19; after F1 alone, the F2-F5 and supersede tests still failed on their own assertions). The F6 inherit test and the two F3/F5 edge tests are mutant tests, added after the code.
- Mutants: 25 of the new conditions; after added tests all killed, except due-closed-only-open, whose branch was unused by main and was removed, and stepaside-voice (removed, above).
- Full suite: 3274 passed / 10 skipped. tsc root clean; electron tsc 6 known errors.

### Concerns
- Left over from F1: a report dropped before the failure lands is still lost (failures came 2.9-9.0 s after dispatch, the earliest drop 8.3 s).
- answerDue and answerFailed wiring in main.ts is checked as source text; the chain test composes the real parts, not main.ts.
- F3 and F5 trade toward double answers, as intended.
- Not run live.
