# Report: line filter (`filterVerbalLines`) deleted

Status: DONE_WITH_CONCERNS. Commit `b3e23d4a` on `chore/remove-line-filter` (worktree `.claude/worktrees/whole-turn/.claude/wt-linefilter`). Not pushed, not merged.

## Files changed (git show --stat HEAD)
```
 electron/llm/WhatToAnswerLLM.diagLog.test.ts    |  10 +-
 electron/llm/WhatToAnswerLLM.hedgeCues.test.ts  |  13 +-
 electron/llm/WhatToAnswerLLM.ts                 |  17 +-
 electron/llm/verbalStreamFilter.diagLog.test.ts |  79 --------   (deleted)
 electron/llm/verbalStreamFilter.test.ts         | 141 +-------------
 electron/llm/verbalStreamFilter.ts              | 244 +-----------------------
 electron/test/golden/README.md                  |   2 +-
 electron/test/golden/interview60.answers.mjs    |   6 +-
 electron/test/golden/interview60.chains.mjs     |   4 +-
 electron/test/golden/interview60.chains.test.ts |   8 +-
 electron/test/golden/run.mjs                    |   4 +-
 11 files changed, 37 insertions(+), 491 deletions(-)
```

## What was deleted in verbalStreamFilter.ts
Everything on the brief's list: `filterVerbalLines`, HARD_DROP, shouldHardDrop, REWRITE_PATTERNS, DANGLER_RE, rewritePreamble, REWRITE_STARTERS, LIST_MARKER(_PREFIX), stripListMarker, MAX_DECISION_CHARS, decideFullLine, PartialDecision, decidePartialLine, the two-mode header comment.
- `diagLog`, DIAG_LOG and the `fs` / `path` imports: all their uses were inside the removed code (grep-checked), so they went too.
- `ANSWER_RESTART` import stays (used by cutAtWordBudget, line ~972 before the cut).
- No shared helper was found: every deleted name had callers only inside the removed functions.
- New file header is 3 lines (the old one described the two-mode filter, so it was false).
- No other function in the file had a comment about the removed filter's ordering.

## Test-first evidence
Before the code change (chains test and hedgeCues updated, new test G added), run of the two files:
```
 × interview60.chains.test.ts > ... takes stripCueBlock from the built filter beside the two filters it already used
 × interview60.chains.test.ts > ... composes it innermost, as WhatToAnswerLLM places it ...
 × WhatToAnswerLLM.hedgeCues.test.ts > D. the once-guard ...      (see "hedgeCues choice": first draft of my D rework failed)
 × WhatToAnswerLLM.hedgeCues.test.ts > G. a numbered answer passes the verbal chain unchanged
AssertionError: expected 'First point.\nSecond point.' to be '1. First point.\n2. Second point.'
 Test Files  2 failed (2)   Tests  4 failed | 10 passed (14)
```
G failing with the markers stripped is the proof the old chain changed numbered lines. Note: D's failure was my first rework (block only, no trailing text), not the old code; fixed before deletion (below). The three others are the expected reds.

After the deletion (those two files plus verbalStreamFilter.test.ts and WhatToAnswerLLM.diagLog.test.ts):
```
 Test Files  4 passed (4)
      Tests  189 passed (189)
```

## Gates
1. Full suite from %TEMP% with `--root <worktree>`:
```
 FAIL  electron/test/golden/interview60.prompts.test.ts   (known: needs dist-electron)
 Test Files  1 failed | 194 passed | 4 skipped (199)
      Tests  2522 passed | 80 skipped (2602)
```
   `interviewerTurn.replay.test.ts` loaded and passed (24 tests) in this run; only the one known file failed to load. Nothing else failed, so no base-commit comparison was needed. `node_modules/.vite` was a real directory (not a link); removed afterwards, confirmed gone.
