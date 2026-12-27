# ET reliability re-check, 2026-10-13 (throwaway; no grading, no Claude calls)

## Model and docs check
- Model id `gemini-3.8-live-extended-thinking` is current (context7 /websites/ai_google_dev_gemini-api_live-api, ai.google.dev live-api/capabilities and /thinking). Documented `thinkingLevel`: low, medium, high (minimal not supported); AUDIO output; id unchanged.
- Probe before the batch (chain C02, 2 turns, LOW): both answered (48 and 61 words), first text 0.77 s, close 1000, no errors.

## Setup
- Runner `run.mjs` = live40 run.mjs adapted (chains kept in one session, 31 chains, 47 items: 20 EASY + 27 HARD; clips from live40\clips, sha-checked; answer detection 6 s quiet after >= 25 words/error, 30 s after shorter, 60 s no output, cap 150 s; 10 s gap before a follow-up; one retry on an abnormal close).
- System instruction = et10's: captured s50k system prompt + CONTEXT block + LIVE MODE block (verbatim). Context block is S1Q02's for every chain (new turns have no captured prompt; same as live40). Adds `thinkingConfig.thinkingLevel`. Key read in-process by the existing harness pattern; never printed.
- Order: LOW r1, MED r1, LOW r2, MED r2 (sequential). Files: runs\{low,medium}-r{1,2}.json + .answers.json (texts live there), summary.json, analyze.mjs, pool.mjs, batch.sh.

## Quota used
- 4 full runs + probe, 125 Live sessions, 209 usage reports; prompt 1.71 M tokens, response 82 k, thought 47 k; wall about 110 min summed. No quota or rate-limit error, 0 API error events, 0 abnormal closes (all close 1000), 0 retries, 47/47 items played in all 4 runs.

## Calibration of the error detector (analyze.mjs --calib)
Canned-apology regex on turn text (sorry|apolog* ... error), run on the 2026-09-27 et10 transcripts: et10-medium detected exactly the 5 known (S1Q02F, S1Q04, S1Q05, S1Q07F, S2Q02F) and flagged the known four-word non-answer (S1Q07) as non-answer; et10-high exactly the 2 known (S1Q04F, S1Q07); et10-low 0 and et10-live38 0 (both known 0); the morning-spike low run found 2 (S1Q02, S1Q05; memory says 2 of 10). Thoughts on those error turns p50 45 (medium) / 97 (high) / 0 (spike) vs success p50 about 650-2140. Negative control (the word "err" broken inside every turn text): 0 detected. CALIBRATION PASS. Error here = canned apology; thought tokens are reported beside it, not part of the rule.

## Results (pooled over 2 reps; per-rep in summary.json)
| arm | n | answered | sys-error | non-answer | holding line | cut-off | start p50/p90 (s) | end p50/p90 (s) | thoughts ok / err (p50) |
|---|---|---|---|---|---|---|---|---|---|
| LOW | 94 | 84 | 5 (5.3%) | 5 | 9 | 1 | 0.80 / 1.59 | 16.3 / 24.7 | 172 / 0 |
| MED | 94 | 83 | 11 (11.7%) | 0 | 11 | 0 | 0.97 / 2.07 | 17.5 / 24.0 | 208 / 37 |
| LOW EASY | 40 | 39 | 0 | 1 | 1 | 0 | 0.76 / 1.23 | 16.1 / 20.8 | 142 / - |
| MED EASY | 40 | 40 | 0 | 0 | 0 | 0 | 0.97 / 1.28 | 17.6 / 22.5 | 246 / - |
| LOW HARD | 54 | 45 | 5 | 4 | 8 | 1 | 0.97 / 2.06 | 17.4 / 25.3 | 189 / 0 |
| MED HARD | 54 | 43 | 11 | 0 | 11 | 0 | 0.95 / 2.25 | 17.4 / 28.2 | 140 / 37 |

Per rep (answered / error / non-answer): LOW r1 42/2/3, LOW r2 42/3/2, MED r1 41/6/0, MED r2 42/5/0. Failures (error + non-answer): LOW 10/94 (10.6%), MED 11/94 (11.7%).
Start = first output of the answering turn (>= 25 words or the error turn) after the clip's end, which includes about 0.7 s of digital tail silence in the clips. End = last output-transcript text of the item. Cut-off = interrupted or output overlapping the next question or the 150 s cap.

