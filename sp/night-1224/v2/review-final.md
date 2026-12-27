# Final review of feat/simple-pipeline (Opus): 48dc636c..714a789a

**Verdict: READY FOR SMOKE.** No must-fix. Two should-fix items before Version 2 becomes the default, or before a flight that uses them.

**Method.** Read by commit. Targeted tests: 13 files, 338 passed. Type check: electron the 6 known errors, root 0. 15 breaks, applied in memory (tree not written). The real methods of main.ts, extracted into a bare class, run for switch, mode change and meeting end. The real spotter and turn machine run for spoken turns. No API call, no app start.

## Should fix (not blocking the smoke)
**F1. Leaving hands-free never asks for the version refresh** (electron/main.ts:2467-2468, with :1108 and :1374-1389).
- `setLiveMode` calls `resetTurn()`, which already drops the spotter. `applyPipeline()` then sees nothing to change and returns before `askVersionRefresh()`. The T6 brief asks for `refresh('version')` here.
- Run: Version 2, auto -> suggest: no refresh asked. Then Version 1 chosen, -> auto: again none.
- Effect: Version 1 runs on a session with the Version 2 instruction until its next rotation (5 calls). A "no" then sends no answer event, so the arbiter can wait out its 2 s. No question is lost by it.
- Fix: ask for the refresh in `setLiveMode` when a spotter existed before `resetTurn()`.

**F2. "No", then speech, about the same words starts an answer** (electron/audio/LiveRouterSession.ts:457; pinned as wanted in LiveRouterSession.spot.test.ts:624).
- Only an earlier *question* call suppresses the spoken question; a "no" does not.
- Run: a statement the text rule and 4 Live both decline, then speech 0.3 s later: dispatched. Without the speech: not.
- Seen so far: never. Lab a1, 73 lines when read: spoken on 1 of 6 lead-in lines, 0 of 31 non-questions. In the one real case the "no" was about the first half and a voice stop lay between, so a stricter rule keeps that case.
- Fix: also stay silent if a "no" came since the last voice stop. Decide on the full a1 data.

## 1. Version 1 unchanged: yes
| Shared line that runs without the spotter | Finding |
|---|---|
| Session gets `spot` with `enabled()` false | setups, answer events, logs, swap times equal to "option absent" (LiveRouterSession.refuse.test.ts). New: our detector also runs on each chunk (its errors are caught), and `session` events are sent |
| `supersede`: input built earlier | pure function, same value |
| `turnTick`: clears a timer armed inside it | none is armed inside in Version 1 |
| Stand-in, `joinsTurn`, `routerPcm`, queue wrapper, end handler | no effect while the spotter is null |
| Detector client | today's object; swapped only after Version 2 was on |
| Start | settings read earlier than before, but after app ready; one new log line |

Test gap: Version 1's 20 s swap give-up with the option present is not pinned (making it 40 s passes all tests). The code is right.

## 2. Wiring in main.ts: right, apart from F1
- **Order:** voice before `turn.speech`; id synced before `final`; `turnIs` last; `joinsTurn` before `dispatched`; failure before the queue moves on; spotter made before the session.
- **Switch, both ways (run):** at once when idle; with an open turn, at the next turn change. Groq is given back to the detector on the way to 1.
- **Meeting end with Groq on its way:** `reset()` drops the answer. In the 250 ms grace a late final makes a new spotter (run). It is harmless: it asks nothing, and the next meeting start drops it.
- **Recursion:** none found. A mark ticks in a microtask; a nested swap re-enters the spotter safely.
- **Listener errors:** `spot`, `spotVoid`, `session` are guarded.
- **Open note, stale-mark revival:** harmless. The turn still goes out; the log shows `first=-`, and at most one Groq request is wasted.
- **Open note, failed answer while its replacement runs:** drawing only. The next question may be drawn as today instead of joined, and rule 5 stays off for 30 s.
- **Limit:** main.v2Wiring.test.ts checks source text only. The smoke is the first real run of this wiring.

## 3. Earlier findings: closed, each break caught
| Finding | Failing tests with the fix removed |
|---|---|
| A1 guarded `session` | 2 |
| A2 2 s quiet for a deaf or speaking session | 8 |
| A3 slower retries | 1 |
| S1 voice used only to the last final | 2 |
| S2 old stop / question without a stop | 1 / 4 |
| 0.6 s minimum | 3 |
| D1 failure text / D2 late full answer | 2 / 5 |
| Spoken: event / not doubled / replaced at once | 5 / 1 / 5 |

Not closed, small, from review-T123: B1 (a failed settings write is not reported), B3 (setup file keeps the version of the meeting start). B2 and C2 were not checked again.

## 4. Spoken turns
- **Double answer:** none in the runs. A later call from the new session about the same words is `already` or `answered`.
- **Wrong start:** possible, F2, and also any speech after a statement. Only the small-talk list stops it, as for a wrong "question" call.
- **Cost by design:** the swap drops the rest of what is being said; that turn is then `not-whole` and may use its one Groq request.

## 5. Smoke
**Setup trap:** with `NATIVELY_PIPELINE=2` the setting cannot switch versions. For the switch test leave it unset, use the saved setting, and put it back to 1 afterwards. `router-mute` needs the harness start, and two turns of 4+ words after it.

The log must show:
1. `pipeline version: 2`, no `fallback=`; the session connects with `instruction_sha12=053cf6a6ba6c`.
2. All 10 questions: one dispatch and one answer each; 0 lost, 0 twice.
3. `[Spot] call=question` and `call=no`, with `used=` and `why=`. `afterStopMs=-` with `why=no-stop` is normal if the first words came after the stop.
4. `[Spot] groq asked`: at most one per turn id, result not always `none`.
5. `report31` lines never `ignored`; every `would-ignore` read by hand.
6. `joins=<turn>` for the two-part question, divider on the screenshot, both answers complete.
7. Drop and mute: `why=not-whole` or `no-call`, then `rotate reason=silent`; each switch: `rotate reason=version`.
8. 0 `[Spot] error`, 0 `listener failed`; every `spot spoken` line checked against what was said.

## Not checked
Real 4 Live, Groq, Deepgram and audio; the look on screen; the full suite; `RULE5_ACTIVE = true`; the T10 replay (not built yet); CPU cost of the second detector.
