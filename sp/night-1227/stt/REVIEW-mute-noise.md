# Review: f04c2fb7 (fix/v2-mute-noise) against 5281ddb3

**Verdict: FIX FIRST.** The main case works. Two timing windows remain: one makes the app deaf again for the rest of the noise, one delays an answer by about 8 s that the base gave in 0.4 s. A small trial fix for both is in `REVIEW-mute-noise.patch` (not committed).

Times below are ms after Q1's 4 Live call, in the author's harness (real DeepgramStreamingSTT, fake SDK and timers).

## Findings
**1. Medium-high: later questions can still be lost for good.** `electron/audio/sttBackup.ts:234-235`
- `onMute` is armed only by `unanswered`. `DeepgramStreamingSTT.notifyVoice` sends no `unanswered` when the socket is not open (`if (!this.isActive || !this.isOpen ...) return`) or when no audio went out since the voice came on (`sockChunks === segmentChunks`). The assumed stop then stays, and nothing ever brings the voice back.
- (a) A question's call lands while the replacement socket connects, and that socket is silent too. Q2 at 10,010-10,210: Q2 answered, then all 3 later questions lost (2 of 5 answered). The window is the handshake: 0.56-4.8 s in 22 recorded handshakes, 17 of them under 1 s.
- (b) A call within one audio chunk (20 ms) of the resume. Q2 at 6,000-6,019: Q2 and Q3 lost, socket never replaced. Very rare, but permanent.
- A healthy replacement socket is not affected by (a): its words bring the voice back.
- Fix: arm the timer at every voice stop (6 s = the same moment as today) and at every socket opening; skip it while the socket is failed; remove the arming from `unanswered()`.

**2. Medium: a regression in a 0.4 s window.** `electron/services/spotter.ts:347`
- The resume looks only at the assumed stop's own turn. If Q2's words are already in a new, undispatched turn, the voice comes on and holds it to the 8 s cap.
- Q2 at 5,610-5,999: dispatched at 13,610-13,999; base 6,010-6,399.
- Fix: `if (assumed?.mute && over(assumed, now) && currentTurn()?.dispatchedAt !== null) resume(now);`

**3. Low: report limit 1 is wrong.** A question about 2 s after the first is not lost: both go out as one question. Correct the report.

**4. Low: tests.** No test covers a call during the reconnect or a question waiting when the voice resumes. Add both. With the fix, `sttBackup.review.test.ts` "fires 3 s after, once, and not before" must be driven by `voice(false)` and 6 s instead of a bare `unanswered`.

### Trial of both fixes
- (a) 5 of 5 answered; (b) all answered, but Q2 only when the next question comes (at 25.5 s); finding 2 back to call + 400 ms.
- Healthy-noise probes identical to the base. Spotter, backup, Deepgram and wiring tests: 399 pass, 1 fail (the test in finding 4). Type checks not run on the trial.

## The four questions
**1. Second question soon after the first**

| Q2 call after Q1's | Base | f04c2fb7 |
|---|---|---|
| 0.5-3.3 s (2, 2.5, 3 included) | one answer to "Q1 Q2" | same |
| 3.5-5.6 s | own answer, as follow-up | same |
| 5.61-5.999 s | own answer, call + 0.4 s | own answer, call + 8 s (finding 2) |
| 6.0 s and later | lost | answered, except finding 1; call + 3.4 s at 6-8 s, + 4.2 s at 9.9 s, + 0.6 s after the replacement |

Acceptable: nothing is lost under 5.6 s and nothing is worse than the base there. No extra change needed beyond finding 2.

**2. Healthy socket replaced after ~10 s without a message: no false firing in the recordings.** 17 flights, 12 with stress60 section C.
- Section C (16 questions a run, 8,000+ messages): longest gap between messages 1.74 s; none reached 3 s.
- All flights: every Finalize was followed by a message within 1.84 s. The 6 assumed stops (3 Version 2 runs): 0.20-0.24 s.
- Longest gap anywhere: 9.5 s, in quiet (section B), where capture sends less audio and gaps of 5-6 s are normal. The rule needs an unanswered assumed stop first, so quiet cannot trigger it.
- In principle it is new behaviour: the base would not replace such a socket until a later stop. Cost if it ever fired: one reconnect (0.56-4.8 s seen, audio buffered and sent on), 4 Live covers the words, at most one per 30 s.
- Check of the script: it does report the 5-6 s gaps in quiet, so it can see long gaps.

