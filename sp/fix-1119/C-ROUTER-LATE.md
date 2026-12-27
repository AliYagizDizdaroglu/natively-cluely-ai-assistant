# C. Why the router was "late" on 11-17 (read-only finding, 2026-11-19 12:0x)

Mechanism (electron/services/routerArbiter.ts:213-228, 452-455): the router has DECIDE_MS = 2000 ms from the question (q) to give
its first word. No first word by then -> decision row 2: the pipeline answer is released and shown; the line says `late` if a
router turn's first word (or arrival) came after the deadline, else `no-router-turn`. Nothing is lost: the pipeline answers.

Recurring, not a regression (same reader over the b1 runs' debug logs):

| Run | late | no-router-turn | easy shown | hard | late first word p50 / max (ms) |
|---|---|---|---|---|---|
| 10-13 r2 | 10 | 3 | 19 | 17 | 2192 / 2794 |
| 10-23 r3 | 7 | 2 | 22 | 18 | 2656 / 3108 |
| 11-02 r4 | 12 | 0 | 23 | 13 | 2496 / 2906 |
| 11-04 r6 | 15 | 4 | 18 | 12 | 2260 / 4927 |
| 11-17 | 14 | 2 | 19 | 14 | 2779 / 4853 |

On time, the router's first word comes at p50 ~1.3 s (easy and hard alike); the late ones come at 2.0-4.9 s.
11-17: 10 of the 14 late turns had live_words=1 (most likely a late one-word HARD verdict -> pipeline anyway, not verified: the
Router line does not log the text); 4 had 13-38 words (a Live answer that came too late to be shown).
Cost today: ~4 turns per flight shown by the pipeline instead of Live; no answer lost.

Possible lever (NOT built, not measured): DECIDE_MS 2000 -> 3000 would have caught 8 of the 14 (3500: 11), but the pipeline answer
is held until the decision on these turns, so every late/hard turn could wait up to +1 s longer. Needs a replay of recorded
router timings before any change. Lower priority than A/B.
