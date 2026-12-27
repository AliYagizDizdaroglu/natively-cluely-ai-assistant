# Lab runner for task 1 (25 Dec)

**Ready. The full run was not started.** No independent review yet.

## Files (lab/)
- `run.mjs <lines|lines-b> <label> [--only ids] [--max N] [--slot S]`, run through `../../../live4-router/launch/run-with-main-env.mjs`. Bundles the app's session and energyVad from llama-b's working tree into `build/app.cjs`.
- `score.mjs <label...>`, `fakes.mjs`, `raw/<label>.jsonl` (call text is in the `text` field, never printed).

## Calibration (fakes.mjs, 118 lines)
| fake | verdict | marks failed |
|---|---|---|
| always "question" | FAIL | non-questions 50/50, openers 0/4 |
| always "no" | FAIL | rejected questions 0/28, lead-ins 0/10, openers 0/4 |
| perfect | PASS | none |

Not calibrated by a fake: noise mark, quota and spoken counts (no fake made them fail); VAD-based attribution (seen only in the live try).

## Live try (`try1`: Q22, N02, L02, O02, P02, S02; about 3 min)
- **API accepted the three-tool setup:** up in 960 ms; hand_off, show_answer, not_a_question all called, with the notes filled.
- 8 calls, delay p50 1.16 s, max 1.31 s. 3 sessions, 0 quota closes.
- O02 handed off. P02, S02: two calls each. Q22 cut: reconnected in 1.0 s, call still came. N02: "no".
- **L02 (lead-in): the model spoke aloud instead of calling.** The turn did not end within 8 s, the app dropped the session (`spoken-stuck`) and the standby took over. The mark reads this as a lost second half.

## Full run
- Set A: 152 utterances x 26 s, about 66 min; about 35 sessions (a new one every 5 calls, plus spoken turns and 2 cuts; estimate).
- Set B (only after a miss): 100 utterances, about 43 min, about 22 sessions.

## Choices made here
- Cut lines are apart, so the questions mark is over 28 lines with the same 1 miss allowed.
- Fillers = non-questions of 1-2 words (exactly 15 in set A). The noise mark covers 33 noisy non-filler, uncut lines.
- The deaf-session reopen rule is copied into run.mjs (`spotter.ts` did not exist): 2 lines of 4+ words with no call, pause 2 min, doubled.
- Lead-in "second half" = a question call whose voice stop is after the second part's start (found from the wav).

## Concerns
- Noise plays only while a noisy line plays; between lines it is digital silence. Easier than a flight, and the voice stop can sit at the end of the noise.
- Not exercised live: rotation after 5 calls, the reopen rule, a quota close, a set-B run.
