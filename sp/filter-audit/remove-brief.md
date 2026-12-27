# Brief: remove the dead line filter (`filterVerbalLines`) from the spoken-answer chain

## Why
A filter audit (natively-lab/sp/filter-audit/REPORT.md) found that `filterVerbalLines` changed:
- 0 of 2,475 in-app answers since 2026-10-01;
- 1 of 3,394 replays of saved raw model outputs, from a lab-only arm.

The user approved deleting it. The goal is less code. Do not replace it with anything.

## Where to work
- Worktree: `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\.claude\worktrees\whole-turn\.claude\wt-linefilter`
- Branch: `chore/remove-line-filter`, based on `fix/coding-style-suffix-all-gemini` @54025643.
- Run every git command with `git -C <worktree>`. Do not touch any other checkout: not MAIN at `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant`, not wt-llama. No push, no merge, no stash, no `add -A`. Stage files by explicit path.

## What to delete
In `electron/llm/verbalStreamFilter.ts`, remove `filterVerbalLines` and everything that only it uses:
- `HARD_DROP`, `shouldHardDrop`
- `REWRITE_PATTERNS`, `DANGLER_RE`, `rewritePreamble`, `REWRITE_STARTERS`
- `LIST_MARKER`, `LIST_MARKER_PREFIX`, `stripListMarker`
- `MAX_DECISION_CHARS`, `decideFullLine`, `PartialDecision`, `decidePartialLine`
- the header comment describing the two-mode filter

Also apply these rules:
- **diagLog and its imports:** if `diagLog`, or the `fs`/`path` imports, become unused in that file, remove them too.
- **Shared helpers:** keep anything still used by another export. Check each one with grep before deleting.
- **Comments:** update comments in other functions that describe the removed filter's ordering. Example: a comment saying "This filter runs BEFORE stripSuggestionBlock".

## Callers to update
Remove `filterVerbalLines` from the chain, keeping every other stage and the order of the rest unchanged:
- `electron/llm/WhatToAnswerLLM.ts`: the import, the composed chain (around line 471), and the comments describing the chain (around lines 178 and 431).
- `electron/test/golden/interview60.answers.mjs` (around lines 35, 201, 274) and `electron/test/golden/interview60.chains.mjs` (around lines 28, 89). These are the offline flight arms that replay the shipped chain, so they must match the app exactly.

## Tests
**Test first.**
1. Update `electron/test/golden/interview60.chains.test.ts`. It pins the chain text, so make it expect the new chain without `filterVerbalLines`.
2. Add one test showing that a numbered line such as `1. First point.\n2. Second point.` now passes through the verbal chain unchanged. Put it where the chain is tested; `WhatToAnswerLLM` tests or the chains test are both fine.
3. Run both and watch them fail.
4. Delete the code.
5. Run them again and watch them pass.

Then clean up the tests that only covered the deleted code:
- **`electron/llm/verbalStreamFilter.test.ts`:** delete the `filterVerbalLines` describe blocks and the helper that uses it. Keep every other block.
- **`electron/llm/verbalStreamFilter.diagLog.test.ts`:** it tests that this file's diagLog writes only from the main process, using `filterVerbalLines`.
  - If diagLog was removed from the file, delete this test.
  - If diagLog remains, retarget the test to another function that still logs.
- **`electron/llm/WhatToAnswerLLM.hedgeCues.test.ts` (around line 123):** it relies on a 'Time:' line being HARD_DROPped. Rework that case so it no longer relies on the line filter, keeping what the test is actually about (one cue report, not two). Explain your choice in the report.

## Leave alone
- `electron/llm/prompts.ts:265`: it's a historical comment. Change the wording only if it now states something false.
- `interview60.report-html.mjs` and `report.html`: these are records.
- Everything under `passes/`.

## Gates
Run all of these from `%TEMP%`, not from the worktree. Report exact pass/fail counts.
1. **Tests:** `cmd /c "npx --prefix ""C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant"" vitest run --root ""<worktree>"""`. This runs the full suite. Two files are known to fail to load in a fresh worktree: `interviewerTurn.replay.test.ts` and `interview60.prompts.test.ts`, which needs dist-electron.
   - If anything else fails, run the same failing file on the base commit to show whether it was pre-existing.
   - Afterwards, delete the real folder `<worktree>/node_modules/.vite` if the run created it. It is a real folder, not a junction.
2. **Type checks:** run `npx --prefix <MAIN> tsc --noEmit -p electron/tsconfig.json` with the worktree root as cwd. Six errors already exist in other files (GeminiLiveRouter, ipcHandlers, KnowledgeOrchestrator); no new errors are allowed in the files you touch.
3. **Leftovers:** `git -C <worktree> grep -n "filterVerbalLines\|HARD_DROP\|LIST_MARKER\|rewritePreamble"` must show only the records and comments listed under "Leave alone".

## Commit
Make one commit, staged by explicit paths. Message: `refactor(verbal): delete the line filter (0 of 2,475 in-app answers changed since October)`. End it with the line:
`Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## Report
Write the report to `C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/filter-audit/remove-report.md`. It must contain:
- the files changed and lines removed/added (`git diff --stat`)
- the test-first evidence: the fail output, then the pass
- the gate outputs
- the choice you made for the hedgeCues test
- anything you were unsure about

Return only: status, the commit sha, a one-line test summary, and any concerns. Do not dispatch subagents.
