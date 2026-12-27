# Fresh interviewer lines for a listening test (blind author)
You must NOT read any DESIGN-*, e4/, split-1224/, routerInstruction*, or v2/T1*: you write lines without knowing the instruction they test. You may read stress60.questions.mjs only for the FORMAT and topic area (senior backend interview), and must not reuse or paraphrase any of its lines.
Write lab/lines.mjs exporting an array of {id, kind, noise:bool, voice:0|1, parts:[{text, pauseAfterMs}], expect}. Natural spoken English, varied openings and lengths:
- Q 30: real requests or questions which do NOT look like questions (statements, commands, elliptical, "I'd be curious about...", one or two content words). The app's text rule must REJECT them: run the real rule (electron/services QuestionDetector.ts:398-470 region in C:/Users/sotka/natively-wt/llama-b, imported or bundled, not copied) on each and rewrite those it accepts. Record the verdict.
- N 50: not questions: 15 short fillers ("okay", "right"...), 35 remarks, praise, logistics, thinking aloud, statements about the company, some containing question words.
- L 10: a lead-in, a 1.5-3 s pause, then the question.
- O 4: openers of the "tell me about yourself" family.
- P 12: one request in two parts with a pause of 1.5-4 s; the first half is a complete question by itself; at most 6 second halves start with "And".
- S 12: two separate questions on the same topic, 1.5-4 s apart; 6 of the second start with "And" or "Also".
Also lab/lines-b.mjs: a second, different set of the same shape for Q, N and L only (used only if the first set leads to a change).
A third of each kind noise:true. Half voice 1 (another installed SAPI voice; list them, use English ones only). Mark 2 lines `cutMid:true` (long ones).
Then make the wavs SILENTLY to files (SAPI to file, 16 kHz mono 16-bit) in lab/wav/<id>.wav, using split-1224/make.mjs only as a technical example (you may read make.mjs, not items/prompt/result files), noise like stress60's steady noise. Check pauses with a level meter. Nothing may be played aloud. No API calls. No subagents. CPU light (one process).
Report to lab/LINES-report.md: counts, text-rule verdict table by id, voices, pause check, doubts. Return ids and counts only, no line text.
