# Night of 22 December: Qwen4 as the default local backup

**Verdict: ready to merge, if you agree.** Every step passed, including a full flight with the Qwen4 flag unset. Nothing has been merged or pushed.

## Before and after
| Check | Before | After | Bar |
|---|---|---|---|
| Memory check, Chrome + Broadcast open | failed by 1,196 MB (19 Dec) | 27,539 MB to spare | pass |
| Loads with 8 GB of extra memory in use | not tested | 3 of 3; peak 63% | < 90% |
| First word, 10 forced local answers | Qwen3.8 p90 3.65 s | p90 0.97 s, slowest 2.4 s | <= 3.65 s |
| Broadcast during answers | 21.4 fps | 27.7 fps | >= 20 |
| GPU memory free beside Broadcast | 292 MiB when the startup bug hit | about 1.9-2.4 GB | >= 500 MiB |
| Qwen4 crashes mid-meeting | no local backup until the next meeting | back in 23 s, once per meeting | <= 60 s |
| End meeting, second meeting, quit | never tested live | 4 of 4 pass, nothing left running | pass |

## The flight (47 questions, 04:10, same graders as 17 Dec)
| | 17 Dec | Tonight |
|---|---|---|
| Good / weak / wrong, grader 1 | 45/1/1 | **43/4/0** |
| Good / weak / wrong, grader 2 | 45/2/0 | **43/4/0** |
| Heard / missed | 47 / 0 | 47 / 0 |
| Slowest first words (p90) | 7.3 s | 7.6 s |
| Final answers by the local model | 0 | **8, all graded good** |

- The bar was at least 40 good, at most 1 wrong, and no wrong answer from Qwen4.
- The 4 weak answers came from 3.8 Live (RE04, RE18) and 3.1-lite (RH11, RH13), not Qwen4. RE18 was also weak on 17 Dec.
- 43 against 45 is inside the usual 40-46 range, so it shows neither a gain nor a loss.
- Gemini 3.5-lite was slow tonight, which is why Qwen4 was needed so often.

## Problems found and fixed
1. **Both local models loaded at every app start.** `.env` turns Ollama on with a model that isn't installed, so the app loaded Qwen3.8 (13.5 GB) beside Qwen4. Fixed, and confirmed in the flight.
2. **After a crash, the app could later force-close an unrelated program** that had reused the old process ID. Fixed; low probability, and older than this work.
3. **Our test tasks ran at low Windows priority.** Qwen4 took 41-46 s to load instead of 9-11 s. Tonight's flight ran at normal priority, so its timings aren't strictly comparable with earlier flights.

## Other plan items
- **4 Live as the router:** only 2 of 20 easy answers finished before the app's 10 s cut, against 16 of 16 for 3.8 Live. It fails in today's app.
- **Live 1 quota:** about 21 connections a day. Reconnects count, questions don't.
- **Router bench registration:** written and reviewed, but paused on your decision below.
- **Helium:** the free tier allows 20 requests a day, and an interview needs 40+. Not benched.
- **Memory index:** 20.3 KB down to about 14 KB.

## Your decisions
1. **Merge and push `night/q4d-1222`?** I recommend yes. It holds 5 code commits plus the flight record; the fork is public.
2. **Router:** keep 3.8 Live and stop (my recommendation), or allow a longer cut for a full 4 Live trial? At best 4 Live shows its first word about 0.13 s sooner.
3. **Helium:** drop it, or pay for a key?
4. **One automatic restart per meeting:** is that enough? I recommend yes until we see a real crash.

## Not shown
- Only one flight, and no Zoom or Meet call was running.
- A Qwen4 server that hangs without crashing isn't detected; each answer then falls through after 8.3 s.
- If you pick an Ollama model as the main model yourself, it still loads beside Qwen4.
- Live 1 wasn't tested as a router.
