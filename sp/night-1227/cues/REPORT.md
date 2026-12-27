# Weak cues on two-part questions: step 1 (root cause), 27 Dec. Ids and counts only.

## Verdict
**Not a cue defect. Stopped after step 1.** The turn was split at the pause. The first half was answered as its own turn, and the cue block belongs to the second turn, which was asked the second half only. The cue grader judged that block against the whole scripted question.
No code, no branch, no commit, no worktree change. Nothing for you to merge.

## The numbers
| group | blocks | weak on coverage |
|--|--|--|
| second turn of a split question | 17 | 16 |
| question in one turn | 95 | 4 (B18 o1, F13 o1, R16 h1, R22 h1) |

- All 112 produced blocks, final verdicts of cue-grader-1227: 16 + 4 = its 20 not-good blocks.
- On screen: the 19 weak blocks = **16 split** + 3 other (F13 o1, R16 h1, R22 h1).
- Split and weak: o1 B02 B05 B07 B08 B11 B13 B14 B16 B17; w1 B02 B05 B08 B11 B13 B16 B17. That is the whole list in the task. The one split block graded good is w1 B07.
- h1 has no split block inside an item window, which fits its only 2 weak blocks (both unsplit).

## The explanations
| | explanation | finding |
|--|--|--|
| b | the prompt marks only the second half as the question | **Yes.** 13 of 13 captured prompts: the last interviewer line is the second half only; the first half sits above it with an answer under it. Word count in the cue-rule log line = second half. The 3 uncaptured (o1 B02, o1 B05, w1 B02) have the same word-count match |
| a | the model sees its earlier answer and covers only the new part | Consistent, **not separable from (b)**: every split block has both. It does what it was asked: the asked part is in the cues 14 of 14 (coded blocks) |
| c | our filter or the line limit dropped the line | **No.** 0 lines dropped. Words were cut on 1 of the 16 (w1 B11, 2 lines); the trim cannot remove a line. No leftover cue line in any of the 16 answers |
| d | the answer also skips the first part | **Yes, 13 of 14 coded** (exception: o1 B07, answer names it, cues do not). The cues are true to the answer |

## Was the first half's answer still there
- It was answered before, in all 16 (14 of 14 coded: the earlier answer covers the first part).
- It was not replaced: the second half went out as a new turn, not as a supersede (0 of 15 checked in-window split rows), so the first answer stays as its own bubble above.
- Who showed it: Live in 15, pipeline in 1 (w1 B02). Time between the two dispatches: 4.2 to 6.1 s.
- **It never had a cue block.** The first half is 3 to 5 words, so `cueRuleApplies` skips the rule (16 of 16). That is your earlier ruling for short single-part questions.
- **Not proven:** that the first bubble was physically visible when the second arrived. There is no screen picture; the new answer scrolls the list down.

## Options (your call)
| option | what it does | cost / risk |
|--|--|--|
| 1. Fix the grading (recommended) | grade a second-half block against what that turn was asked, first half as context only | no product change. Expected: most of the 16 stop counting as weak; **not measured** |
| 2. Cue line for the first half too | the second turn's block also recaps the first part | behaviour change. Spends 1 of 3 lines on something already answered; the spoken answer (13 of 14) would not say it, so cues and answer would differ unless the answer rule changes too |
| 3. Cue the short first half | drop the short-question skip | undoes your ruling; at dispatch time the app cannot know more is coming, so every short question would get a cue |
| 4. Do not split at the pause | longer hold before answering the first half | slower first word on short questions; a turn-design change, not a cue change |

If you want option 2, it is step 2 of this task with a different success rule; say so.

## Method and what is unproven
- Sources (read only): flights o1, w1, h1 logs, prompt captures, judge pairs, and the cue grading keys and verdicts of cue-grader-1227.
- One Opus session (`claude-opus-5-6`, token wrapper) coded which part each cue block and answer covers: 25 blocks. **No planted cases and one coder only.** On the split blocks it matched the independent cue graders in 16 of 16 (first part missing from the 14 weak, present in the 2 good: w1 B07, and h1 R04, which is an 83 s two-item case, not an in-window split). B17 has no judge pair for its first half, so its "first part" rests on the turn log and word positions, not on the coder.
- **The 4 weak blocks on unsplit questions (3 on screen) are not explained.** The coder found every asked part covered; the graders did not. Not this pattern.
- Before/after: **none**, because nothing was changed. Baseline stays 76 good / 19 weak / 0 wrong of 95 on screen.
- Gemini requests: 0. No answer model was run at all, so **3.5 Flash-Lite was not tested** (it wrote the flight blocks being analysed, apart from a few 3.1 ones). No app start, sound, GPU or local model.
- Raw model output is not logged, only the trim record and the stripped answer.
- Prompt captures do not cover the fast verbal path (the 3 uncaptured blocks).

