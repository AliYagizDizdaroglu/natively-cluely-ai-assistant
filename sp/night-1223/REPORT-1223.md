# 4 Live and 3.8 Live under pressure, with a video call open (night of 22-23 Dec 2026)

Observation only: nothing merged, pushed or switched. Same 53-minute interview for both (82 questions + 14 small-talk lines), played through a simulated video call with the real Broadcast camera and eye contact, Qwen4 loaded as backup, question detector off in both. Graded blind by Opus 5.6, twice; both models' answers mixed.

## Side by side
| | 3.8 Live | 4 Live |
|---|---|---|
| Good / weak / wrong, pass 1 (79 graded) | 59 / 19 / 1 | 61 / 15 / 3 |
| Good / weak / wrong, pass 2 | 58 / 20 / 1 | 61 / 15 / 3 |
| Wrong answers given by the live model itself | 0 | 0 |
| End of speech to first word, typical | 2.6 s | **1.2 s** |
| Same, slowest 10% start at | 7.6 s | 7.9 s |
| Router's full answer after the question end, typical (steady sections) | 2.5 s | **1.2 s** |
| Easy questions ended by the router: steady (14) | 14 | 14 |
| ... mid-question pauses (6) | 1 | **6** |
| ... background noise (7) | **5** | 1 |
| ... rapid (9) | 9 | 9 |
| ... among small talk (4) | 1 | **3** |
| Small talk answered (14) | 0 | 0 |
| Hard questions ended by the router, outside the pause section (30) | 5 | 4 |
| Questions replaced by the next one (rapid) | 2 | 2 |
| Connection cut: back after | 1.0 s | 0.8 s |
| Provider or quota errors | 0 | 0 |

Question by question: 69 equal, 4 Live better on 6, worse on 4 (pass 1). Quality is level: that gap is within normal run-to-run variation.
4 Live's three wrong answers (A08, C05, C07) all came from Gemini 3.5 Flash-Lite. C05 was wrong in both runs.

## Per section (good / weak / wrong, pass 1)
| Section | 3.8 Live | 4 Live |
|---|---|---|
| A steady | 9/2/0 | 7/3/1 |
| B pauses, first answer only | 8/10/0 | 9/9/0 |
| C noise | 13/2/1 | 14/0/2 |
| D rapid | 12/1/0 | 12/1/0 |
| E small talk | 4/2/0 | 5/1/0 |
| F steady | 13/2/0 | 14/1/0 |

## What we learned about the app (affects both models)
1. **Noise makes the app slow.** It marks the end of a question about 2.9 s later than in quiet (4 Live run; 1.9 s in the 3.8 run), so the first word takes about 7 s instead of about 1.
2. **In noise it throws away good answers.** 4 Live had replied before the app was ready for 13 of the 14 questions where no router reply was used (3.8: 5 of 6). The app drops replies that come "too early", a rule that protects against answers to half a question.
3. **Pauses split a question in two.** 8 of 18 got two answers in both runs. Plain Gemini models given the full question scored 16 of 18 good; the app's first answer 8-9 of 18.
4. One simple question (E05) was treated as a coding question and triggered a screenshot, in both runs.

## Plain models on the same 75 stand-alone questions (one grading pass)
3.5 Flash-Lite HIGH 69/6/0, 3.1 Flash-Lite LOW 69/4/2; the app: 58/16/1 (3.8) and 58/14/3 (4 Live). Without the pause section (57): 53 and 53 good; the app 50 and 49.
They see the complete, clean question text and never have to listen, so this is a ceiling, not a rival.

## Memory and call
- Graphics memory: at most 14.24 of 16 GB, so 2.1 GB always free. No growth over the hour. Lowest free normal RAM 9.8 and 9.4 GB.
- Call: 29 fps typical, no audio lost, eye contact on for both full runs.
- Loading the call before or after Qwen4 makes no difference. Qwen4 first word 1.0 s typical, 2.8 s slow end.
- Qwen4 was never needed: Gemini answered throughout.

## A possible fix for the noise problem (checked on paper only)
Keep an early reply if the interviewer's transcript gains no new words after it. On the 4 Live run: 8 of 8 whole-question replies kept, 6 of 6 half-question replies dropped, with a clear gap (0 words against 5 or more). 14 cases, one run, not built.

## Not shown
- One run per model, 3.8 always first. No human accents or a real Zoom/Meet; the noise is synthetic.
- The pauses fall between two sentences, not inside one. Second answers to split questions were graded separately, not as a pair.
- The question detector was off in both, unlike normal use.
- Three answers per run were first scored against the wrong line (an export mistake); they were found by timing and re-graded blind.
- The first call check used the wrong camera and was repeated; the figures above are from the repeat and the flights.

## Extra: Google's new transcription model as a listener (offline, 24 of tonight's questions)
| | Word errors, quiet | Word errors, noise | Final text after the speaker stops, noise |
|---|---|---|---|
| gemini-transcribe-live-1 | 1.9% | 0.0% | **0.2 s** (slow end 0.4 s) |
| Deepgram (in the app tonight) | 1.9% | 0-0.8% | words on time, but the question end is marked about 2.3 s late (4 Live run) |
| 3.1 Live, transcript only | 3.8% | 33% (3 of 12 questions with no text of their own) | 0.5 s when it had text |

- Deepgram already hears the words well, even in noise. The late part is deciding that the question has ended, and the new model does that quickly.
- Two possible fixes for the noise delay, then: the "no new words" rule above, or this model as the end-of-question signal.
- Limits: one synthetic voice, 24 questions, one run, audio straight from the file (Deepgram's went through the call). Sessions last 10 minutes at most, so the app would need to reconnect. 3.1 also picks out the question for the app, which a pure transcriber does not do. Its noise figure partly reflects text landing in the next question's window.

## Extra: what if Qwen4 freezes without crashing? (read from the code, not tested, nothing built)
- **Today:** a crash restarts Qwen4 once per meeting. A freeze is not noticed: the server is only health-checked while loading.
- Before the first word, the app gives up on that answer after 8.3 s, and tries the same frozen server again for the next one.
- In the middle of an answer there is no silence limit, only the overall one (60_000 ms).
- It only matters when Gemini is failing at the same moment.
- **Proposal:** after one missed first-word deadline, send a short health request. If that fails too, stop our own server and use the existing one restart. Add a limit for silence mid-answer. Prove it with a drill that freezes the server.