**3. Resumed voice**
- Double answer: none seen in about 50 probes; repeated 4 Live calls give one answer.
- Small talk: can be sent as a follow-up ("Q1 + small talk"). A healthy socket does the same at 4 and 7 s, so it is an existing Version 2 rule; with a silent socket it also happens at 9 s, where healthy did not. At 15 s neither answers. The base dropped the text from 6 s on.
- Cutting a question: no. When 4 Live calls early, the rest is answered separately at 3.5, 7 and 9 s; the base lost it at 7 and 9 s.

**4. Off switch: yes for behaviour.** 51 probes with the resume off give the same answers, times, takeovers and sockets as the base's own `spotter.ts` and `sttBackup.ts`. The probes omit `onMute`; the real `NATIVELY_STT_MUTE_RESUME=0` keeps a timer that does nothing (read, plus a source-text test). `NATIVELY_STT_BACKUP=0` creates no backup, and Version 1 has no spotter.

## Tests
- f04c2fb7: 46 files, 1,218 tests pass, 73 skipped (spotter, audio, wiring, interviewer turn).
- 5 of 5 mutants caught: `sttMuted` empty; resume before the turn is done; no 3 s wait; messages do not cancel; switch ignored. "Messages do not cancel" is caught by one unit test only.
- Worktree restored: clean, HEAD f04c2fb7.

## Not checked
- Real Deepgram, 4 Live or app; no `stt-mute` drill in noise.
- Noise other than stress60's; no recording has a silent socket in noise.
- Full suite and type checks not re-run.
- The trial fix has had no independent review.

# Round 2: f2172145 on f04c2fb7 (delta only)

**Verdict: MERGE OK.** No new finding. 61 timings, each with the resume on and off, on f2172145 and on the base's own `spotter.ts` + `sttBackup.ts`.

**1. Findings 1 and 2 are closed.**
- Call while a silent replacement connects (handshake 0.2, 4.8 and 9 s; call at 10,050, 10,150 and 13,000): 5 of 5 answered in all 9 cases (was 2 of 5).
- Call at 5,610-5,999: sent 0.4 s after the call (was 8 s). Same as the base.

**2. The 12 s rule is right. No false firing in the 17 flights.** The gaps, from a replay of the timer over the logs:

| Gap between messages | Longest |
|---|---|
| Section C, constant noise (12 runs) | 1.74 s |
| While an assumed stop was pending (6 cases, 3 runs) | 0.79 s |
| Quiet, during the questions | 9.5 s (section B) |
| Quiet, before the first question | 11.45 s |

- **Correction to round 1:** "longest gap anywhere 9.5 s" covered only the time during the questions. Before the first question it reaches 11.1-11.5 s in 5 flights.
- The timer would have run out once in each of 5 flights: on the first socket, before the flight, with no message at all. No assumed stop was pending, so nothing would happen. Firings with an assumed stop pending: 0.
- The rule acts only in noise after an assumed stop, where 12 s is about 7 times the longest gap. The margin over quiet is only 0.5 s, but quiet cannot trigger it.
- The builder's "gaps in noise without speech are not measured" is too cautious: section C is constant noise and includes the pauses between questions. Other kinds of noise are not measured.

**3. Neither leftover is a regression.**
- Call at 6,000-6,019 (the report says 6,010): sent 19.5 s after the call. The base loses it and every later question.
- Socket that dies right after answering: a question 2-12 s later is lost, later ones are answered. The base loses that one and all later ones.

**4. Off switch and healthy Deepgram: unchanged.**
- Resume off against the base code: 61 of 61 identical (answers, times, takeovers, sockets). As in round 1 the probes omit `onMute`; the env check itself is covered by reading and a source-text test.
- Healthy, resume on, against the base code: 10 of 10 identical, in noise and in quiet, with a message every 1, 5.7, 9.5, 11.9 and 13 s.

**Tests:** 15 files, 406 pass, 7 skipped. 5 of 5 mutants caught: no waiting guard; fires while failed; 12 s to 6 s; no arm at socket opening; no arm at voice stop. Worktree clean at f2172145.

**Not checked:** real Deepgram, 4 Live or app; no `stt-mute` drill in noise; noise other than stress60's; full suite and type checks not re-run (the builder's numbers).
