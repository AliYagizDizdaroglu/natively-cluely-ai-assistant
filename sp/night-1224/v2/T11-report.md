# T11 report: an assumed stop in noise (commit 330c3ebf)
**Changed:** `services/spotter.ts` (assumable, assumeStop, swallow and resume, late-call use-up; voice() now returns pass/swallow); `main.ts` (onAssumedStop, onSpotterResume, spotVoice returns boolean). interviewerTurn.ts unchanged (speech(false, at) was enough). Tests: spotter, spotter.wiring, main.v2Wiring, LiveRouterSession.refuse (two new deps).
**C01 (test clock, speech end = 0):** before +5.10 s (log 53.48). After: call +1.36, Finalize at once, final +1.53, dispatch +1.93.
**Failing first:** 7 of the new wiring tests, e.g. `expected [] to deeply equal [ 1798163567382 ]` (no Finalize).
**Mutants:** 18, all killed after adding tests. **Tests:** 25 files, 554 passed, 66 skipped before the last test was added; spotter + v2Wiring 148 passed after it. tsc electron 6 known, root 0.

## Choices beyond the brief (decide)
- "No usable stop" = no detector stop in the last 3 s (STALE_STOP_MS), or the voice came back with new words. A younger stop keeps today's rule; without this, late calls cut the next utterance in a clean room.
- "New words" = an interim after the first final since the call, or 1 s after it (interims 77 ms after the call are old audio).
- A call for a dispatched turn that never had its own call, or with no words since that dispatch, is used up (not kept).

## Simulation (review-T47-sim, 85b05310 vs this; harness given the two new deps)
- Clean ear, ear misses, Groq dead, cuts, candidate talks: identical answered, Groq and wrong-turn counts.
- Noise: answered 8515 to 8514 (Groq dead 8482 to 8481), Groq requests +65. Everything-bad: answered +266, the one double gone.
- **Worse:** wrong-turn marks: late calls + noise 17 to 24 (statements answered 3 to 7); everything-bad 13 to 41.
- The sim's noise is a missed stop, not C01's long stuck detector; it does not measure the speed gain.

## Not exercised
Live app, real Deepgram Finalize answer in noise, real 4 Live; Deepgram returning nothing to the Finalize (only the 1 s guard covers it); junk words from noise (voice comes back, holds as today); a mode or version switch during an assumed stop.

## Accident
A mutant script run from the shared scratchpad imported a leftover `types.py` (the one T4 reported), which edited `electron/preload.ts`. Reverse-applied; the file has no diff. The `types.py` is still there; run scripts with `python -I` from a subfolder.

## Review fixes (review-T11 F1-F3), commit 5da61e49
Replaces above: a late call is used up only with no words since the last dispatch, the first under 1 s old, or a final under 3 s old with nothing since and no final in the open turn; assumed stop at call - 600 ms. Tests: spotter, interviewerTurn, main.v2Wiring 486 passed, 66 skipped; tsc electron 6, root 0. Sim wrong-turn marks: late calls 17 to 22, everything-bad 13 to 17.
