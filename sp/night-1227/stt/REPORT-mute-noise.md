# Silent Deepgram socket in unbroken noise (Version 2)

Branch `fix/v2-mute-noise` (from `feat/v2-complete` 5281ddb3), worktree `C:\Users\sotka\natively-wt\llama-b`. Commits **f04c2fb7** and **f2172145** (review fix). Not pushed, not merged. f04c2fb7 was reviewed (`REVIEW-mute-noise.md`, FIX FIRST); **the fix has had no independent review.**

## Root cause (lines at 5281ddb3)
1. `electron/services/spotter.ts:217`: an assumed stop writes a stop onto the current voice.
2. `spotter.ts:197-203` (`assumable`): another stop is assumed only while the last voice has no stop.
3. `spotter.ts:398-403` (`words`): the only thing that reopens the voice is Deepgram words. A mute socket sends none, and our detector is stuck, so it sends no edge either.
4. Result: the next call finds the old stop and is logged `answered`. The backup has no open utterance, and Deepgram gets no `notifyVoice(false)`, so its watch never gets a second stop (`DeepgramStreamingSTT.ts`, `notifyVoice`): one strike, never a restart.

Seen red first with the real `DeepgramStreamingSTT`, backup, turn machine and spotter: 1 answer of 3, 1 socket.

## Design
When the socket has sent nothing for a while, the backup says so. The spotter then does what new words would do (voice on again), once the assumed stop's turn is done and no new question is waiting.

| Silence since | Wait |
|---|---|
| a voice stop, or a socket's opening | 6 s (the watch's 3 s, then the 3 s in which late finals are dropped) |
| the latest message | 12 s (above the longest healthy gap recorded, 9.5 s) |

Where: `audio/sttBackup.ts` `armMute` (not while the socket is failed); `services/spotter.ts` `sttMuted`, `resume`, the guard in `pump`; `main.ts` wiring, off switch `NATIVELY_STT_MUTE_RESUME=0`.

Why not a mute flag read at the assume decision: 4 Live's words arrive before its call, so the backup needs an open utterance by then; and Deepgram's watch counts a stop only after 0.5 s of voice.

## Review findings, each reproduced by a failing test first
| Finding | Seen red | Fix |
|---|---|---|
| 1. Timer armed only by `unanswered`; a call during a silent reconnect lost the later ones | 2 answers of 5 | arm at every voice stop and socket opening; `unanswered` no longer arms |
| 2. A question at 5,610-5,999 ms held by the returning voice | 8,000 ms (test limit 1,000) | resume only if the current turn is not waiting for its dispatch |
| 3. Old limit 1 was wrong | sweep: calls 0.5-3.25 s after the first go out together with it | report corrected |
| 4. Missing tests | | added: call during reconnect, question waiting at the resume |
| Found while verifying: the socket goes silent **after** it answered a question in noise | 1 answer of 3 (the Finalize's answer cancelled the only timer) | each message re-arms at 12 s |

A first try re-armed at 6 s on messages: a healthy socket quiet for 6 s got the voice back and the next question went out glued to the previous one. Hence 12 s.

`sttBackup.review.test.ts`, `onMute` block: the old cases drove a bare `unanswered`, which no longer arms anything. They now drive a voice stop and 6 s; "a message cancels" became "a message postpones to 12 s"; socket opening and failed socket are new cases.

Healthy-socket tests in `spotter.wiring.test.ts` now send an empty result every 9.5 s between questions (the longest recorded gap), because a real socket is not silent for 20 s.

## States
| State | Result | Test |
|---|---|---|
| Three questions, mute, noise | 3 answers, no replacing commit, 2+ sockets | yes, real class |
| One question | socket replaced | yes |
| 4 Live calls 4 times per question | 1 each | yes |
| Next question 8 s later, before the socket is given up | answered as a follow-up with the head ("Q1 Q2"); a healthy call at that gap does the same (probed once) | yes |
| Replacement socket never opens | 3 answers | yes |
| Replacement socket also mute | 3 answers | yes (the three-question test) |
| Replaced and healthy | 3 answers; see limit 2 | yes |
| Healthy, noise, a message at least every 9.5 s | same commits, times, assumed stops as with the resume off; no takeover | yes; existing with/without backup test also passes |
| Healthy, quiet | unchanged | existing test |
| Call at 5,650 / 5,800 / 5,990 ms | answered under 1 s | yes |
| Call at 6,000-6,019 ms | answered, see limit 1 | yes (only "within 20 s") |
| Call during a slow, silent reconnect | 5 answers of 5 | yes |
| Socket silent after an answered question | later ones answered, socket replaced; see limit 2 | yes |
| Silent socket, quiet | same as with the resume off | yes |
| Slow Deepgram, final 4.0 s and 5.5 s after the call | 1 answer, 1 socket | yes |
| Socket down, noise | unchanged (the timer does not fire on a failed socket) | existing 2 tests, unit |
| Version 1 | same commits, takeovers, sockets as with the resume off | yes |
| `NATIVELY_STT_BACKUP=0` | no backup object, so no `onMute` | by construction; existing pin on the creation condition, no new test |
| `NATIVELY_STT_MUTE_RESUME=0` | `onMute` does nothing | source pin; behaviour tests omit `onMute` for the "off" side |
| Mute reported before the dispatch | waits, then resumes | unit |
| Detector reported its own stop since | no resume | unit |
| No assumed stop | nothing, not remembered | unit |

## Mutants (all caught)
On f04c2fb7: `sttMuted` empty; resume before the turn is done; mute remembered without an assumed stop; env switch ignored; backup not given the voice on resume (in the test's copy of main's order).

On the fix: no arm at voice stop; no arm at socket opening; fires while failed; message does not re-arm; message only cancels; message wait 6 s; stop wait 0; meeting end keeps the timer; resume holds waiting words.

## Tests
- Affected: 7 files, 295 pass, 7 skipped.
- Sweep (temporary, not committed): 142 timings of a second question, then a third. Silent from the start: none lost; all answered within 4.5 s of the call except limit 1.
- Full suite once on f2172145, three parallel shards of two workers: 263 files pass, 5 skipped; 4211 tests pass, 95 skipped, 0 fail.
- `tsc` root: 0 errors. `tsc -p electron/tsconfig.json`: 6, in the same three files as before.

## Not covered, limits
1. **Call at 6,000-6,010 ms (at most 20 ms after the voice returns): the second question is answered 19.5 s late.** No audio has gone out since the voice came back, so Deepgram's watch does not count that stop; the words wait for the next round. Not lost. Not fixed: a fix means either refusing to assume a stop for a voice just returned (the question would then be lost) or deferring the stop, and neither is small. It should also apply 12 s after a last message (not probed as its own case).
2. **A socket that dies after answering: a question in the next 12 s is lost once** (swept: 0.5-12 s; the base lost this one and all later ones). Later ones are answered. Shortening the wait risks the healthy case above.
3. A healthy socket that sends nothing for 12 s while our detector stays stuck after an assumed stop: the voice reopens, and the next question may go out as a follow-up with the previous one. Longest recorded healthy gaps: 1.7 s in speech, 9.5 s in quiet. Gaps in noise without speech are **not measured**.
4. A question about 2 s after the first goes out together with it (also so on the base).
5. The first utterance after a replacement uses 4 Live's words, not Deepgram's (probed on f04c2fb7: 1 takeover, then 0).
6. A final later than 6 s after the stop is covered only by the existing text match.
7. Fake SDK and fake timers. No app start, no real Deepgram or 4 Live, no `stt-mute` drill in noise. A drill is the natural next check.
