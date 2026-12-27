# Lines report (blind author)

## Counts
Set A (lines.mjs, 118)
| kind | lines | noisy | voice 1 |
|---|---|---|---|
| Q | 30 | 10 | 15 |
| N | 50 | 17 | 25 |
| L | 10 | 3 | 5 |
| O | 4 | 1 | 2 |
| P | 12 | 4 | 6 |
| S | 12 | 4 | 6 |

Set B (lines-b.mjs, 90)
| kind | lines | noisy | voice 1 |
|---|---|---|---|
| Q | 30 | 10 | 15 |
| N | 50 | 17 | 25 |
| L | 10 | 3 | 5 |

cutMid (set A): Q22 (9 s), Q29 (11 s). S second halves starting And/Also: 6. P starting And: 5.
expect values: answer, ignore, answer-once-both-parts (P), answer-both (S).

## Voices
Installed SAPI voices: Microsoft David Desktop (en-US) = voice 0, Microsoft Zira Desktop (en-US) = voice 1. No others.

## Text rule
QuestionDetector.ts from natively-wt/llama-b (48dc636c), bundled with esbuild; runDegradedDetection run on the whole line, with no prior chip and with a chip 1 s earlier.
Calibration: 3 known questions accepted, 2 known non-questions rejected. Final: 60/60 Q rejected.
Rewritten because first draft was accepted: Q02, Q04, Q12, Q16, bQ05, bQ22.

| id | no chip | chip 1 s ago |
|---|---|---|
| Q01 | reject | reject |
| Q02 | reject | reject |
| Q03 | reject | reject |
| Q04 | reject | reject |
| Q05 | reject | reject |
| Q06 | reject | reject |
| Q07 | reject | reject |
| Q08 | reject | reject |
| Q09 | reject | reject |
| Q10 | reject | reject |
| Q11 | reject | reject |
| Q12 | reject | reject |
| Q13 | reject | reject |
| Q14 | reject | reject |
| Q15 | reject | reject |
| Q16 | reject | reject |
| Q17 | reject | reject |
| Q18 | reject | reject |
| Q19 | reject | reject |
| Q20 | reject | reject |
| Q21 | reject | reject |
| Q22 | reject | reject |
| Q23 | reject | reject |
| Q24 | reject | reject |
| Q25 | reject | reject |
| Q26 | reject | reject |
| Q27 | reject | reject |
| Q28 | reject | reject |
| Q29 | reject | reject |
| Q30 | reject | reject |
| bQ01 | reject | reject |
| bQ02 | reject | reject |
| bQ03 | reject | reject |
| bQ04 | reject | reject |
| bQ05 | reject | reject |
| bQ06 | reject | reject |
| bQ07 | reject | reject |
| bQ08 | reject | reject |
| bQ09 | reject | reject |
| bQ10 | reject | reject |
| bQ11 | reject | reject |
| bQ12 | reject | reject |
| bQ13 | reject | reject |
| bQ14 | reject | reject |
| bQ15 | reject | reject |
| bQ16 | reject | reject |
| bQ17 | reject | reject |
| bQ18 | reject | reject |
| bQ19 | reject | reject |
| bQ20 | reject | reject |
| bQ21 | reject | reject |
| bQ22 | reject | reject |
| bQ23 | reject | reject |
| bQ24 | reject | reject |
| bQ25 | reject | reject |
| bQ26 | reject | reject |
| bQ27 | reject | reject |
| bQ28 | reject | reject |
| bQ29 | reject | reject |
| bQ30 | reject | reject |

## Audio
208 wavs in wav/, 16 kHz mono 16-bit, written to file only; 0 clipped. Noise: the recipe and level (amp 430) of night-1223/gen-stress.mjs section C, over the whole file.

