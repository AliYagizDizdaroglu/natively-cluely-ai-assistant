# SPIKE-LIVE-REPORT (throwaway, lab-only, nothing committed)

Verdict: T did NOT measurably change Live openers, and routing is too noisy to read a shift. No T2 was run (reason below).

## Setup
- Runner: `run-spike.mjs` mirrors bundle-1 `run.mjs` (same engine.mjs, clips, substitute context a9c0caf8ada9, in-process key, gemini-3.8-live), live40, 47 clips per pass. Order B0r1, Tr1, B0r2, Tr2. All 4 passes played 47/47, 0 reconnects, 0 unplanned closes, none stopped.
- Quota: the kit has no quota check (none found in run.mjs/common.mjs/engine.mjs). Used 4 sessions x 47 clips; no quota-style close observed. T-r2 had 11 NONE items (no text) without any close event, so it was silent degradation, cause unknown.
- B0 = MAIN's current instruction (sha12 e29bf3810128). Decision block e11c240063ea in both arms (verified).
- Replaced sentence: "Open with substance, not with a restatement of the question."
- T wording: "Your first sentence is the answer itself, with its key reason; never restate or paraphrase the question first, and never open with 'To <do what was asked>, you can'. This decides only how the answer opens, not its length." T instruction sha12 706e838c0874.

## Table (easy-routed = classified EASY on time by the app's classifier; text = decider turn)
| run | easy-routed | restating | words med/p90 | HARD->EASY | EASY->HARD | LATE | NONE | first-text ms med (easy) |
|---|---|---|---|---|---|---|---|---|
| B0 r1 | 19 | 13 | 28/41 | 2 (RH04,RH18) | 2 (RE08,RE06) | 3 | 0 | 523 |
| T r1 | 15 | 11 | 30/40 | 0 | 0 | 10 | 0 | 429 |
| B0 r2 | 23 | 11 | 33/46 | 6 (RH08,RH06,RH09,RH12,EF06,RH18) | 0 | 8 | 0 | 481 |
| T r2 | 16 | 11 | 27/35 | 4 (RH04,RH08,RH06,RH09) | 1 (RE08) | 6 | 11 | 546 |
Garbled router tokens: none in any run.

Items easy in BOTH arms: rep1 n=13, restating B0 10 vs T 9; rep2 n=12, B0 6 vs T 8. Words median rep1 28 vs 30, rep2 31.5 vs 28.
Literal "To <verb>" openers (any item): B0r1 1 (RE18), T r1 0, B0r2 0, T r2 0.

## Calibration (metric a)
- "How do I undo my last commit in Git but keep my changes?" + "To undo your last commit in Git while keeping your changes, you can use..." -> restate=true (share 0.8, To-opener).
- Same question + "Run git reset --soft HEAD~1, which moves the branch back..." -> restate=false (share 0.4).

## Reading
- The share-based metric is dominated by definitional questions ("What is a Docker image?" -> "A Docker image is..."), which must contain the subject; those count as restating under the pinned rule in both arms. It cannot separate padding from a natural definition, so the 11/15 vs 13/19 numbers say little.
- The padded form the user cited ("To undo..., you can ...") appeared once in 4 passes (B0 r1 RE18); T removed it there (RE18 T: "You use `git reset --soft HEAD~1` ..."), but n=1 and B0 r2 never showed it, so no effect can be claimed.
- Routing: B0 alone moved HARD->EASY from 2 to 6 between reps (pure drift). T r1 0 / T r2 4 is inside that range; T is not shown to shift routing, nor to be safe (n=2 reps, 27 HARD items, high variance). LATE counts also swing 3-10, so routing differences are not attributable.
- Latency: first-text median 429-546 ms in all runs; no cost visible.
- T2 not run: the failure of the test is the metric and the noise (B0-vs-B0 drift exceeds any T difference), not the wording; a second wording could not be distinguished either. A useful next step would be a how-to-class item set (where the "To <verb>, you can" form occurs) and a metric restricted to it.
- Not covered: how-to / HARD-routed answers are not seen here (HARD goes to the pipeline); substitute context, not the registered one; TTS clips, not live audio.

Files: `runs/*.json` (raw events), `live-pairs-for-review.md`, `score-spike.mjs`, `run-spike.mjs`, `chain.out.txt`.
