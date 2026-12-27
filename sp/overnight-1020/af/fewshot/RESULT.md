# Few-shot Live spike (F1) — 2026-10-21, report-only

F1 = S5 Live baseline system (B0, sha12 a4fa029cb80e) + 3 worked Q→A examples on non-live40 topics (generator, TCP/UDP, Postgres expand-contract); F1 sha12 c3684b62a4c1, 588 words vs 374.
Run fs-F1r1 via et-relcheck run-app.mjs (gemini-3.8-live, bare, 31 chains, exit 0). Compared with af-B0r2 (run 2026-10-21 early; not re-run).
Scorer: af\live-r2\score-live-fs.mjs (copy of score-live 227794e9f439, only the L1 system pin changed). Blind export 41 answers (B0 20, F1 21).
Graders: 2 x claude-opus-5-5 pinned, --setting-sources project,local, memory ABSENT (g1 05e886e6, g2 90c5d1c0), 41/41 valid.

| | B0 | F1 |
|---|---|---|
| acceptable / weak / wrong (S, n 19) | 19 / 0 / 0 | 17 / 2 / 0 |
| words p50 / p90 | 38 / 44 | 39 / 58 |
| first text p50 / p90 ms | 572 / 681 | 600 / 790 |
| speech end p50 ms | 1832 | 2351 |
| "To ..." openers | 1 | 0 |
| answers reusing example content | 0 | 0 |

S5 bars: LB3 (words) FAIL, the rest pass -> INCONCLUSIVE; by the user's L1 standard (any acceptable -> weak = regression) it is a regression.
New weak: RE18 (both graders: says plain reset keeps changes staged — factual error), RE13 (g1: adds "both require retraining" — overstated).
"Too short" delivery notes hit both arms alike (B0 5 items, F1 6).
Conclusion: examples did not shorten or sharpen Live answers; they lengthened the tail and added two content slips. Not pursued.
