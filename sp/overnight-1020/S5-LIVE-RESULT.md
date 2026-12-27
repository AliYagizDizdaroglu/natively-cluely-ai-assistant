# S5 Live answer-first (B0 vs L1) re-run: RESULT — PASS (2026-10-21 08:2x local)

Registration: plan rev 2a §4-5 + AMENDMENT-S5-live-r2.md rev 2 (sha 1b7c26a8…ae70), written and re-checked BEFORE the
re-run. Runs: et-relcheck run-app.mjs (4359bb7e8824) --level bare, plain gemini-3.8-live, 47 turns / 31 chains per arm,
B0 then L1 back to back (00:41-01:40Z). Run shas: af-B0r2 990942b99313, af-L1r2 86457eeb21d6. Scorer af\live-r2
(score-live 227794e9f439, Opus-reviewed + re-reviewed). Graders: 2 x claude-opus-5-5, --setting-sources project,local,
blind (1 file, 40 answers), g1 alone then g2; both exit 0, PINNED, memory ABSENT (launch records + check-grader-memory).

| Bar / guard | B0 | L1 | Need | |
|---|---|---|---|---|
| LB1 new wrong | wrong [] | wrong [] | 0 new | PASS |
| LB2 acceptable over S (n 19) | 19 | 17 (2 weak) | >= B0 - 2 | PASS (at the edge) |
| LB3 words p50 over S | 38 | 30 | <= 32.3 | PASS (p90 44 -> 48, reported) |
| LB4 first text p50 (from clipEnd) | 572 ms | 561 ms | <= +300 ms | PASS |
| LG5 garbled tokens | | 0 | 0 | PASS |
| LG6 HARD routed EASY | 2 | 1 [RH04] | <= 6 | PASS |
| LG7 EARLY-END turns | 1 [RH14] | 0 | <= B0 + 1 | PASS |
| LG8 "To <verb>" openers (EASY-routed) | 1 of 20 [RE18] | 0 of 20 | <= B0 + 1 | PASS |

Reading:
- The user's complaint (RE18's "To <verb>…" opener) appears in B0 again and is gone in L1. With 1 vs 0 at n = 20 this is
  NOT proof the opener is fixed (amendment RC11): a PASS means no quality/latency loss with the new sentence.
- L1 is shorter (p50 38 -> 30 words, -21%) and as fast. Quality: 2 answers moved acceptable -> weak, 0 wrong; that is
  inside the registered slack (-2) but at its edge.
- The first run's RH14 silence happened in B0 this time: it is not caused by L1.
- Power: 1 rep, n = 19; a PASS earns a smoke and a watched flight, not a quality claim (plan §4).

Next (plan §5: PASS -> smoke, then a watched flight): shipping = edit l20d/instruction.txt and regenerate
routerInstruction.ts in MAIN. r3 is registered on ea9cfa60 with router instruction e29bf3810128, and AMENDMENT-r3 F10 says
an answer-first landing needs a full addendum + Opus re-check -> USER DECISION: fly r3 as registered first, or fold L1
into r3 via that addendum.
