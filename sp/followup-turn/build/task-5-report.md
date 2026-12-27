# Task 5 report — WhatToAnswerLLM takes the block as its own argument

Commit: 3e79152 on build/earlier-question (WT eq-build), parent 9d4bf6e. Files: electron/llm/WhatToAnswerLLM.ts (+11), WhatToAnswerLLM.earlierQuestion.test.ts (new, 7 tests), WhatToAnswerLLM.hedgeCues.test.ts (+14, test F).

## Step 2 — before the production change (unmodified WhatToAnswerLLM.ts)
3 failed / 4 passed. The characterization test (three literal flag-off shapes) was GREEN on the unmodified file; no literal needed correcting.
Full output: C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\followup-turn\build\task-5-step2-prechange.txt
 × electron/llm/WhatToAnswerLLM.earlierQuestion.test.ts > the EARLIER QUESTION block in the verbal message (spec 2026-10-03 §3.4; build gate c3) > extraContext empty: on === insertBlock(off, block)
 × electron/llm/WhatToAnswerLLM.earlierQuestion.test.ts > the EARLIER QUESTION block in the verbal message (spec 2026-10-03 §3.4; build gate c3) > extraContext non-empty (intent + previous responses): the block is the LAST context part, on === insertBlock(off, block)
 × electron/llm/WhatToAnswerLLM.earlierQuestion.test.ts > the EARLIER QUESTION block in the verbal message (spec 2026-10-03 §3.4; build gate c3) > with Live texts: the Live block and the trailer are untouched, on === insertBlock(off, block)
 ✓ electron/llm/WhatToAnswerLLM.earlierQuestion.test.ts > the EARLIER QUESTION block in the verbal message (spec 2026-10-03 §3.4; build gate c3) > coding framing drops the block: on === off
 ✓ electron/llm/WhatToAnswerLLM.earlierQuestion.test.ts > the EARLIER QUESTION block in the verbal message (spec 2026-10-03 §3.4; build gate c3) > an empty or undefined block is byte-identical to today (flag off is literally today's code)
 ✓ electron/llm/WhatToAnswerLLM.earlierQuestion.test.ts > the EARLIER QUESTION block in the verbal message (spec 2026-10-03 §3.4; build gate c3) > the transcript passed in is not changed by the block (the knowledge lookup and the classifier read the same last line) — passes before the change too
 ✓ electron/llm/WhatToAnswerLLM.earlierQuestion.test.ts > the EARLIER QUESTION block in the verbal message (spec 2026-10-03 §3.4; build gate c3) > characterization: the flag-off message is today's, byte for byte, for three shapes (green before and after this task)
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 3 ⎯⎯⎯⎯⎯⎯⎯
 Test Files  1 failed (1)
      Tests  3 failed | 4 passed (7)
   Duration  3.95s (transform 521ms, setup 0ms, collect 1.28s, tests 38ms, environment 1.50s, prepare 239ms)

## After the change
- earlierQuestion.test.ts + hedgeCues.test.ts: 17/17 (7 + 10, incl. F). All 9 WhatToAnswerLLM*.test.ts files: 54/54.
- Root tsc: 0 lines. Electron tsc: exactly the six baseline errors (Compare-Object vs tsc-electron-baseline.txt, run from WT cwd: no difference).

## Mutants (each fails exactly one test; characterization stays green in all)
- M1 test-side on F (texts[1] vs texts[0]+'x'): F fails (proves the test reads both legs' contents).
- M2 block pushed above PREVIOUS RESPONSES: "extraContext non-empty" fails.
- M3 coding check dropped: "coding framing drops the block" fails.
- M4 !== undefined instead of truthiness (empty string pushed): "empty or undefined block" fails.
- Restored control: 17/17.

## Notes
- Ruling applied: the hedge test is named "F." (an "E." exists at hedgeCues.test.ts:191).
- Edit tool refused the WT path in this session; edits were made with node scripts (exact-anchor replace, unique-match asserted) and verified by git diff (LF endings preserved; only the 11 + 14 inserted lines).
- Not exercised: F's legs share bytes by construction in LLMHelper; no code mutant separates them. Task 6 passes the 9th argument (not yet wired); no live run in this task.