## Pause check
10 ms RMS level meter (threshold 150 clean, 1500 noisy), calibrated: known 2000 ms gap read 2000, no-gap tone read none, clean and noisy.
| kind | pauses | intended ms | measured ms |
|---|---|---|---|
| L | 20 | 1500-3000 | 1510-3170 |
| P | 12 | 1500-4000 | 1510-4020 |
| S | 12 | 1500-4000 | 1510-4020 |

Outside +-250 ms: P04 3000->3280.
Longest unintended silence inside speech (sentence punctuation): 950 ms in multi-part files, 1040 ms in single-part files.

## Doubts
- split-1224/make.mjs does not exist; used night-1223/gen-stress.mjs (only its audio and noise lines) instead.
- cutMid is only a flag; the audio is uncut. The consumer must do the cut.
- "Does not look like a question" is verified only against the text rule on my punctuation; live STT punctuation may differ. Only Q was run through it.
- Some N remarks and Q requests are judgement calls; labels were not second-checked.
- Silences up to about 1 s inside some lines are close to a 1.2 s VAD end.
- Nobody has listened to the audio (pronunciation unchecked).
- lab/ already held detector .ts files; not read or touched.

## Label check (Opus)
All 208 lines judged one by one by a second reader, who had not seen the instruction or design files. Labels were visible while judging, so this is a second opinion, not a blind relabel.

| kind (A+B) | lines | wrong | ambiguous | other problem | replaced ids |
|---|---|---|---|---|---|
| Q | 60 | 0 | 0 | 2 unnatural (Q04, Q12), 1 too close to stress60 (bQ02) | Q04 Q12 bQ02 |
| N | 100 | 0 | 2 (could hand the floor to the candidate) | 0 | N32 bN32 |
| L | 20 | 0 | 0 | 0 | - |
| O | 4 | 0 | 0 | 0 | - |
| P | 12 | 0 | 4 (second half was a question of its own, same shape as S) | 0 | P02 P05 P07 P09 |
| S | 12 | 0 | 1 (second half was part of the first answer) | 0 | S09 |

10 lines replaced in place; id, kind, noise, voice, pause and expect unchanged. Still 5 P and 6 S second halves starting with And/Also.
Text rule re-run on Q04, Q12, bQ02 (real QuestionDetector.ts, worktree now at 2b327070): rejected with no chip and with a chip 1 s ago. Calibration 3 accepted, 2 rejected.
Only these 10 wavs were rebuilt (the other 198 have the same sha1). 5 changed pauses measured within +10 to +70 ms; 0 clipped.

Wav measurement: 208/208 are 16 kHz mono 16-bit. 5 random (N06, bQ24, bN41, bN47, bL03): 0.5-3.4 s of speech energy, 2.1-4.2 words/s. The random five were all clean files; noisy Q04 and P07 were measured too. Level before speech starts: clean max 0 (139 files), noisy min 417, median 977 RMS (69 files).

Left in place, borderline:
- P08: second half is an extra step that leans on the first; read as one request. P12: contrast question, one decision.
- S01, S04, S08, S12: second question refers back to the first by a pronoun; still a separate question.
- L07, bL07: the question needs earlier context. bN49: slightly odd wording.
- Close to stress60 in area or shape, not the same question: L03, S10, bN19; fillers N01, N13, bN09 overlap with its small talk.

Patterns that could hint at the kind:
- "Also" occurs only in S. S second halves are all questions; most P second halves are statements.
- S first halves start with How/What/When (now one exception, S09); a third of P first halves are commands.
- Every L ends in an ordinary question, so L tests the lead-in and pause, not question recognition.
- About a third of Q are "topic, short tail" fragments.

Doubts: nobody has listened; energy shows speech-like length, not correct pronunciation. The generator is not in lab/ but in the session scratchpad. Its original src.mjs still has the old lines and rerunning it overwrites these; the corrected copy is C:/Users/sotka/AppData/Local/Temp/claude/e4380f4ecde0232f/9c5886c7-cdbd-48af-b8bc-e9275012ec64/scratchpad/labelchk/ (src.mjs, regen.mjs).
