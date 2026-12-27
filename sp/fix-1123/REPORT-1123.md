# Report 2026-11-23

**The header fix works.** Today's flight scored **41/6/0** in-app (second grader 40/7/0), the same total as 11-22 (41/6/0). For the first time, no answer lost a point on delivery. Every miss was a content miss. The commands-and-flags prompt rule was benched: it had no effect, so it is **not** shipped.

## Flight 14:45 (header fix 199d7a30) vs 11-22

| | 11-22 | 11-23 |
|---|---|---|
| In-app (g2 / g1) | 41/6/0 · 41/6/0 | **41/6/0 · 40/7/0** |
| Answers with delivery 0 | 3 (header leaks) | **0** |
| Header / marker / flag / backtick leaks | 3 / 3 / 1 / 0 | **0 / 0 / 0 / 0** |
| Bare 3.5-lite HIGH · 3.1-lite LOW | 27/4/0 · 25/6/0 | **29/2/0 · 29/2/0** |
| Captured-high | 37/7/0 | 40/2/0 |
| TTFT p90 | 7.0 s | **6.1 s** |
| Hedge wins 3.5-lite / 3.1-lite | 25 / 24 | 43 / 6 (Gemini was less loaded) |
| Automatic gates | STT + length FAIL | **all PASS** |
| Qwen after the app's filters | 39/8/0 | 38/6/2 (n 46) |

- **Misses (all content):**
  - RH03: MLflow misplaced as a drift-monitoring tool.
  - RH04: vague.
  - RH09: generic.
  - RH12: conflates sliding window with token bucket.
  - RH17: misplaced tools.
  - RH19: ignores cold starts; also weak in both bare arms, so it's the model.
  - RH20: Azure App Service instead of AKS.
- **What this means:** the remaining loss is model knowledge on specific sub-parts, the same plateau as before. The pipeline lost no points today.

## Smoke 13:40: 6 PASS, 1 FAIL
- **RH19 was lost** during the deliberate ear-mute drill, when Live is silenced.
  - The backup detector returned the previous question's text, and dropping it as stale was correct.
  - RH19's own turn was then closed as "not a question". This is a known defect class whose fix was proposed but never built.
- **Not caused by today's change,** which only touches the answer text filter. I flew anyway, per the 11-19 precedent.

## Scan of all stored answers (no quota)
- **Scope:** 900+ answers from every route (app, bare models, Live, Qwen).
- **Result:** no other hidden filter defect. In the app's answers, the only recurring problems were the 11-22 headers (now fixed), RE18's flags and RH09's length.

## Commands-and-flags prompt rule: INCONCLUSIVE, not landed
- **Registration:** reviewed by Opus three times and frozen before any call.
- **Bench:** 212 answers on both models, 4 Opus graders.
- **The rule did not work:** flags appeared in 19 of 20 treatment answers, against 18 of 20 in the control.
- **The precondition failed:** the bench graders accepted RE18 in 20 of 20 control answers, while flight graders marked it weak in 3 of 4 flights. The graders disagree about spoken flags, so this bench can't validate a fix.
- **No harm:** non-RE18 acceptable 84 vs 79 of 86, words +5%.
- **Code:** kept on branch `fix/b1-1123-commands` (caa4b045), unlanded.
- **Deviation (mine):** I started the bench calls in parallel with the Opus code review of the bench, instead of after it. The review found the call path correct, so I let the data stand. A strict re-run wouldn't have fit today's quota together with the flight.

## Inkling 2 Mini
- **Still waiting.** No new Ollama release since 10 Nov (checked 15:36). Ollama's own page says the model needs "a Mac with 32GB+ memory or a DGX Spark". llama.cpp support is still a draft.
- **Watcher:** re-enabled, next check 22:30.

## Commits (MAIN, not pushed)
- 31d76f3d: today's pass record (flight plus bench) and its INDEX row.

## Not shown
- 47 questions per flight: a one-point difference is noise.
- The 15:26 grading had a less-loaded Gemini (43 of 49 won by 3.5-lite), so the speed gain is partly load.
- The not-a-question close (RH19) can lose a question whenever Live is down. Fixing it is the next pipeline candidate.
- RE18's flags remain a grader-consistency question, not a solved model issue.
