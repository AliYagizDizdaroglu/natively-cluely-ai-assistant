# st25-smoke fixes F1 / F2a / F2b (2026-10-12)

Worktree `.claude/worktrees/whole-turn/.claude/wt-d1`, branch `fix/st25-followup-smalltalk` from ac5d08b5. Not pushed.
Evidence run: `interview60.runs\2026-10-12T06-19-43-st25-smoke\natively_debug.log`. No app run, no model/API call, no .env read.

| Fix | Commit |
|---|---|
| F1 small talk dropped before dispatch | f11ea92e |
| F2a Live keeps a short follow-up after an answer | dbb95636 (+ guard test a1d74cb1) |
| F2b Finalize on the app VAD voice stop | f40f2ab6 |

Gates after all three: full vitest 135 files passed, 1702 tests passed, 9 skipped; the 1 failing file is `interview60.prompts.test.ts`
(imports `dist-electron/electron/llm/promptCapture.js`, a build output the worktree does not have; not touched by these commits).
tsc root 0; tsc electron 6 (the pre-existing six). One more test (a1d74cb1) was added after the full run and passes alone (3/3 in its file).

## F1 - question-shaped small talk is answered

Root cause (code + log). ST02/03/04 each: `Transcript isFinal=true` ends with `?` -> QuestionDetector fast-path -> Groq `detected=true conf=0.99 difficulty=easy`
-> `chip emitted` -> `dispatch: mark` -> turn gate -> `dispatch: answer` -> `runWhatShouldISay`. No stage in that chain judges "is this a pleasantry":
the detector prompt is a model, the turn only asks the detector, and dispatchDetection admits whatever the detector returned. The statements
(ST01, ST05-ST10, ST12-14) were closed `not-a-question` by the same detector; the three questions got `detected=true`, so the detector (a model) is the weak point and cannot be unit-tested.
Chosen point: a deterministic pre-filter at the top of `dispatchDetection` (main.ts), the one funnel for the mark, the turn dispatch, hold resolutions and both ears.
`smallTalk.ts`: whole-sentence anchored patterns (greetings, thanks for joining, how are you / how's it going, connection and audio checks, weekend / weather / commute pleasantries);
text is small talk only if EVERY sentence matches, so "Hi, thanks for joining. Tell me about yourself." survives. Log: `[Main] dispatch: drop source=... reason=smalltalk`.
The Live path: ST02-04 were dispatched by the whisper chip (source=whisper); the router lines `route=invalid` are the arbiter's reading of that answer. All answers go through dispatchDetection, so one filter covers the ear too.

RED: `smallTalk.test.ts` failed to load (`./smallTalk` missing); first GREEN attempt then failed 1/29 on "Hi, good morning, thanks for joining." (comma split), fixed.
GREEN: 29/29 (13 small-talk, 14 must-answer incl. "Tell me about yourself.", "Do you have any questions for us?", "How are you handling retries...", "Why?", "Why that one?",
plus the roster test: no `expect=answer` item of smalltalk25, interview60, live40, scenario50, holdout40 (>150 items) matches; ST02-04 all match).

Replay over 40 run logs (5331 dispatch lines, old logs read from `anchor=`):

| Run | Lines now dropped | Ids |
|---|---|---|
| 2026-10-12T06-19-43-st25-smoke | 7 (mark, answer, mark, mark, answer, mark, answer) | ST02, ST03, ST04 (all expect=ignore) |
| other 39 runs | 0 | - |

Real roster question dropped: 0. Unmapped text dropped: 0.

## F2a - Live drops a short follow-up

Root cause. `GeminiLiveRouter.handleMessage` drops a report with < 2 content words (`hasQuestionSubstance`, built 2026-07-28 for the mid-pause "What is?" fragment).
"Why that one?" has 0 content words (all function words), so it logged `ignored fragment (no subject matter)`. A second barrier sits behind it:
main.ts `dispatchDetection` drops any live claim under 4 words (`verdict=fragment`), which "Why that one?" (3) and "Why?" (1) also hit, and the turn dispatch re-applies it via the spread base.
Fix: `noteAnswered()` (called where main commits an answer) opens a 30 s window; inside it a report that matches a pinned `?`-ended follow-up shape
(why / why not / why that one / how so / how come / which one / what else / what next / and then / then what / what happened (next) / "what would you do differently|instead|next") is emitted with `followUp: true`;
main carries the flag (DetectionInput.followUp) so the under-4-words drop is skipped, and it survives onto the turn dispatch.
N = 30 s: the four follow-up reports in the run came 22.7, 24.1, 23.6, 24.6 s after the last answer commit (roster gap 20 s + report lag); 30 s = max + ~5 s. Roster-shaped: a real candidate speaks the answer first, so a real gap is longer; retune from a real-meeting log.
Junk stays dropped: "Okay.", "Hmm?", "Right?" (a tag asking for agreement, not content; decided: drop), "What is?", "So?", "Um, so what is" (tests), because the shapes are a pinned list, not "wh-led".
Double-answer guard (tests, `interviewerTurn.followUpLate.test.ts`): (a) Live-only follow-up answered, turn closed, the late Deepgram final of the same words with provenance -> `absorbed` by D2, no second dispatch; calibration case without provenance -> `joined`;
(b) the SF03 order (Deepgram answered first, the kept Live claim 1.4 s later) marks the open turn and dispatches nothing more (a claim after a dispatch only adds a live text; only finals supersede).

RED: 16/17 failed (`noteAnswered is not a function`). GREEN: followUp file 17/17, GeminiLiveRouter.test.ts 40/40 unchanged; turn guard 3/3.

Replay over 40 logs (10 `ignored fragment` lines in total):

| Run | Line | Gap after last answer | Shape | Now | Play-window judge |
|---|---|---|---|---|---|
| st25-smoke | 1538 | 22.7 s | match | kept | SF01 "Why?" - follow-up item (also answered via Deepgram 0.6 s later; the turn merges both claims into one dispatch) |
| st25-smoke | 1677 | 24.1 s | match | kept | SF02 - follow-up item (the target) |
| st25-smoke | 1903 | 1.4 s | match | kept | SF03 - follow-up item, already answered by Deepgram; marks the open turn, no second dispatch (test b) |
| st25-smoke | 2225 | 1.7 s | no | still dropped | SQ08 closing question (7 words), answered via Deepgram; unchanged |
| router-smoke 22-25 / 23-01, b1-final | 2487 / 2551 / 2571 | 21.8 / 23.6 / 23.7 s | no | still dropped | live40 RE11, a 3-word main (not a follow-up shape); answered via Deepgram; unchanged |
| 2026-09-02-before, after7, s50d | 1753 / 4512 / 6480 | n/a, 4.8 s, 2.1 s | no | still dropped | 5-word mains (EF05 + 2 unmapped); unchanged |

Kept: 3 of 10, all real follow-up items, 0 junk.

## F2b - Deepgram never finalized a short utterance

Proof of cause (from the log + code; the Deepgram-internal step is NOT provable offline):
- Both recorded cases are the same signature: the final of a ~3-word utterance has its FIRST interim 16.9 s (st25 SF02, final 06:16:11.654, first interim 06:15:54.7) and 17.0 s (b1-final RH02, 18:38:47.449) earlier; the other 108 finals land p50 0.69 s / p90 1.04 s / max 1.14 s (st25) and p50 0.82 s / p90 1.16 s / max 1.46 s (b1-final) after their last interim. (`finaldelay.js` in the scratchpad.)
- The system-audio path does not stop sending in silence; it thins: native `SilenceSuppressor` sends one 20 ms zero frame per 100 ms after a 600 ms hangover (silence_suppression.rs; commit 19937ab documents the same for the router). Chunk counter over the 10-min file: #1000..#10000 = 9000 chunks in 596.4 s = 15.1/s; real time at 20 ms frames would be 50/s (29818 chunks). Fit: 75.9 s of speech+hangover at 50/s, the rest at 10/s.
- So Deepgram's audio clock runs at ~1/5 of wall time in silence; endpointing 300 / utterance_end_ms 1000 are audio-time settings. An empty final arrived at 06:15:50.1 (after "Why"), the interim "Why that one?" only at 06:15:54.7, and no final until the next item's speech supplied audio.
Not proven: why audio-time silence of 4-5 s did not trigger endpointing in 23 s wall (would need a Deepgram call). Finalize is the documented flush and does not depend on that answer.
Fix: `DeepgramStreamingSTT.notifyVoice(speaking)`, fed by `onInterviewerAudio`'s energy-VAD transition (main.ts). A stop sends ONE `finalize()` (SDK 3.13.0 sends `{"type":"Finalize"}`) per segment (a start re-arms it), on `this.live` (the current socket; a replaced one is never touched), only if active and open. Alternative considered and not taken: padding zeros to real time as the router does (restores endpointing, but bills/sends 5x the audio in silence).

RED: 6/6 failed (`notifyVoice is not a function`). GREEN: 6/6; all 6 DeepgramStreamingSTT files 35/35. Mutation: removing the once-per-segment reset fails the "at most once" test (1 failed / 5 passed), restored.

## Not exercised

- Nothing was run in the app: the wiring in main.ts (smalltalk drop log, `followUp` through reconcile/turn dispatch, `noteAnswered()` call, `notifyVoice` call) has no unit test; tsc and the pure-function tests only. A fly of smalltalk25 is the check: expect ST02-04 `reason=smalltalk`, SF01-03 answered, and SF02 answered once.
- F2b: whether Deepgram returns a final on Finalize for ~1.6 s of audio (docs: possibly none with little buffered) is unproven; if it does not, the fix is inert, not harmful. The VAD stop can also split a long utterance in two finals (the turn joins finals).
- F2b fires only in Auto mode (the VAD callback runs there) and only for DeepgramStreamingSTT.
- F2a window 30 s is roster-shaped; mid-question Live fragments inside a window are guarded only by the pinned shapes; "Do you have any questions for us?" and 3-word mains are still dropped by the ear (answered through Deepgram in those runs).
- F1 is English-only and a fixed phrase list; a new pleasantry ("Long time no see?") would still be answered. The model detector prompt was not changed.
- The suppressor's `speech_ended` event (wired to `notifySpeechEnded` for REST providers, not Deepgram) was not used or checked for firing.
- Full-suite failure `interview60.prompts.test.ts` needs `dist-electron` (not built in this worktree).

## Fix round 1 (Opus review, 2026-10-12)

| Item | Commit |
|---|---|
| F2a window re-anchored + ChipDeduper test | f87a8771 |
| F2b transcript flags + `finalize sent` logging | 0b59979c |

**F2a required 1.** The window no longer runs from the commit. `noteInterviewerQuestion()` (called in `actOnTurn` on every turn dispatch, before `dispatchDetection`) marks the topic moved; `noteAnswered()` (answer commit) reopens it for the new question. A follow-up is kept while the topic has not moved, with a 180 s cap (reason: safety bound for when no dispatch ever arrives, e.g. the interviewer goes quiet or the topic moves through a dropped statement; 120 s upper end of a spoken answer + 60 s). Interpretation: "dispatched" only; a turn closed `not-a-question` does not move the topic, and a closed-after-dispatch turn is not used (it would close the window 8 s after the answer, defeating it).
RED: 4 of 22 failed (60 s and 120 s kept; `noteInterviewerQuestion is not a function` x2). GREEN: followUp file 22/22 (kept at 25/60/120 s, dropped after an intervening question, reopened by a new answer, dropped at 180.5 s, junk Okay./Hmm?/Right?/What is?/So?/Um so what is dropped 60 s after an answer and still acked).
**Minor 4 (ChipDeduper).** `ChipDeduper.repeatedFollowUp.test.ts`: a later "Why?" (25 s, 70 s, 300 s after an answered "Why?" and an answered different question) is admitted; calibration: 3 s after is a duplicate. Passed on first run, no fix needed (past the 20 s window a short answered entry is skipped by the content-word floor; the entry expires at 60 s).
**Replay (same 40 logs, 10 ignored fragments), re-run with "not moved + <= 180 s":** unchanged: 3 kept = st25-smoke SF01, SF02, SF03 (lines 1538, 1677, 1903); 7 still dropped as before. No new id.

**F2b required 1.** Deviation from "in the existing line": the flags are a separate line, `[DeepgramStreaming] transcript flags is_final=.. speech_final=.. from_finalize=..`, directly ABOVE the unchanged `Transcript event` line. Reason: the Transcript line's exact shape is parsed by interview60.metrics.mjs, turns-finals.mjs, report-html and ~180 offline scanners, and two pinned tests compare it by equality; the boundary-repair line must stay adjacent after it (test pins `log[k+1]`). Plus `finalize sent gen=N` (N = socket number) per Finalize.
RED: 2 of 8 failed. GREEN: finalizeOnStop 8/8; all DeepgramStreamingSTT files + turns-finals pass.

Gates: full vitest 136 files passed, 1714 tests passed, 9 skipped; only failure the same `interview60.prompts.test.ts` (needs dist-electron). tsc root 0, electron 6.
Not exercised (new): the `noteInterviewerQuestion` call site in main.ts (untested wiring); a supersede dispatch does not call it (same question).
