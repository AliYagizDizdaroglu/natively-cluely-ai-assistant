# Review of DESIGN-s2.md (fresh Opus, did not write it)
Read BRIEF-design.md, then DESIGN-s2.md, then check it against the code at C:/Users/sotka/natively-wt/llama-b (feat/simple-pipeline 2fe6c528) and the logs. Only section A will be built now; B and removal 3 later.
Hunt for what is MISSING or wrong in A, against the user's goals (reliability > answer quality > speed > simplicity; Version 1 unchanged; Version 2 simpler):
1. Any path where a question is lost, answered twice, or two followers pile up. Late finals of T1's own words arriving after the dispatch (Deepgram corrections, Finalize tails): do they now open a needless second answer? Count such finals in the 7 flight logs.
2. A mid-sentence pause on unsealed turns with real speech patterns (statement, then question; "um", trailing words "...in production"): does the screen fill with near-duplicate answers? Is rule 4 strong enough?
3. T2 while T1 still streams: queue, abort, hedge leg, joined row placement (answerMessages.applyLiveQuestion requires a finished answer), voice/spotter bookkeeping, history after a 2->1 switch.
4. 4 Live's kept call / easy answer landing on T2 or T1 wrongly.
5. Is there a simpler variant with the same safety? Only name it if it really is.
6. Are the tests and replay checks able to fail? Which case has none?
Output: REVIEW-s2.md beside it, max 70 lines: verdict BUILD / FIX FIRST, numbered must-fixes with file:line and proof, then should-fixes. Scratch scripts only in your own temp folder; targeted node/vitest runs of single files are fine; NO builds, full suites, app start or API calls (a flight is in the air). Never print prompt/question/answer text, keys, .env. No subagents.