2. `tsc --noEmit -p electron/tsconfig.json` (cwd = worktree): exactly the 6 known errors (GeminiLiveRouter.ts 127; ipcHandlers.ts 3491 x2, 3494; KnowledgeOrchestrator.ts 349, 351). None in a touched file.
3. Leftover grep (excluding `passes/`):
   - `docs/superpowers/plans/2026-09-04-answer-what-was-asked.md:1058` (an old plan, historical, untouched)
   - `electron/llm/prompts.ts:265` (historical comment, left per brief)
   - `interview60.report-html.mjs:260`, `interview60.report.html:288` (records, left per brief)
   - my own two mentions: a comment on new test G and the `not.toContain('filterVerbalLines')` pin in the chains test
   - `passes/` scripts and preregisters still name it (records, left). Note: `passes/2026-10-04-turn-followup/R/scripts/gemini.mjs` throws if the built filter lacks `filterVerbalLines`, so that old pass script can no longer run against a new build. It is a record; flagging only.

## The hedgeCues choice (case D)
Case D's stream was `__CUES__ ... 2| cue b\nTime: O(n)\n` then death. It relied on HARD_DROP swallowing `Time: O(n)` so no prose escaped. Without the filter that line is prose and reaches the reader, which would turn the failure into a mid-stream one (no redirect) and test something else.
First try: drop the `Time:` line, leave only the block. It failed: the early close reports cues only on the first prose character, so a block alone never reports and the once-guard is never exercised.
Chosen: end the stream on `Te` (`...\n2| first stream cue b\nTe`). The fence filter's 3-character carry holds those two letters back, so no prose reaches the reader, the early close has reported, the stream dies, the redirect runs, and the once-guard must drop the redirect's report. Assertions unchanged (one report, the first stream's two cues, redirect prose spoken). The comment was updated to say so.
Caveat: D now looks like D3 (which dies on `Te` with one cue). D still differs by carrying two cues, but the overlap is real. I kept D rather than delete it, since the brief said to keep what it is about.

## Other calls made (beyond the brief's list)
- `electron/test/golden/run.mjs` (the golden verbal suite) and its `README.md` line 108 also called `filterVerbalLines`. After deletion run.mjs would have thrown `filterVerbalLines is not a function`, so I removed it from its chain the same way (order of the rest unchanged) and fixed the README wording. Not in the brief; needed for the repo not to break.
- `verbalStreamFilter.diagLog.test.ts` deleted (diagLog gone from the file; its whole target was `filterVerbalLines`). `WhatToAnswerLLM.diagLog.test.ts` still guards the main-process-only rule for the one remaining diagLog; I reworded its 3 comments that pointed at the deleted file (and moved the helper's rationale into its own doc line).
- `WhatToAnswerLLM.ts`: besides the import and chain line, I reworded the `stripModelSentinel` doc and the compose comment, which cited `DROP_PREFIXES` (the old filter's list). The sentinel still has to run first, now because it hides the `__CUES__` opener from the cue/fence stages; I wrote that reason in. I also removed "the line filter" from the stripCueBlock comment.
- New test G lives in `WhatToAnswerLLM.hedgeCues.test.ts` (real chain through `generateStream`); the chains test only pins source text so a behavioural test there would not have failed before the change.
- Deleted list-marker describe in `verbalStreamFilter.test.ts` included a case that "`1| label` offer lines stay intact". Offer parsing is still covered by the `stripSuggestionBlock` / `extractSuggestions` describes, which I kept.

## Unsure about / residual risk
- Behaviour on live traffic is not re-measured: the evidence is the audit (0 of 2,475 in-app answers changed). Numbered or bulleted model output, `Time:`/`Space:` lines, clarifying-back openers and "I'll explain..." preambles now reach the reader as-is. Coding answers bypass this chain already. The new test G only pins the numbered case; there is no test for the other four now-unfiltered shapes.
- Line endings: the working copies of several touched files are CRLF (git warns on each); I preserved what each file had. The commit normalizes to LF as git does.
- I did not run the app live; this is a deletion proved by tests and type check, not a live exercise.
