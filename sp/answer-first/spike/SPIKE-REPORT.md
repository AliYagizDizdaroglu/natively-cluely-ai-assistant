# Answer-first spike (throwaway)

Verdict: T1 does almost nothing. The spoken pipeline already opens with the answer (0 of 84 control answers start "To <verb>"), so the user's example did not come from this path. T2 (a guard sentence) lengthens answers. Neither is a candidate to freeze.

## Setup
- Material: 42 captured prompts of `interview60.runs/2026-10-11T18-43-32-b1-final/interview60.prompts.json` (21 carry the cue rule). Replayed through the bundle-1 runner (`interview60.answers.mjs --captured ... --thinking HIGH`, `gemini-3.5-flash-lite`), key via `node --env-file` only (never read). 2 reps per arm, arms interleaved (C, T1, C, T1, then T2 x2).
- Edit point: the SPOKEN section ("[SPOKEN LENGTH + OPTIONAL DEPTH]", region sha12 899b26e3f95b, 1031 chars, identical in all 42; the task's 2cad431fde0c is a different slice and could not be matched). The paragraph goes right after the first paragraph of that section ("...to save words."), before "If, and ONLY if,". The structure section and the CUES FIRST rule are untouched, so the cue block stays first. No length cap anywhere.
- Arm file sha12: C 55cfd9c0cd08, T1 c3cbc83eae20, T2 eb6a39cdc7a5.
- T1: "Open with the answer itself — the command, the choice, the name, the number — then add only the support that is needed. No preamble: never restate or paraphrase the question, no 'To <do X>, you can…', no filler or summary closer."
- T2 (run because T1 flagged RH19 as a lost part): T1 + "A question that names several parts still gets every part answered, in the order asked."
- Quota: 252 lite-3.5 requests (6 runs x 42, 0 retries, all 42/42 answered). Ledger before: used35=49, headroom 451 (ledger counts app logs only; earlier script use today is unknown). After: about 301 of 500, about 199 left until the 07:00Z reset (10:00 local).

## Results (2 reps x 42 = 84 answers per arm)
| metric | C | T1 | T2 |
|---|---|---|---|
| restating opener (share >= 0.6 OR "To <verb>") | 33% (28/84) | 30% (25/84) | 36% (30/84) |
| of which "To <verb>" | 0 | 0 | 0 |
| restating, excluding "What is/are ..." questions | 25% (14/56) | 16% (9/56) | 25% (14/56) |
| restating, main / follow-up | 38% / 23% | 38% / 12% | 43% / 19% |
| words median / p90, all | 54 / 65 | 53 / 68 | 54 / 77 |
| words median / p90, main | 56 / 71 | 56 / 73 | 56 / 78 |
| words median / p90, follow-up | 50 / 58 | 49 / 61 | 49 / 65 |
| words median / p90, many-part (12 pinned) | 57 / 71 | 57 / 73 | 60 / 79 |
| words median / p90, other | 52 / 64 | 51 / 64 | 53 / 70 |
| answers over 70 words | 6 | 7 | 14 |
| pinned asks covered, many-part | 95% (57/60) | 93% (56/60) | 100% (60/60) |
| cue block first + well-formed (42 cue answers) | 86% (36) | 90% (38) | 93% (39) |
| all runner checks pass | 85% | 87% | 82% (budget fails 14 vs 6-7) |
| TTFT median / p90 ms | 2784 / 3538 | 2736 / 3470 | 2608 / 3486 |
| sentinel fragment ("__RES__", "___", "__CUES__") leaked as first line of spoken | 3 | 2 | 0 |

## Calibration (printed by `score.mjs`)
- restating (the user's example, "To undo your last commit in Git ... you can use ..."): share 1.00, toVerb true -> restating (expected true) OK
- direct ("git reset --soft HEAD~1 — that moves the branch back one commit ..."): share 0.33, toVerb false -> not restating (expected false) OK

## Flags
- T1 lost-part flag: RH19 (pinned asks 2.5 -> 2.0). Not clearly T1: C rep 1 also omitted "batch" (C ranged 2-3, T1 1-3); it is rep noise at n=2. No many-part id shortened by more than 15%.
- T2 lost-part flags: none. Shortened by more than 15%: RE08 (56 -> 46 words), still both asks covered.

## Reading
- The metric as specified has a high floor: definitional questions ("What is a Docker image?" -> "A Docker image is ...") legitimately repeat the question's terms, so the control already scores 33%. Excluding them: 25% -> 16% under T1, 25% under T2, within what 2 reps of sampling can move (small n, no significance test run).
- The user's example, "How do you undo your last commit in Git?", is RE18 here. The control already opens with the command in both reps ("I'd use git reset --soft HEAD~1 ..."). The "To undo ..., you can use ..." opener did not occur once. It probably comes from a non-spoken path (typed chat / non-spoken prompt) or another model; this spike did not test that path, so the real target is unproven.
- Length: nothing got shorter (median 54 / 53 / 54). The 60-word budget in the existing rule is what bounds length; the paragraph does not trim support.
- T2 raised p90 to 77 and over-70-word answers from 6 to 14: the "every part" sentence invites expansion, including on single-part questions (RE12, RE17, RE19).
- Not shown: no quality grading (no Claude calls by instruction), 2 reps only, restating metric is word-overlap, "asks covered" is a pinned regex list (12 ids, written before looking at treatment answers), typed/chat path and the 3.1-lite back leg untested. RE15 answers lead with Parquet in all arms because the captured user turn contains a mis-heard "Why that one?" ahead of the question (pipeline behaviour, not the prompt). Two bugs seen but not touched: runner/filter leaks a sentinel fragment into `spoken` (3/84 in control); the spike did not investigate.

## Files
`spike/`: build-arms.mjs, run-arms.mjs, score.mjs, score.out.txt, all-rows.json, arms/, runs/ (afc1, afc2, aft11, aft12, aft21, aft22), T2.txt, pairs-for-review.md.
