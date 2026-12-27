# fix-1202 overnight report (2026-12-02)

**Verdict: everything you approved landed and ran clean.** The 6 s Qwen start is on MAIN. The smoke passed 7/0, and every flight check passed with 0 wrong answers. Broadcast with eye contact and Qwen fit on the GPU together, so the smaller Q2 Qwen was not downloaded. Nothing was pushed.

## 1. The 6 s Qwen start (MAIN abf3de53, plus the pass record 7ccf72fe)
- Qwen now starts at 6 s; it used to start at 10 s. The breaker still counts a failure only at 10 s, so healthy meetings don't open it more often.
- In simulation over 1,497 past answers, Qwen would answer 8 instead of 5 on healthy days and 85 instead of 37 on overload days, where the slow end drops from 14.3 s to 10.6 s.
- Code checks: unit tests 2662 pass / 0 fail; tsc 0 errors at the root and the 6 known ones in electron; build OK. Opus review approved it after one round of small fixes.
- **Live: the 6 s start never fired.** Gemini answered every question in time, and the slowest first token all night was 4.5 s. So the new timing is proven only by unit tests and the simulation, not in the running app.

## 2. Smoke (04:57)
- 7 PASS / 0 FAIL: 49 of 49 questions answered, 0 duplicates, both fault drills passed.
- The app logged the new setting at startup (`start=6000 stall=10000`). Qwen loaded in 14.1 s and was released at app close, and Ollama was empty afterwards.

## 3. Flight (06:50, run 2026-12-02T04-12-24-b1-final)
- Every check passes:
  - 47 of 47 questions answered and 47 of 47 heard, with 0 duplicates and 0 lost speech.
  - Time to the first word, slow end (p90): 4.1 s. Typical time to spot the question: 0.6 s.
  - Answers were 54 words typical and 94 at most; 2 of 47 went over 85 words.
  - All 25 hint blocks were present and well-formed.
- Which model answered: Gemini 3.5-lite 47, Gemini 3.1-lite 2, Qwen 0. Qwen loaded in 13.4 s and was released at the end.

| Answers graded by Opus (good / weak / wrong) | 12-02 | 11-30 |
|---|---|---|
| In the app, grader 1 | **43 / 4 / 0** | 46 / 1 / 0 |
| In the app, grader 2 | **43 / 4 / 0** | 45 / 2 / 0 |
| Gemini 3.5-lite HIGH alone | 28 / 3 / 0 of 31 | 28 / 2 / 0 of 30 |
| Gemini 3.1-lite LOW alone | 30 / 1 / 0 of 31 | 27 / 4 / 0 of 31 |
| Same prompts replayed on 3.5-lite HIGH | 38 / 4 / 0 of 42 | 41 / 2 / 0 of 43 |

- Both graders rated the same three answers weak: RH09, RH13, RH16. Grader 1 also marked RH19 and grader 2 RE18.
- The drop from 46 to 43 is not caused by the 6 s change: Qwen never answered, so the change didn't touch a single answer. It's the normal night-to-night spread of Gemini's answers (earlier flights: 11-21 43, 11-23 41, 11-19 46).

## 4. Broadcast + Qwen (details in C:\Users\sotka\natively-models\bc-1202\REPORT-bc-1202.md)
- They fit when Broadcast is already running before Qwen loads:
  - Qwen fully on the GPU (13,477 of 13,477 MB), with 1.5 GB of the 16 GB still free.
  - Eye contact stayed on while Qwen answered, and the camera held 21.4 fps.
  - Qwen's first word: 3.87 s typical, 4.52 s slow end (alone: 3.35 / 3.93 s).
  - The GPU ran at 89–91 °C while Qwen answered, about the same as Qwen alone.
- The Q2 download wasn't needed, so it never happened.
- Starting Broadcast after Qwen is already loaded is unproven: my test started its camera reader too early, so eye contact never ran in that order.
- In practice, turn Broadcast on before the interview starts.

**Not shown:**
- The 6 s Qwen start was never exercised in the running app.
- The two in-app graders agree on 3 of their 4 weak answers; this is only one night's sample.
- The Broadcast test had a dark room with no face in view, no call app running, and no proof for the Broadcast-after-Qwen order.
- The smoke and flight launchers are pinned to abf3de53, but the branch is now at 7ccf72fe (docs only). They need regenerating before the next registration, or registration will refuse.
- abf3de53 and 7ccf72fe are not pushed.
