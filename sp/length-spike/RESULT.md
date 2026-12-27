# Length spike (report-only, no verdict) — 2026-10-21 10:05-10:35 local

Question: where do the pipeline's ~55 spoken words come from? Method: the 42 b1-final-r2 in-app captured prompts (S5
baseline, sha 8f587aa7addd), one part removed per arm (build-ablations.mjs verifies each arm changes only its part),
gemini-3.5-flash-lite HIGH via MAIN's interview60.answers.mjs, 1 rep, built-chain spoken words. 336 calls.

| arm | removed (mean chars) | words p50 | p90 | mean | TTFT p50 |
|---|---|---|---|---|---|
| A0 as captured | 0 | 55 | 75 | 57.6 | 3.29 s |
| A1 user CONTEXT (candidate profile etc.) | 3357 | 53.5 | 69 | 54.4 | 3.22 s |
| A2 prior turns | 1795 | 53 | 70 | 54.6 | 3.27 s |
| A3 system user_context | 2812 | 55 | 69 | 55.6 | 3.04 s |
| A4 RESPOND BASED ON INTENT block (incl. "3-5 spoken sentences") | 5218 | 53 | 68 | 52.6 | 2.52 s |
| A5 execution_contract | 2577 | 53 | 66 | 54.9 | 3.42 s |
| A6 per-question intent_and_shape | 148 | 53.5 | 72 | 54.6 | 3.01 s |
| A7 A1-A5 all at once | 15759 | 52.5 | 71 | 52.0 | 2.64 s |

Reading:
- No prompt part is the length driver: every removal is -0 to -3 words p50, even all at once (-2.5). The ~55 words are
  the model's own default for a spoken interview answer at HIGH thinking. This contradicts the 2026-09 reading that
  knowledge injection / prior turns inflate length (that was a different build and roster).
- A0 = the S5 bench baseline p50 (55): the measure reproduces. TTFT ~3 s: the 28 s of the S5 bench was API degradation.
- A4 and A7 are ~0.7 s faster to first token (shorter prompt), a latency hint, not a length one.
- Quality was NOT graded; removing these parts would cost quality (follow-ups need prior turns; personal questions
  need the profile).
- Not shown: 1 rep; HIGH only (LOW thinking or the 3.1-lite back leg not measured); typed path not measured.

What this rules in/out for "less wordy": prompt trimming is out. Remaining levers: (a) the Live router path, already
~30-38 words and now with the answer-first sentence PASS; (b) an explicit length instruction (failed before at 0.85x:
bundle-1 #6, word-ceiling lever cost 4 acceptable); (c) thinking level / model on the pipeline leg. Each is a new
pre-registered test; nothing is built from this spike.
