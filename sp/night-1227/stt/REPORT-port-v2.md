# Deepgram backup: port to Version 2

Branch `feat/v2-stt-backup` (from ebdaa058), worktree `C:\Users\sotka\natively-wt\llama-b`. Not pushed, not merged. **No independent review was done.**

## Commits
| New | From | What |
|---|---|---|
| aada4a46 | c8cfcb48 | Deepgram repairs |
| eb6e9418 | b87e9350 | handover |
| deb003c9 | 66ccbe6c | System Audio line, takeover log |
| 24df0360 | 8e90def3 | fault drill |
| 7b91efb5 | 25b6c04b | review fixes |
| f86e47f4 | new | the two port fixes and the Version 2 tests |

Trailers: the five cherry-picks keep "Claude Opus 5.6". The new commit says "Claude Sonnet 5.6", the model that did the work (COMMON.md prescribes Opus).

## Conflicts
- `main.ts`: `setLiveMode` keeps both the voice-segment end and the spotter lines. In `onInterviewerAudio` the backup gets the edge **before** the spotter's early return, as Deepgram does.
- `setupInfo.ts`: added `NATIVELY_STT_BACKUP`. `NATIVELY_TURN_FOLLOW` was dropped: this branch has no such switch.
- `faultDrill.ts`: `router-mute` and the four `stt-*` kinds together.
- `main.v2Wiring.test.ts`: two source pins follow the call that gained `segment.continues`.

## The five points
| # | Result | Change |
|---|---|---|
| 1 Socket down | Holds as cherry-picked: `heard` is emitted before the spot and answer events of the same message, and delivery is synchronous. One answer, whole text | tests only |
| 2 Silent socket | The spot marks the turn with no words; nothing goes out until the words arrive (~3 s after the stop), then once. Words that never come: nothing is dispatched. 3.1 reporting in between: still one answer | **fix 1** |
| 3 Text match | A spot event carries no text, so none can be dropped for a mismatch. The only text comparison is on 3.1's reports (rule 5, still shadow). 4 Live's words as transcript are marked and answered like Deepgram's; a "no" answers nothing | none |
| 4 Tail join | Version 2: the tail is a follower, sent as head + tail; both commits are `replace:false` | **fix 2** (Version 1) |
| 5 Healthy call | Same commits, same dispatch times, no Groq difference, no takeover, no status line, with and without the backup, in Version 1 and 2 | tests only |

### Fix 1: the assumed stop (`main.ts` `onAssumedStop`, `onSpotterResume`)
In noise our detector never stops, and Version 2 assumes a stop from 4 Live's call. Deepgram was told; the backup was not. With a silent socket, 4 Live's words waited for a stop that never came and **the question was lost** (seen red). Both functions now call `sttBackup.voice` beside `notifyVoice`.

### Fix 2: the tail in Version 1 (`interviewerTurn.ts`, `final()`)
On feat/stt-backup Version 1 has the follower rule; on this base only Version 2 has it. So in Version 1 a backup tail after a sealed question went out alone (seen red). A `continues` final now opens a follower in both versions. Ordinary finals are untouched.

The test that recorded the old "known limit" (`NATIVELY_TURN_FOLLOW=0`) now expects head + tail.

`NATIVELY_STT_BACKUP=0`: no backup object, so both fixes do nothing.

## Tests
- Affected set: 94 files pass, 3 skipped; 2039 tests pass, 80 skipped. `tsc` root 0 errors; electron 6 (same three files as before).
- New: 13 behaviour tests in `spotter.wiring.test.ts` (real SttBackup, turn machine, spotter, in main's order), 1 on the real `LiveRouterSession` for message order, 1 in `backupTail`, 2 source pins.
- Seen failing first: the noise + silent case, the Version 1 tail (two tests), the assumed-stop pin. The points that already held (1, 3, most of 2, 5) passed on first run; the mutants calibrate them.
- Mutants, all caught: healthy text delivered; assumed stop not sent; resume not sent; backup edge after the spotter's return; Version 1 tail alone; follower tail alone; `heard` after the calls.

## Concerns and limits
1. **Silent socket in unbroken noise: the second question is lost.** The first is answered. After an assumed stop the spotter assumes no second one until Deepgram sends interim words, so neither the backup nor Deepgram's silence watch gets another stop. It needs two faults at once (stuck detector and mute socket). Socket down and healthy Deepgram both answer the second question (probed). Nothing empty or half is sent. A fix means letting a 4 Live call stand in for a stop repeatedly: a design change, not made.
2. **Silent socket that goes mute mid-question:** Deepgram's head can be answered at the 1.2 s gate, then head + tail about 2 s later. Two answers, the first one of half the question. Same as feat/stt-backup. Preventing it means holding the dispatch for Deepgram's reply, which would touch healthy calls.
3. **Margin in point 2:** words arrive ~3.0 s after the stop. A 3.1-only dispatch fires at 3.7 s after the stop. If 4 Live's words came later than that, 3.1's wording could be answered and then 4 Live's words as a follower.
4. **Version 1 here is not feat/stt-backup's Version 1** for ordinary finals: no follower rule, so a late Deepgram final still replaces as on ebdaa058.
5. `main.ts` wiring is pinned on source text only; the behaviour tests use a copy of main's order.
6. The fake STT in the behaviour tests emits the class's events by hand; the class itself is covered by its own tests. No app start, no real Deepgram or 4 Live, no drill run, status line not seen on screen.
7. The limits in REPORT-build.md still apply.
