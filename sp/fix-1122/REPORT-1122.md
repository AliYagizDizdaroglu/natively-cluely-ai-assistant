# Flight 22 Nov 10:30: before (11-21) vs after (11-22)

**Verdict:** delivery is clean, with 0 backticks in any answer. In-app scored **41/6/0 against 43/4/0**. Half of the six misses come from one new defect, a literal header like `__SPOKEN ANSWER__` at the start of the answer, and that one is fixable. The other three are ordinary content misses.

## Before / after
| | 11-21 (before) | 11-22 (after, fix 2105a1cf) |
|---|---|---|
| Answered hands-free | 47/47 | 47/47 |
| Doubles / failures | 0 / 0 | 0 / 0 |
| TTFT p90 | 6.4 s | 7.0 s |
| In-app, Opus grader 1 (acceptable/weak/wrong) | 43/4/0 | **41/6/0** |
| In-app, Opus grader 2 | 42/4/1 | 41/6/0 |
| Bare 3.5-lite HIGH (31) | 28/3/0 | 27/4/0 |
| Bare 3.1-lite LOW (31) | 30/1/0 | 25/6/0 |
| Captured-high | 40/3/0 of 43 | 37/7/0 of 44 |
| Qwen after the app's filters | 35/4/5 of 44 | 39/8/0 of 47 |
| Backticks in answers | 1 (RE18) | **0** |
| Cue blocks | 25/25 | 25/25 |

## The six in-app misses
- **RH06, RH08, RH09: header leak (new).**
  - Each answer starts with a literal `__SPOKEN ANSWER__` or `__spoken answer__`, which the model wrote after the cue block. The grader gave delivery 0.
  - Cause: the app's marker stripper only matches `__UPPERCASE_NO_SPACES__`, so a header with a space or in lowercase passes through.
  - First in-app case in any graded run, 0 before today. The bare 3.5-lite arms show it 0–2 times per flight; today they showed it 3 times.
  - RH09's answer was also 162 words, which failed the length gate.
- **RE18: correct, but flags read aloud.** The backticks are gone, so the fix works. The spoken-command wording is a prompt issue, not a filter one.
- **RH10, RH14: content.** One sub-point missing; one generic answer.

## Speed and stability
- **Hedge (3.5-lite first, 3.1-lite as backup):** Gemini returned six 503 errors on 3.5-lite. The 3.1-lite backup answered every one, in 3.9–6.6 s. The split was 25 answers from 3.5-lite and 24 from 3.1-lite (11-21: 41/8). Median hedge time was 5.3 s (11-21: 2.9 s), because Gemini was under load.
- **STT gate: FAIL** on 1 "lost utterance". It was a one-word fragment between questions, and no question was lost. Deepgram split 29 finals that recovered within 5 s (11-21: 1). No STT code changed between the two flights.

## Qwen vs the pipeline, same items, 3 flights
| | in-app | Qwen filtered | Qwen better / in-app better |
|---|---|---|---|
| 11-22 (47) | 41/6/0 | 39/8/0 | 5 / 7 |
| 11-21 (44) | 40/4/0 | 35/4/5 | 3 / 8 |
| 11-19 (46) | 45/1/0 | 42/3/1 | 1 / 4 |

Qwen was closest today, partly because 3 in-app answers lost marks to the header leak. It still trails, and it had wrong answers on 2 of 3 days.

## Next
- **Fix the header leak:** drop a lone `__words__` line right after the cue block. Test first, Opus review, and replay today's raw answers through the new filter.
- **Smoke:** a smoke needs Gemini quota headroom, so it goes tonight if the quota guard allows, or tomorrow after 10:00.

## Not shown
- The backtick fix still hasn't run on a Live answer that actually contained a backtick: 0 of 22 Live answers had one today.
- The 3.1-lite bare arm drop (30 → 25) is not explained; it's a single flight of 31 items, inside the noise seen before.
- The Inkling watch is still waiting: there has been no Ollama release since 21 Nov.

Committed: pass record `4145c059` on MAIN, not pushed.
