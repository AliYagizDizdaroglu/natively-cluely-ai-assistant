# A10 short question: build report

## Round 2 (Opus review of 9c380891: FIX FIRST) -- supersedes "Built", "Replay" and "Residual" below
All three findings reproduced as behaviour on 9c380891 (6 tests failed), then fixed in one commit.

What 4 Live's call carries: hand_off has NO arguments; show_answer.text is the ANSWER, not the question. Neither carries the question.
The session also requests inputAudioTranscription (ignored by the app). In the e4 bench (night-1224, app config) it arrives with every
call (0-8 ms before) but garbles A10's topic word (1 of 3 words match), so binding to it would fix 0 cases.
Adding a question argument would change the pinned tool config, which has not been flown: not done.

Vote now (services/turnDispatch.ts shortQuestionVote), all must hold:
- a show_answer call (hand_off, speech, several calls = no vote; audio/LiveRouterSession.ts), after the voice stop, <= 10 s old, not held by a dispatched turn;
- its answer text names every topic word of the claim (stop words removed, plural dropped);
- the claim has a topic word, is not in the closed procedural list, and its topic words are not all in one of the last 3 answered
  questions (ChipDeduper.answeredTexts);
- NATIVELY_SHORT_Q_VOTE is not 0.

Tests: affected set green (see commit), tsc root 0, electron 6 known. Mutants 19/19 caught.

Replay with the real functions (replay-vote.test.ts), 11 drops: kept 1 (g1-v1 A10). Of the 5 A10 cases on 4 Live:
- pass, verified from the log: 1 (g1-v1);
- cannot be checked: 2 (stress-4l, n24a: show_answer was used, but that build did not record its text);
- stay dropped: 2 (n24c, o1: 4 Live used hand_off).
So 1 confirmed, at most 3 of the 6 recorded failures. stress-38 (3.8 Live) never votes. The 5 non-A10 drops stay dropped.
Newly answered ignore ids (A01 E01 E03 E04 E06 E08 E10 E11 E13 E15 E16 F16): 0; none of the 11 drops falls on one of them.
Replay limits: call arrival time is the log line's time; "answered" is the last 3 "dispatch: answer" lines; VAD state taken as quiet.

Residual risk: a short 3.1 claim whose topic word 4 Live also used in an easy answer given for the same speech is answered; a short
follow-up whose topic was in a recent question stays dropped (today's behaviour); procedural list is English and closed; the
match is exact words (an answer that never repeats the term = no vote). No live run.

## Round 1 (9c380891)

Status: built, committed 9c380891 on fix/v1-short-question (worktree natively-wt/live4-router). Not pushed, not flown, not reviewed.

## Confirmed from code and logs (16 runs, 11 fragment drops)
- A10 drops: 6 (stress-38, stress-4l, n24a, n24c, g1-v1, o1-v1). Dispatch-stage, verdict=replaced, finals=0 live=1.
- Correction 1: the dispatched and dropped text is the 3.1 ear's OWN claim (3/3 words match the clip), not the transcript's words.
  turnMachine textOf() uses t.live when the turn has no finals. The "replaced" transcript line (7 words, 1 matches) only labels the mark.
  So the fix answers the correct text; reviving the parked turn (answering its finals) would answer the STT garble, so it was rejected.
- Why the finals were lost: they stayed on the parked (declined) turn; the claim shares no topic words with the garble, so
  detected() stepped aside (closed it not-a-question) and opened a live-only turn.
- 4 Live call: present in 5 of the 6. stress-38 ran gemini-3.8-live (spoken reply, no tool call), so no vote there.
- Call timing: arrival time is NOT logged. It was paired to the parked turn and written when that turn closed (-3.7 s before the drop),
  so it arrived between that turn's open and the 3.1 report. "After the voice stopped" is inferred (4 Live needs 800 ms silence).

## Built
- services/turnDispatch.ts: dropsAsLiveFragment(d, secondVote) keeps only a verdict=replaced short claim; shortQuestionVote(); SHORT_Q_VOTE_MAX_AGE_MS=10 s.
- services/routerArbiter.ts: RouterTurnIn.call; spareCallAt(since): latest tool call at/after the voice stop, not held by a dispatched turn,
  and null if an answer was dispatched at/after that stop.
- audio/LiveRouterSession.ts: tool-call turns carry call:true (speech and cancellations do not).
- main.ts dispatchDetection: computes the vote (VAD speaking, lastVoiceOffAt); logs "dispatch: fragment kept source=live reason=second-vote words=N".
- archive/setupInfo.ts: NATIVELY_SHORT_Q_VOTE (0 = today).
- The small-talk drop is unchanged and runs after.

## States and tests (services/shortQuestionVote.test.ts, turnDispatch / routerArbiter / LiveRouterSession tests)
Exercised: A10 sequence answered once; switch off; ear alone; 4 Live speech only; call for an earlier utterance; call while still speaking;
small talk with both votes; 4 Live easy answer on the parked speech (one pipeline answer, Live text not shown); call already used by an
answered turn; unverifiable and no-verdict claims; call too old; no voice stop.
Not exercised: call arriving after the claim's own turn opened; 4 Live cancellation; answer queued behind another; system-capture restart;
main.ts itself (source pin only).

## Proof
- Against the old source (tests kept, 4 source files at HEAD): 22 failed / 198 passed. Tests were written before the code but first run after it.
- Affected set incl. interviewerTurn*: 43 files, 860 passed, 93 skipped. tsc root 0; electron 6 (known).
- Mutants caught 12/12: no vote in drop; any verdict; no env switch; speaking ignored; no age cap; since=0; speech counts; stale counts;
  dispatched counts; answered-speech counts; call flag lost; main passes no vote (first survived, pin tightened).

## Replay over recorded runs (log-based, script replay-drops.mjs in this folder; it does not run the built code)
| drop | n | changes |
|---|---|---|
| A10, 4 Live run | 5 | yes, now answered |
| A10, 3.8 Live run (stress-38) | 1 | no |
| C09 (unverifiable, junk claim, no call) | 1 | no |
| C06, C07, C10, C14 (V2 run; only calls of dispatched turns or later) | 4 | no |
- Newly answered expect=ignore statements: 0, but vacuously: no interview60.timeline.json found (403 searched in lab, MAIN, natively-wt)
  marks any item expect=ignore; all items are questions. Small-talk safety rests on the unit test and on isSmallTalk being unchanged.

## Not covered / residual risk
- 4 Live also calls hand_off on statements. A false under-4-word 3.1 claim on a declined statement, with that call, is now answered.
- No live run: the vote crossing from the real 4 Live session to main.ts is unproven.
- 3.8 Live as router never votes.
- COMMON.md's commit attribution (Opus 5.6) was used; the builder was Sonnet 5.6.
