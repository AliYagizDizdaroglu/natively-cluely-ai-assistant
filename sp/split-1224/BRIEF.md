# Limit test: can gemini-4-live decide when a long question is finished, and tell one two-part question from two questions?
EXPLORATION (plain script, one known-case calibration, one Opus review of the result). User asked for it by voice, 24 Dec ~22:05. No app code, no repo change.

## Known (night-1224/split.mjs on flight 3; night-1224/pausecalls.mjs on lab s1-s3)
- App: 12 two-part questions; pause 0.6-1.0 s = 0 of 3 split, pause 1.2-3.0 s = 9 of 9 split (it sends ~1.45 s after the first half). 6 lead-ins ("Let me ask about caching. <pause> What is...") = 0 split.
- 4 Live, present instruction, silence window 0.8 s: lead-ins right (5 of 5 "not_a_question" where it was asked). First halves that are complete questions: it called show_answer on 10 of 12, so no better than the app. It then called hand_off on 12 of 12 second halves.
- The present test is the hardest case: both halves were spoken as separate complete sentences, so the voice also said "finished". Real speakers often sound unfinished.

## Arms (same audio)
A. present lab arm b instruction (night-1224/e4/e4.mjs), silence 800 ms = control; must repeat the known result on B-section clips first (calibration).
B. new instruction: every call carries `status`: finished | unfinished (more of this question is coming), and `relation` to the previous question: new | continues (second half of the same question). Unfinished = no answer yet. Exact words up to the builder; tune on at most 6 clips NOT used in the test.
C. B with a longer silence window (try 1500 ms) only if B says finished too early.

## Fresh lines (never used before), five kinds, 12 each
1. two-part, voice unfinished: ONE sentence synthesised whole, then a pause cut in at a natural joint (1.2, 1.5, 2, 2.5, 3, 4 s).
2. two-part, first half complete (as today's trap), same pauses.
3. two separate questions, 1.5-4 s apart (must be `new`, not joined).
4. two questions in one breath, no pause (one call covering both is right).
5. long single questions, 20-35 s, with 2-3 thinking pauses and "um".
Every fourth item with the steady noise used in stress60.

## Score (ids and numbers only, never text)
Per kind: answered too early; called finished correctly and how long after the true end; second half joined correctly; two questions wrongly joined; missed. Then what the app would show under two policies: (P1) wait while 4 Live says unfinished; (P2) answer early, and when the second half `continues`, replace it with one combined answer.
