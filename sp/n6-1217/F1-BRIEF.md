# F1 brief: an answer that ends with nothing to show is redirected, not failed

Read this first — it is your requirements.

## Where you work
- Worktree: `C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5`
  (branch `night/n5-1216`, HEAD bb3a7914, tree clean). Commit there. Never push, never `git stash`, never `git add -A` / `git add .`,
  never `git worktree remove`; `git add` only the files you changed, by path. Commit trailer, last line:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- node_modules is a junction to MAIN; do not touch it.
- Do NOT dispatch subagents.

## The defect (flight 2026-12-16T19-57-47-n5-flight, item RH09)
The verbal hedge (LLMHelper.streamGeminiWithHedge) picks its winner on the FIRST raw token and aborts the other leg. 3.5-lite won at
2953 ms, but its whole reply was the `__MORE__` offers block with no spoken answer. `stripSuggestionBlock` removed the block
(warning `offers block before the spoken answer (shown after it)`), so the filtered stream ENDED NORMALLY WITH NO VISIBLE TEXT.
`WhatToAnswerLLM.withVerbalFallback` (electron/llm/WhatToAnswerLLM.ts ~line 74) redirects to the other Flash Lite only when the
primary THROWS before its first content; a primary that completes with nothing falls through, the engine records
`answer failed kind=failed`, and the user sees the canned "Could you repeat that?".

## The fix (lowest rung: reuse the existing redirect)
In `withVerbalFallback`: when the primary stream completes normally and produced no visible content, and the answer was not
aborted (`answerSignal?.aborted` false), take the SAME redirect path a pre-token failure takes: `pickFallback()`, the
`__model_source:<model> (fallback)__` label, `makeFallback(model)`. One redirect only — the fallback's own empty end is today's
handling (no second redirect).
- "Visible content" = a chunk with non-whitespace text. A whitespace-only chunk, or an empty string, does not count as started.
  Check what the filtered stream can yield when the model wrote only an offers block (e.g. whitespace, the hedge's
  `__model_source:... (hedge)__` re-announcement — read nameStallSwitch: it announces just ahead of the first words, so confirm in a
  test what reaches withVerbalFallback in the offers-only case). If a sentinel/label chunk can reach it ahead of nothing, it must not
  count as content. Keep chunks that were yielded flowing through unchanged.
- Log, one line, the same style as the pre-token line:
  `[WhatToAnswerLLM] verbal primary ended with no answer text — redirecting to <model>` and the matching `diagLog(...)`.
- Set nothing else. In particular: `gst.redirected` is set by pickFallback already (keep it so); the offers/cues once-guards
  stay as they are (the fallback must not report suggestions a second time — check the existing once-guard covers it).
- Do not change LLMHelper's hedge, the guard, the filters, or the typed-chat path (ipcHandlers).

## Tests first (watch each fail before the fix)
Put them beside the existing redirect tests (`electron/llm/WhatToAnswerLLM.hedgeRedirect.test.ts` is the closest pattern; read it
and reuse its harness):
1. Primary yields only an offers block (`__MORE__` … in the real grammar, see verbalStreamFilter tests) then ends → the fallback model
   is asked, its text is the answer, the `(fallback)` label is yielded, the "ended with no answer text" line is logged.
2. Primary yields only whitespace then ends → redirected the same way.
3. Primary ends empty AND the fallback ends empty → no third request; the outcome equals today's (whatever the engine sees today
   for an empty answer).
4. Primary yields real text → no redirect (regression pin).
5. Answer aborted (answerSignal aborted) while the primary is empty → no redirect.
6. Offers callback: in case 1, onSuggestions fires at most once.
Break the fix on purpose once (e.g. remove the new branch) and confirm tests 1–2 fail, then restore.

## Commands
Tests (from a temp cwd so log writes land there):
```
mkdir -p "$TEMP/n6vt" && cd "$TEMP/n6vt" && node "C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/node_modules/vitest/vitest.mjs" run --root "C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5" --config "C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/n6-1217/vitest.n6.config.mjs" <files>
```
Run the affected files while working (WhatToAnswerLLM*.test.ts, verbalStreamFilter.test.ts, streamTaps.test.ts), then the FULL suite
once at the end (no file args) and report pass/fail counts and the names of any failing tests (I compare them with the base; do not
check out or stash anything to compare yourself).
Type check: `npx tsc --noEmit -p electron/tsconfig.json` from the worktree root; "clean" = no error in a file you touched
(pre-existing errors elsewhere are known).
The Bash tool refuses compound git commands in this session: run git as simple `git -C <worktree> ...` commands, one per call.

## Report
Write the full report to `C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/n6-1217/F1-REPORT.md`: what changed (file:line), what
reaches withVerbalFallback in the offers-only case (as found), each test and its fail-before/pass-after, the break-on-purpose result,
full-suite counts, tsc result, commit sha. Return only: status (DONE / DONE_WITH_CONCERNS / BLOCKED), commit sha, one-line test
summary, concerns.
