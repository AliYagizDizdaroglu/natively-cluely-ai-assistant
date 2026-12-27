# Job 4+5 lab test: arms, measures and pass marks (written 24 Dec 04:43, before the runs)
Audio: stress60.wav, 53 min, 96 items (A steady, B pauses, C noise, D rapid, E small talk, F long). Arms fed the SAME chunks in real time: a = 4 Live router as today, b = 4 Live doing words + end of speech + spotting + easy answers, tr = gemini-transcribe-live-1. One pass; noise of a pass = the a-arm vs the app's own two 12-23 runs.
Prompt b = the app's 4 Live prompt + question/category fields + "make no call when it is not a question" (added after a 75 s smoke in which small talk was handed off; the smoke is not scored).
Marks, "4 Live can take it" needs ALL of its row, measured on the same items as today's part:
- Words: WER within +1.0 point of Deepgram per section, technical terms (words >= 5 letters) kept within -2 points, 0 utterances lost, 0 invented. And hard answers from its words graded not worse than from Deepgram's by more than 2 of ~40.
- End of speech: end known for >= 95% of utterances in every section incl. C, median delay <= 0.8 s, false ends inside a question no more than our detector's (fixed version).
- Spotting: found >= 3.1's count - 1; invented on small talk <= 3.1's + 1; question text correct >= 95%; category agreement with 3.1 >= 85%.
- Easy answers: arm b within -2 of arm a on good answers, easy/hard choice within 2, median time within +0.3 s, spoke no more than a.
"Keep today's part" = clearly misses (more than twice the allowed gap). In between = not clear.
Reliability is described, not marked.
Change 04:46, before any scored data: with 'make no call' arm b still called a tool on 3/3 small-talk lines (A01-A03), so arm b got a third tool not_a_question. A01-A03 were seen while deciding; small talk in section E was not.