## Versus 2026-09 (et10, 10 hardest scenario50 items; different item set)
| | 2026-09 | now |
|---|---|---|
| LOW system-error | 2/20 (10%) pooled (spike 2/10 + ET10 0/10) | 5/94 (5.3%) errors; plus 5 non-answers |
| MED system-error | 5/10 (+1 four-word non-answer) | 11/94 (11.7%), 0 non-answers |
| real-answer start p50 LOW / MED | 6.2-6.7 s / 11.5 s | 0.80 s / 0.97 s |
| thought tokens on success (p50) | 2,000-5,900 | about 170-210 |
| thought tokens on error | 0-193 | 0-85 (p50 0 LOW, 37 MED) |

## Error ids (E = apology, N = non-answer)
RH06 low-r1 E, med-r1 E; RH10 low-r1 N; RH11 low-r1 N, low-r2 E; RH19 low-r1 E, low-r2 E; RH14 low-r1 N, med-r1 E, low-r2 N, med-r2 E; RH12 med-r1 E, med-r2 E; RH16 low-r2 E, med-r2 E; EF02 med-r1 E; RH07 med-r1 E; RH20 med-r1 E; RH05 med-r2 E; RH13 med-r2 E; RE10 low-r2 N. Cut-off: RH13 low-r1 (output overlapped the next question). All 16 apologies are on HARD-route items (EF02 is a HARD-route follow-up); EASY-route items: 0 apologies in all 4 runs, one EASY non-answer (RE10 low-r2).
Non-answer = one 8-10 word holding line, then silence for 30 s (RH10, RH11, RH14 low-r1; RE10, RH14 low-r2). Error turns follow a holding line in most cases (a holding line precedes the apology on 13 of 16).

## Not shown / caveats
- Answer quality was not graded; "answered" means >= 25 words, not correct.
- The live40 HARD items are not the s50 hardest items, and the clips are SAPI voice: the speed and thought-token differences against 2026-09 may be item set, model-side change, or both; this run cannot separate them. Success thoughts are far lower than in 2026-09 while start times are about 8x faster, so the model now often answers without the long think.
- Context block is S1Q02's for all chains. MED vs LOW error difference (11 vs 5 of 94) is suggestive, not tested; two reps, items repeat across reps (RH14, RH12, RH16, RH19, RH06 recur).
- Reps ran back to back within about 2 hours: time-of-day effects confounded with level (as in 2026-09).
- Usage-to-turn attribution assumes the usage report follows its turn's text (as in et10).

## Addendum 2026-10-13 (late): BARE arm, 1 rep, plus apology detectability
Arm BARE = plain `gemini-3.8-live`, NO thinkingConfig (run.mjs `--level bare`; everything else identical: 31 chains, 47 items, same system prompt/context, clips, waits). Files: runs\bare-r1.json, bare-r1.answers.json (same format as low/medium), bare-r1.console.txt; detect.mjs added. 47/47 played, 0 abnormal closes, 0 retries, 0 API errors.

| arm | n | answered | sys-error | non-answer | holding line | cut-off | start p50/p90 (s) | end p50/p90 (s) | thoughts ok (p50) |
|---|---|---|---|---|---|---|---|---|---|
| BARE | 47 | 46 | 0 | 1 (RH13) | 1 | 0 | 0.89 / 1.43 | 4.3 / 6.9 | 252 |
| BARE EASY | 20 | 20 | 0 | 0 | 0 | 0 | 0.87 / 1.37 | 4.2 / 6.4 | 256 |
| BARE HARD | 27 | 26 | 0 | 1 | 1 | 0 | 0.95 / 1.43 | 4.4 / 7.1 | 219 |

Note: BARE answers end about 4x sooner than LOW/MED (end p50 4.3 s vs 16-17 s), i.e. much shorter answers; length/quality not graded. n=1 rep: 0 of 47 cannot be compared with 5/94 and 11/94 with any power.

