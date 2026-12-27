# Flight report: 2026-11-21 (fix G alone), before vs after

**Verdict:** the pipeline is clean (47/47, 0 doubles, 0 failures) and answers came faster. Fix G never fired, so this flight neither proves nor disproves it. In-app quality fell 46 → 43 acceptable of 47. The four misses are answer-content misses, not pipeline. One of them is a new delivery defect: backticks reached a spoken answer (RE18).

- **Before:** the 11-19 reflight, run 2026-11-19T13-08-08-b1-final @b2808b66.
- **After:** run 2026-11-21T17-53-53-b1-final @0bc03025. The only app change is fix G; D and the 503 fallback were skipped, as you chose.
- **Graders:** Opus 5.5 (claude-opus-5-5, confirmed from the transcript), 7 graders run one at a time, the same frozen prompt as 11-19.

## Before / after

| | 11-19 (before) | 11-21 (after) |
|---|---|---|
| Dispatched / heard | 47/47 · 47/47 | 47/47 · 47/47 |
| Doubles · hard failures · fallback redirects | 0 · 0 · 1 | 0 · 0 · 0 |
| Cue block present | 24/25 (FAIL) | 25/25 (PASS) |
| In-app TTFT p90 | 14.9 s (FAIL) | **6.4 s (PASS)** |
| Hedge win time, p50 / p90 (same script for both runs) | 5115 / 13974 ms | 2935 / 5952 ms |
| Hedge winners (3.5-lite / 3.1-lite) | 37 / 12 | 41 / 8 |
| **In-app, grader 1** (acceptable/weak/wrong) | **46/1/0** | **43/4/0** |
| In-app, grader 2 | 46/1/0 | 42/4/1 |
| Mains · follow-ups (grader 1) | 30/31 · 16/16 | 29/31 · 14/16 |
| Bare 3.5-lite HIGH (of 31) | 27/3/1 | 28/3/0 |
| Bare 3.1-lite LOW (of 31) | 27/4/0 | 30/1/0 |
| Captured-high (of 43) | 40/3/0 | 40/3/0 |
| Qwen live shadow, raw | 13/31/2 of 46 | 14/27/3 of 44 |
| Qwen after the app's filter chain | 42/3/1 of 46 | 35/4/5 of 44 |
| Fix G exemption lines | — | 0 (smoke 0 too) |
| Smoke | 48/49 (EF06 lost) | 49/49, 7 PASS / 0 FAIL |

## What the numbers mean

- **Speed:** the gain is Gemini's load, not the app. The bare arms, which run none of the app code, sped up just as much:
  - 3.5-lite HIGH TTFT p50 went 7250 → 2529 ms;
  - 3.1-lite LOW went 11663 → 2646 ms.
  - One 503 still hit (3.5-lite); the hedge covered it and 3.1-lite won at 13.6 s.
- **In-app quality drop of −3:** the misses are what the model wrote, not what the pipeline did. Every pipeline gate passed.
  - **RH10:** a factual slip. It says the previous model is served from the feature store.
  - **RH11 (23 words) and RH18 (32 words):** too thin. On 11-19 these answers were 51 and 75 words.
  - **RE18:** the substance is right, but 2 backticks and a garbled command were read aloud (delivery 0).
  - −3 on 47 is inside the measured noise floor (+4 on 38).
  - The bare arms went up on the same day: 3.5-lite HIGH +1, 3.1-lite LOW +3.
- **RE18 backticks are a new defect candidate.** That is the only backtick in any in-app answer across both runs (0 of 47 on 11-19). The spoken path is meant to strip markdown, so one leg's output got past the filter. Not root-caused yet.
- **Fix G** (`fragment exempt` on Live turn finals) has its trigger: a Live fragment dropped on an STT-final turn. That trigger did not occur, in the smoke or in the flight. G stays unverified live; its unit tests are its only evidence.
- **Qwen cleaned fell 42 → 35.** Treat this as noise plus a different item set: n=44, and 3 items were busy. Wrong went 1 → 5 (RH08, RH09, RH19, RH13, EF06), all offline-model content. The raw count barely moved (13 → 14). Not investigated.

## Done
- The smoke at 19:05 and the flight at 20:30 ran from scheduled tasks; precheck OK.
- 7 graders ran, then the tally.
- The judge merge reads 43/4/0, gate FAIL (it needs 47/47 acceptable, which has never passed).
- The pass record and INDEX row are committed on MAIN `fix/coding-style-suffix-all-gemini` at **3eab0668**. Not pushed: the fork is public.
- Ollama was unloaded, and qwen-shadow.jsonl was moved into the run folder.

## Not shown / risks
- **Fix G is still unexercised live.** It needs a run where Live drops a fragment on an STT-final turn. That has happened once in 4 runs (EF06, 11-19).
- **The in-app drop is not proven to be noise.** n=47 cannot separate −3 from sampling (see the quality-ceiling memory). A second flight would.
- **The RE18 backtick leak:** which hedge leg produced it, and why the filter missed it, is not checked.
- **Speed:** a calm Gemini day, so this says nothing about how the app behaves under 503 load.

## Suggested next steps (your call)
1. Root-cause the RE18 backtick leak (debugging first, a failing test, then a fix).
2. Decide whether to keep flying G as-is until a natural trigger appears, or to build a replay case for it.