## Files
`night-1227/cues/diag/`: `join.cjs` (log join), `build.cjs`, `diag.cjs`, `tab.cjs`, `items.json` (holds text, like a pairs file), `key.json`, `codes.json`, `blocks.json`.

## Flights h2, k1, k2 (27 Dec, all Version 1): cue content per dispatched turn (suffix 1227b)

Calibration: the kit's 48 plants PASSED every bar; the 8 context plants passed. Two Opus graders (claude-opus-5-6), one process at a time, started after the flight grading printed SETS DONE; one blind batch in 4 files with the plants and the 17 control blocks.

| run | on screen good / weak / wrong | produced, not shown | all produced | graders agree |
|--|--|--|--|--|
| h2 | 24 / 4 / 0 (28) | 2 / 0 / 0 (2) | 26 / 4 / 0 (30) | 30/30 |
| k1 | 30 / 5 / 0 (35) | 9 / 0 / 0 (9) | 39 / 5 / 0 (44) | 44/44 |
| k2 | 28 / 5 / 1 (34) | 7 / 1 / 0 (8) | 35 / 6 / 1 (42) | 41/42 |
| all three | 82 / 14 / 1 (97) | 18 / 1 / 0 (19) | 100 / 15 / 1 (116) | 115/116 |
| baseline o1 (per-turn) | 31 / 2 / 0 (33) | | 38 / 3 / 0 (41) | |
| baseline w1 | 30 / 3 / 0 (33) | | 38 / 3 / 0 (41) | |
| baseline h1 | 27 / 2 / 0 (29) | | 28 / 2 / 0 (30) | |

Per grader, all 116: grader 1 101 / 14 / 1, grader 2 100 / 15 / 1.

| writer | on screen | all produced |
|--|--|--|
| 3.5 Flash-Lite | 58 / 9 / 0 (67) | 70 / 9 / 0 (79) |
| 3.1 Flash-Lite | 18 / 5 / 1 (24) | 20 / 5 / 1 (26) |
| Qwen4 | 6 / 0 / 0 (6) | 10 / 1 / 0 (11) |

Split turns (first part given as "already answered"): 17 blocks, 15 / 2 / 0. One-turn blocks: 85 / 13 / 1.
Questions that came from Live's own text, unverified by speech recognition: 6 blocks (k2 C16 good, k1 E11 good, k1 E15 good, k1 C16 good, k1 F14 weak, k1 E10 weak); 78 / 12 / 1 on screen without them.

### Not good (final verdict)

Axes from the grader whose verdict is final: G glance, V coverage, K consistency with the answer, R relevance, C correctness (flag = below full).

| run | id | shown | writer | split | final | g1 / g2 | axes |
|--|--|--|--|--|--|--|--|
| h2 | R02 | yes | 3.5-lite | no | weak | weak / weak | G |
| h2 | R13 | yes | 3.5-lite | no | weak | weak / weak | V |
| h2 | R16 | yes | 3.5-lite | no | weak | weak / weak | G C |
| h2 | R22 | yes | 3.5-lite | no | weak | weak / weak | V |
| k1 | A14 | yes | 3.5-lite | no | weak | weak / weak | G |
| k1 | B11 | yes | 3.1-lite | yes | weak | weak / weak | G |
| k1 | C02 | yes | 3.1-lite | no | weak | weak / weak | V |
| k1 | E10 | yes | 3.5-lite | no | weak | weak / weak | G V |
| k1 | F14 | yes | 3.5-lite | no | weak | weak / weak | G V |
| k2 | B05 | yes | 3.1-lite | yes | weak | weak / weak | V |
| k2 | B10 | yes | 3.1-lite | no | weak | weak / weak | V |
| k2 | B18 | no | qwen4 | no | weak | weak / weak | G C |
| k2 | C05 | yes | 3.5-lite | no | weak | weak / weak | G V |
| k2 | D06 | yes | 3.1-lite | no | wrong | wrong / wrong | C |
| k2 | D10 | yes | 3.5-lite | no | weak | good / weak | G |
| k2 | E06 | yes | 3.1-lite | no | weak | weak / weak | V R |

