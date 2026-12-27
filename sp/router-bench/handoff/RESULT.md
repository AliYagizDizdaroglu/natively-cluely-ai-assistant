# Hand-off test, 2026-12-22 (exploration; not the frozen router bench)
Question: can 4 Live, delivering through a silent show_answer tool, replace 3.8 Live as the router? live40, 47 clips in roster order, 5-6 sessions per round, 2 rounds per arm. App guards applied (question >= 20 words, first word > Q+2 s, < 8 or > 80 words -> Gemini). The easy/hard rule is the app's own ROUTER_BLOCK_B wording.

| 2 rounds together | 3.8 Live (app prompt, speech) | 4 Live t6 (silent + tool) | t6 with speech treated as a hand-off (computed) |
|---|---|---|---|
| Easy shown | 38/40 | 35/40 | 32/40 |
| Hard wrongly shown | 2/40 (RH08, RH19) | 1/40 (RH03) | 1/40 |
| Easy follow-ups handed off | 13/14 | 14/14 | 14/14 |
| Easy answers good, g1 / g2 | 36 / 35 of 38 | 31 / 32 of 35 | 30 / 31 of 32 |
| Easy wrong, g1 / g2 | 1 / 1 | 2 / 0 (both spoken replies) | 0 / 0 |
| Full answer p50 (per round) | 2.42 / 2.30 s | 1.07 / 1.08 s | |
| Spoke instead of using the tool | n/a | 10 of 94 items, in streaks | |
| Second reply after the first | 0 | 7 items | |
| Replied before the question ended | 0 | 5 (RH07, RH09 x2, RH18 x2) | |
Anchor: app Gemini on the same easy questions, same blind batch: 20/0/0 and 19/1/0.
VAD 800 ms (t7, 1 round, 45/47 items): no early replies, but still spoke 6 times. Prompts t3, t4, t5 (raw-v1, script v1 with a misattribution flaw after early replies): spoke more or caught fewer easy ones.
Limits: t6 was chosen after trying t3-t5 on these same clips; n is small; synthetic clips, no noise, no long session, not in the app.

## After the Opus review (2026-12-22): numbers recompute; corrections to the reading
- Hard shown for t6 = 1/40 only if ANY speech in a turn sends it to Gemini. An app that showed tool text and ignored speech: easy 36/40, hard 3/40.
- The 7 "second replies" are speech split by a tool call; the two "wrong" grades judged fragments of 4-8 words, so spoken-answer quality is unmeasured.
- The app shows nothing before ~Q+1.2 s, so the gain is the FULL text only: ~1.2 s against 2.3-2.4 s.
- The harness has no 10 s cap: RE20 rep 2 (12.6 s) would be cut -> easy shown 34/40.
- raw-v1 t6 round: 17/20 easy, 1/20 hard (RH13); 3.8 also had one early reply there (RH09).
- An app prototype must: latch speech to Gemini, let a later "hard" override an early answer, handle toolCallCancellation.
Missing before replacing 3.8: event kinds saved, fresh clips, candidate context, noise, one long session, a flight.
