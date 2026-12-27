# Gemini Live models as the answerer: final comparison (2026-12-18)

**Verdict: none of the three Live models can answer medium or hard interview questions. Keep the current setup:**
- the 3.5/3.1 flash-lite pipeline answers;
- Qwen is the offline backup;
- Live stays the ear and the router.

All three Live models land at about one acceptable answer in three on medium and hard questions. The app's Gemini pipeline gets 82–85%, and Qwen gets 64–67%. Live 1 is the fastest and most reliable of the three, but it is not more accurate than the 3.8 Live router we use now. It also scored lower on easy questions (9 vs 14 of 20, a small sample), so there is no case for replacing the router with it.

## The table

Bench: the same 126 graded questions in every column (60 hard, 46 follow-ups, 20 easy; MH = the 106 medium-and-hard ones), replayed as audio. Grading: blind, Opus 5.5, 3 graders per answer. "Acceptable" = the share of questions graded acceptable; a missing answer counts as not acceptable.

| | **Live 1** (`gemini-live-1`) | **4 Live** no thinking | **4 Live** MEDIUM thinking | **3.8 Live** (today's router) grouped | **3.8 Live** 12-05, one session per chain | **Qwen3.8 27B** (the backup before 12-09; answers recorded 12-04) | **App's Gemini** (answerer) |
|---|---|---|---|---|---|---|---|
| Tested | today | 12-17 | 12-17 | today | 12-05 | in every batch | in every batch |
| **MH acceptable** | **36%** (38/106) | 36% | 37% | **32%** (34/106) | 32% | 64–67% | 82–85% |
| Hard acceptable | 23% | 20% | 37% | 15% | 17–20% | 63–73% | 85–88% |
| Follow-ups acceptable | 52% | 57% | 37% | 54% | 48–52% | 57–67% | 78–85% |
| Easy acceptable | 45% | 60% | 55% | 70% | 55–65% | 90–100% | 100% |
| Wrong answers (MH) | 1 | 3 | 32 | 4 | 2–4 | 6–9 | 0 |
| Missing answers (of 126) | 0 | 0 | 2 | 5 | 2–3 | 0 | 1 |
| Holding lines ("let me think…") | 0 | 0 | 56 items (plus 38 short answers) | 0 | 0 | — | — |
| First word after the question, p50 / p90 | **310 / 524 ms** | 309 / 513 ms | 424 / 25,144 ms | 529 / 1,297 ms | 861–934 / 1,603–1,702 ms | ~2.8 / 3.45 s | 4.1 / 12.2 s |
| Started answering before the question ended | 20 | 17 | 12 | 21 | 7–8 | — | — |
| Dropped connections / retries | 0 / 0 | 0 / 0 | 6 abnormal closes, 2 retries, 1 chain lost | 0 / 0 | 0 / 0 | — | — |
| Free-tier limit | ~20 sessions/day (held today at 19) | free | free | free | free | local | free tier |

How to read it:
- "Weak" is the most common grade for every Live arm except 4 Live MEDIUM: 63–67 of 106 MH answers. (4 Live MEDIUM: 39 acceptable, 33 weak, 32 wrong.) The answers are mostly on topic but shallow: generic, short of the specifics the question needs. They are not mostly wrong.
- The latency clocks differ between the columns: Live is timed from the end of the audio, while Qwen and the app's Gemini are timed from the request. So compare speed within the Live columns only.

**Correction (2026-12-18, user caught it): the Qwen column is the OLD backup.** The bench reuses Qwen answers recorded on 12-04 with Qwen3.8 27B Q3 on Ollama. The current backup is Qwen4 (GSQ Q2_K_XL on llama.cpp). It replaced Qwen3.8 on 12-09 (sp/q4-1209/REPORT.md, its own 376-answer blind batch):
- first word p50 / p90: 1,009 / 2,701 ms, against 3,071 / 3,650 ms for Qwen3.8;
- acceptable answers: 271 against 248;
- wrong answers: 13 against 17.

So today's backup is about 3x faster than this table shows, and somewhat more accurate. Qwen4 has not been run on this 126-question bench, so it has no exact column here. Its lead over the Live models is at least as large as the table's Qwen column shows.

## Are the batches comparable?

- **The anchors held:** Qwen and the app's Gemini sit in every batch with the same answers. Their scores move by at most 2 points:
  - the app's Gemini: 85% (12-05), 84% (12-17), 82% (today);
  - Qwen (mean of its two samples): 66%, 64%, 66%.

  So grader drift is small next to the gaps in the table.
- **Grouping didn't change the totals:** 3.8 Live scored 32% MH both in today's shared sessions and in 12-05's one session per chain. That is why Live 1, run the same grouped way, can be set beside 4 Live's per-chain numbers.
- **But grouping moves points between question sets:** in a shared session, each later question uses the first question's background context. That affected 63 of 65 later chains, so questions that depend on prep notes get less of their own context.
  - 3.8 Live on the holdout set (invented figures in the prep notes): 8 and 6 of 44 per chain, 1 of 44 grouped. Live 1 grouped also got 1 of 44.
  - Grouped 3.8 Live gained on the other sets instead (live40 29 vs 19–23 of 43), so its total stayed the same. Live 1 has no per-chain run, so its own shift is unknown: its live40 is the lowest of the Live arms (18 of 43), its scenario50 the highest (28 of 39).
  - So grouping changes Live 1's per-set scores in ways this bench cannot separate. Its total is still the useful number, and even a holdout score several points higher would stay far below Qwen (27–31 of 44) and the app's Gemini (38–40 of 44).

## Compare and contrast

- **Accuracy:** a tie. Live 1, 4 Live and 3.8 Live sit at 32–37% MH, and the difference between Live 1 and 3.8 Live, run the same way, is 4 points. The 4 points (4 questions) cannot be told apart from noise with one sample each (see Not shown). The gap to Qwen (about 30 points) and to the app's Gemini (about 48 points) does not depend on which Live model it is.
- **Thinking doesn't rescue it:** 4 Live with MEDIUM thinking lifted hard questions to 37%. It paid with 32 wrong answers, holding lines in 56 items, and a p90 of 25 s.
- **Live 1's real strengths:**
  - it is the fastest, at 310 ms p50 (4 Live with no thinking is equal);
  - it answered all 126 questions, with no holding lines and 1 wrong answer.
  This is a dependable ear/router profile, not an answerer profile.
- **Easy questions:** these are the router's job. 3.8 Live scored 55–70% (11–14 of 20), Live 1 45% (9 of 20), 4 Live 55–60%. With n = 20 this is a lean, not proof, but nothing here argues for replacing the router.
- **Early starts:** in shared sessions both models started answering before the question ended in about 1 in 6 questions (20–21); per chain, 3.8 Live did it in 7–8 and 4 Live in 12–17. Grouping may cause part of this. The app's turn logic already guards against it.

## Suggestions

1. **Close "Live as the answerer" for medium and hard questions.** It's now three models and five Live arms all at about 1/3, against 82% for the app's Gemini. Re-open only if a new Live model reaches at least 60% MH on this bench.
2. **Keep 3.8 Live as the router for easy questions.** Live 1 is faster, but on 20 easy questions it scored no better (9 vs 14).
3. **Optional:** a Live 1 ear flight, to see whether its speed and zero-hole record help the ear. That is the only role where its strengths matter. It needs your decision and counts toward the 3-flights-per-quota-day limit.
4. **Re-test cheaply:** run.mjs (one chain per session) plus this grading home re-test any future Live model in about 2.5 h, with one grading batch of about 15 min.

## Not shown

- Live 1 and grouped 3.8 Live have one sample each. On 12-05, 3.8 Live's two per-chain samples scored the same (34/106 each), and Qwen's two samples differ by 0–2 questions. A 4-question gap between two single samples is not distinguishable from noise.
- Live 1 was not run one session per chain, because the daily limit made that impractical. Grouping gave later chains the first chain's background context, which shifts its per-set scores (above).
- No live in-app flight: this bench replays recorded audio through the Live API with the captured prompts. It does not test the app's own turn logic, the router hand-off or the ear role.
- 4 Live's numbers come from a different grading batch. The anchors say the drift is ≤2 points, but its rows are not graded side by side with Live 1.
- The latency clocks differ between the Live columns and the app/Qwen columns.

Sources:
- today's results: `sp/lv-live1/tally.out.txt` and `tally.json` (`perSample`);
- 4 Live: `sp/lv-4live/tally.json`;
- 3.8 Live per chain: `sp/lv-1205/tally.json`;
- the grouping check: `sp/lv-1205/sysdiff.mjs`.