Apology detectability (clip end -> first output-transcript text that, cumulatively, contains the canned apology; same regex as the detector):
| arm | apologies | detect p50 / p90 (s) | per item (ms) |
|---|---|---|---|
| LOW (2 reps) | 5 | 6.3 / 11.1 | RH06 4596, RH19 12947, RH11 4279, RH19 8446, RH16 6309 |
| MED (2 reps) | 11 | 6.7 / 8.5 | EF02 7238, RH07 8500, RH06 4992, RH12 6686, RH14 7163, RH20 9051, RH05 2943, RH12 5238, RH13 7044, RH14 4913, RH16 6662 |
| BARE | 0 | - | - |
Not shown: BARE answer text/quality; one rep only; same S1Q02 context for all chains.

## Addendum 2026-10-14: HIGH arm, 2 reps (harness copy run-high.mjs)
run.mjs untouched (sha 4fcfd5de... re-verified after). HIGH ran from run-high.mjs = run.mjs with ONLY line 33 widened to accept 'high' (diff + both sha256 in high-harness-diff.txt). Same 47 items, chains, system prompt, clips, waits; sequential; runs\high-r1 / high-r2 (.json, .answers.json, .console.txt); analyze output in high-analyze.txt, detect output in high-detect.txt, pooling in pool-high.mjs. 47/47 played both reps, 0 abnormal closes, 0 retries, 0 API errors.

| arm | n | answered | sys-error | non-answer | holding line | cut-off | start p50/p90 (s) | end p50/p90 (s) | thoughts ok / err (p50) |
|---|---|---|---|---|---|---|---|---|---|
| HIGH | 94 | 75 | 7 (7.4%) | 12 | 20 | 1 | 0.86 / 8.34 | 15.7 / 24.6 | 226 / 0 |
| HIGH EASY | 40 | 35 | 1 | 4 | - | - | - | - | - |
| HIGH HARD | 54 | 40 | 6 | 8 | - | - | - | - | - |

Per rep (answered / error / non-answer): HIGH r1 37/2/8, HIGH r2 38/5/4. Failures (error + non-answer): 19/94 (20.2%) vs LOW 10.6%, MED 11.7%. Start/end here = all items with a start / an end; answered-only: start 0.76 / 6.48 s, end 16.7 / 28.9 s.
Error ids: r1 RH05 (also cut-off), RH16; r2 RH03, RH04, RH17, RH15, RE20 (EASY). Non-answer ids: r1 RE05, RH06, RH10, RE10, RH12, RH13, RE16, RE20; r2 RH11, RH14, RH16, RH20. HIGH is the first arm with an EASY-route apology (RE20) and has 4 EASY non-answers.

Apology detectability (HIGH, 2 reps, 7 apologies; same method): detect p50 / p90 = 5.0 / 8.6 s; per item (ms) RH05 2596, RH16 6327, RH03 1739, RH04 5046, RH17 11541, RH15 3851, RE20 6587.

Not shown: quality not graded; n=2 reps, rate difference vs LOW/MED not tested; time-of-day confounded (HIGH ran last); same S1Q02 context for all chains.

## Addendum 2026-10-16: BARE rep 2 (bare-r2)
Same invocation as bare-r1: `node run.mjs --level bare --name bare-r2` (run.mjs sha 4fcfd5de, unedited). A first foreground attempt hit the 10-min tool timeout and was killed mid-run; it was discarded and the run restarted from scratch in the background (the only run kept). 47/47 played, 0 abnormal closes, 0 retries, 0 API errors. Output: bare-r2-analyze.txt.

| arm | n | answered | sys-error | non-answer | holding line | cut-off | start p50/p90 (s) | end p50/p90 (s) |
|---|---|---|---|---|---|---|---|---|
| BARE r2 | 47 | 45 | 0 | 2 (RE10, EF05) | 1 | 1 (RH05) | 0.97 / 1.27 | 3.5 / 4.8 |
| BARE r1 | 47 | 46 | 0 | 1 (RH13) | 1 | 0 | 0.89 / 1.43 | 4.3 / 6.9 |

EASY ans 19/20, HARD ans 26/27 in r2. Not shown: quality ungraded; 2 reps, 0 apologies in 94 BARE turns; non-answer ids differ between reps. A first killed attempt used some quota before the clean run.
