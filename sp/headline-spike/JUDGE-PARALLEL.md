# Judge: parallel (question-only) cues vs answer-derived cues

Judge: Opus 5.5 (strict), 2026-10-21, source `parallel.json` (20 items). q = cues from the question only; a = cues from the finished answer.
Codes: Y = YES, P = PARTIAL, N = NO.

| id | q match | q covers | q useful | a match | a covers | a useful | note |
|---|---|---|---|---|---|---|---|
| RE01 | Y | Y | Y | Y | Y | Y | |
| RE02 | Y | Y | Y | Y | Y | Y | "immutable" = "read-only" |
| RE03 | Y | Y | Y | Y | Y | Y | |
| RE08 | Y | Y | Y | Y | Y | Y | q "container instance" vs answer "running process": same idea |
| RE04 | **P** | Y | Y | Y | Y | Y | q "Function **modifying** another function" vs answer "extends its behavior **without modifying** the original code": framing clash |
| RE05 | Y | Y | Y | Y | Y | Y | |
| RE06 | Y | Y | P | Y | Y | Y | q "Layer caching speeds builds" restates the question; no unchanged-layer reuse |
| RE07 | Y | Y | P | Y | Y | Y | q "Traffic routing gate" too vague to speak from |
| RE09 | **N** | Y | Y | Y | P | N | Answer is the garbled token "Hard." (no answer); q cues are sound on their own but match nothing spoken; a cue just echoes "Hard." |
| RE10 | Y | Y | Y | Y | Y | Y | |
| RE11 | Y | Y | P | Y | Y | Y | q lacks "fails on unseen data" |
| RE12 | Y | Y | Y | Y | Y | Y | |
| RE13 | Y | Y | Y | Y | Y | Y | |
| RE14 | Y | Y | Y | Y | Y | Y | |
| RE15 | Y | Y | Y | Y | Y | Y | |
| RE16 | Y | Y | Y | Y | Y | Y | neither cues the write/storage cost |
| RE17 | **P** | Y | Y | Y | Y | Y | q "Merge preserves branch history" vs answer "creates a new merge commit": not contradicted, but a point the answer does not make |
| RE18 | Y | Y | Y | Y | Y | Y | q gives only the soft variant (answer also gives hard) |
| RE19 | Y | Y | Y | Y | Y | Y | |
| RE20 | Y | Y | P | Y | Y | Y | q lines not labelled 400/500 (order only) |

## Counts

| set | match Y/P/N | covers Y/P | useful Y/P/N |
|---|---|---|---|
| q (parallel) | 17 / 2 / 1 | 20 / 0 | 16 / 4 / 0 |
| a (from answer) | 20 / 0 / 0 | 19 / 1 | 19 / 0 / 1 |

Latency (ms to write the cues, as recorded): q median 1,042 (578-2,118); a median 882 (595-2,207). But a starts only after the answer ends, q runs in parallel with it.

## Summary

The question-only set never contradicts a real answer on content: 0 of 19 real answers. Its 3 non-YES matches are 2 framing clashes (RE04 "modifying" vs "without modifying", RE17 "preserves" vs "merge commit") and 1 non-answer (RE09 "Hard."). It is weaker as a glance aid (useful 16/20 vs 19/20) because it compresses to vague one-liners (RE06, RE07, RE11) and drops labels (RE20).

So the parallel set is safe enough to show above the Live answer: the worst case seen is a wording mismatch the candidate would reconcile in a second, not a wrong fact. The exception is when the Live answer itself fails (RE09). There the parallel cues are the only usable content, while the answer-derived set just echoed the garbage. Waiting for the answer buys about 3 useful points and exact wording, at the cost of cues arriving only after the answer is already spoken.

Not shown: n=20, all short single-concept questions (0 multi-part or long mains, where question-only cues are most likely to diverge from the answer); one sample per item; a single judge, not blind to which set is which; RE09's answer is a router artifact, not a real Live answer.