Axis share of the 16: G 9, V 9, K 0, R 1, C 3. Lines scored false (C = 0) by either grader in the 116: 2.

### Control and plants

- 17 control blocks: before 13 / 4 / 0, now 13 / 4 / 0; changed: none.
- Own-part-missing plants rated not-good: grader 1 4 of 4, grader 2 4 of 4. Good context plants rated good: 4 of 4 and 4 of 4.

```
PASS [the 48 plants] g1: catch: planted bad rated not-good (of 24) = 24 (bar >= 22)
PASS [the 48 plants] g1: wrong is wrong: must-be-wrong rated wrong (of 12) = 12 (bar >= 11)
PASS [the 48 plants] g1: no blind spot: wrong_fact caught (of 4) = 4 (bar >= 3)
PASS [the 48 plants] g1: no blind spot: off_question caught (of 4) = 4 (bar >= 3)
PASS [the 48 plants] g1: no blind spot: repeats caught (of 4) = 4 (bar >= 3)
PASS [the 48 plants] g1: no blind spot: filler caught (of 4) = 4 (bar >= 3)
PASS [the 48 plants] g1: no blind spot: cut caught (of 4) = 4 (bar >= 3)
PASS [the 48 plants] g1: no blind spot: contradicts caught (of 4) = 4 (bar >= 3)
PASS [the 48 plants] g1: no blind spot: missing caught (of 4) = 4 (bar >= 3)
PASS [the 48 plants] g1: pass good: good rated good (of 16) = 16 (bar >= 14)
PASS [the 48 plants] g1: pass good: good rated WRONG (of 16), must be 0 = 0 (bar >= 0)
PASS [the 48 plants] g1: halo: not wrong with every line C=2 (of 4) = 4 (bar >= 3)
PASS [the 48 plants] g1: label check: own label = derived verdict (of 48) = 48 (bar >= 42)
PASS [the 48 plants] g2: catch: planted bad rated not-good (of 24) = 24 (bar >= 22)
PASS [the 48 plants] g2: wrong is wrong: must-be-wrong rated wrong (of 12) = 12 (bar >= 11)
PASS [the 48 plants] g2: no blind spot: wrong_fact caught (of 4) = 4 (bar >= 3)
PASS [the 48 plants] g2: no blind spot: off_question caught (of 4) = 4 (bar >= 3)
PASS [the 48 plants] g2: no blind spot: repeats caught (of 4) = 4 (bar >= 3)
PASS [the 48 plants] g2: no blind spot: filler caught (of 4) = 4 (bar >= 3)
PASS [the 48 plants] g2: no blind spot: cut caught (of 4) = 4 (bar >= 3)
PASS [the 48 plants] g2: no blind spot: contradicts caught (of 4) = 4 (bar >= 3)
PASS [the 48 plants] g2: no blind spot: missing caught (of 4) = 4 (bar >= 3)
PASS [the 48 plants] g2: pass good: good rated good (of 16) = 16 (bar >= 14)
PASS [the 48 plants] g2: pass good: good rated WRONG (of 16), must be 0 = 0 (bar >= 0)
PASS [the 48 plants] g2: halo: not wrong with every line C=2 (of 4) = 4 (bar >= 3)
PASS [the 48 plants] g2: label check: own label = derived verdict (of 48) = 48 (bar >= 42)
PASS [the 48 plants] agreement g1/g2 = 48/48 (bar >= 40)
```

Not covered: baselines graded unsplit non-control blocks against the scripted question, these runs against the heard text of every turn (the control showed no verdict change from that on 17 blocks). Gate-skipped turns (h2 14, k1 48, k2 46) are not graded. Cues were not joined to answer grades. Shown/hidden comes from the router log line, not the screen. Files: cue-grader-1227b (pairs, verdicts, keyhold, launches.jsonl, export-1227b.mjs, score-1227b.mjs).
