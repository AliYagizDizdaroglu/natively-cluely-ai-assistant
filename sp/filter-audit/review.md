# Review: delete `filterVerbalLines` (54025643..b3e23d4a, chore/remove-line-filter)

Verdict: **APPROVE_WITH_NITS**. The deletion is complete and the remaining chain order is unchanged. No caller in the repo is broken. One stale comment should be fixed. Lab harnesses outside the repo will refuse once MAIN's dist is rebuilt.

Reviewed against the request: delete the line filter, add nothing in its place. The diff was read whole, and the worktree was checked with `git -C <wt> grep` at b3e23d4a. Lab scripts in natively-lab/sp were checked with grep. I did not run any tests; the pass counts are the implementer's.

## Findings

### S1 should-fix: stale comment says the line filter still holds openers
`electron/llm/WhatToAnswerLLM.hedgeCues.test.ts:167` (the D3 comment) reads:
> The window is up to 3 characters, up to 48 for an opener the line filter holds ("I'm going to walk you through").

This is now false. The line filter is gone, so the pre-token window is the fence filter's 3-character carry, plus a leading offers block (D4). The brief said to update comments that describe the removed filter. The leftover gate missed this one because it greps symbol names, not the words "line filter". Fix: drop the "up to 48 ..." clause.

### S2 should-fix (outside the repo, heads-up only): lab chain mirrors will refuse after MAIN's dist is rebuilt
These lab harnesses load MAIN's `dist-electron/electron/llm/verbalStreamFilter.js` live (not from a snapshot) and call `filterVerbalLines`:
- `sp/q4-1210/night/lib/app-chain.mjs:12,24`: refuses on purpose ("REFUSED: verbalStreamFilter.js does not e…"). Good, it fails loudly.
- `sp/lv-1205/lib/app-filter.mjs:10,14`: throws "app filter: filterVerbalLines missing from MAIN dist".
- `sp/bq-1204/lib/app-chain.mjs:12,18`: no guard, so it throws `TypeError: filterVerbalLines is not a function` partway through a run.
- `sp/et10/et-extract.mjs:12,24`, used by l20c/l20d/et38. It is pinned "unchanged" in PREREGISTER-l20d.
- About 100 older scripts (fix-11xx qwen-clean/build-clean, validation-hour mutants, spike-*.mjs). These are records.

None of this is in the diff, and none of it is wrong. All of them fail loudly. But any December harness that is re-run needs its mirror edited the same way first, and each one's "exactly as WhatToAnswerLLM composes it" claim is now stale. The q4-1212 and q4-1214 nights do not use these mirrors: grep finds only a self-contained bundle in q4-1212/t2. Also already flagged in the implementer's report: `passes/2026-10-04-turn-followup/R/scripts/gemini.mjs:29-31` throws on a new build. It is a record.

### N1 nit: the diag-log stream marker is gone
`>>> filterVerbalLines started (streaming)` was written once per filtered stream, including a redirect's second stream. Two lab readers use it as the stream boundary: `sp/grade-answers.mjs:22,30` and `sp/observe-live-only.mjs:31`, both dated 2026-10-04. On new logs they would find 0 streams. Nothing in the repo parses it: metrics.mjs, report-html.mjs, interview60.run.mjs and scripts/export-interview.mjs read only `first token`, `answer head`, `word budget`, `verbal primary FAILED pre-token` and the route lines, and all of those remain. The `HARD_DROP`, `LIST_MARKER`, `rewrite` and `<<< flush yielded` lines were read only by sp/filter-audit's own scripts (log-counts, by-month, filters). Those scripts can't be re-run on future logs, which is expected.

### N2 nit: case D now depends on the fence filter's carry length
`WhatToAnswerLLM.hedgeCues.test.ts:120-123`. The rework is sound and still tests the once-guard:
- If the guard is removed, the redirect's CHUNKED block reports CUES a second time, so `toHaveBeenCalledTimes(1)` fails.
- If the first stream never reported, the single call would carry CUES, not `['first stream cue a','first stream cue b']`, so `toHaveBeenCalledWith` fails.

D is non-vacuous in both directions. It is now coupled to `CARRY_LEN` (3) in `verbalStreamFilter.ts:53`. If the carry shrinks, "Te" escapes, the failure becomes mid-stream, and D fails loudly, not silently. D now differs from D3 only by two cues in one chunk versus one cue then a separate "Te" chunk. That overlap is acceptable, but D could be merged into D3 later. The comment on lines 121-122 is one very long line.

### N3 nit: G is a calibrated negative pin, covering one of five shapes
`WhatToAnswerLLM.hedgeCues.test.ts:225-231`. It goes through the real chain via generateStream, and it failed before the deletion (markers were stripped). So it is meaningful. It pins only the numbered-list shape. `Time:`/`Space:` lines, clarifying-back openers, "I'll explain…" preambles and bullets now also reach the reader untested. That is fine under "nothing replaced".

Related: the golden verbal suite's `no_notation` check (`problems.verbal.mjs:82`) flags list markers. Before, the filter stripped them before the check saw them, so it could only fire on markers the filter missed. Now it fires on any list the model writes. This is more honest about what the app shows, but `run.mjs` results are not directly comparable to pre-change runs on that check.

### N4 nit: the sentinel doc's reason is slightly over-broad
`WhatToAnswerLLM.ts:178-180` says the sentinel must run first because it "hides the actual opener (a __CUES__ block) from" the cue AND fence filters. Only stripCueBlock reads the opener. The fence filter does not care. The comment at line 433 ("the cue block would not open the stream the cue filter reads") is accurate.

### N5 nit, pre-existing: the offline mirrors were never exact
The brief says the arms "must match the app exactly". Against the app (`stripUnknownMarkers(stripSpokenNotation(stripSuggestionBlock(filterCodeFences(stripCueBlock(stripModelSentinel(raw))))))`, WhatToAnswerLLM.ts:465-468):
- `interview60.answers.mjs:201,274`: same order, minus the sentinel strip and stripUnknownMarkers. These are app-only (no sentinel offline). Same as base.
- `interview60.chains.mjs:89`: has no `filterCodeFences`. This was true at base too.
- `run.mjs:207`: has no `filterCodeFences` or `stripSpokenNotation`. This was true at base too.

For each file, the change removed exactly the `filterVerbalLines(...)` wrapper and kept every other stage and nesting. The diff introduced no new divergence.

## Checks with no finding
1. **Callers.** `git grep` over the whole worktree (excluding passes/) for every removed symbol (filterVerbalLines, HARD_DROP, shouldHardDrop, REWRITE_PATTERNS, rewritePreamble, LIST_MARKER, decideFullLine, decidePartialLine, MAX_DECISION_CHARS, DROP_PREFIXES, "flush yielded") finds only:
   - the plan doc;
   - prompts.ts:265;
   - report-html.mjs:260 and report.html:288;
   - the new comment and pin at hedgeCues:225 and chains.test:23.

   Every other importer of verbalStreamFilter uses only surviving exports: IntelligenceEngine (trimCues), ipcHandlers (stripSuggestionBlock), negotiationCard.test (SPOKEN_WORD_GUARD), the spokenNotation tests, and `harness.mjs:20` `verbalFilter()`, whose only destructurer is run.mjs, now fixed. No .cjs, .mjs or .ps1 in the repo outside passes/ destructures `filterVerbalLines` from dist-electron.
2. **Chain order.** In the app, the change is exactly `filterVerbalLines(filterCodeFences(...))` → `filterCodeFences(...)` (WhatToAnswerLLM.ts:468). The rest is untouched: stripModelSentinel innermost, then stripCueBlock, filterCodeFences, stripSuggestionBlock, stripSpokenNotation, and stripUnknownMarkers outermost, all wrapped by restartable → withVerbalFallback → cutAtWordBudget → tapFirstToken. ANSWER_RESTART is yielded outside `filtered` (restartable), so the filter never saw it.
3. **Hidden dependencies.**
   - The filter held up to 48 characters at the start of each line, and always kept a line's `\n`.
   - Nothing downstream relied on that hold. Removing it only shortens the pre-token window, from ≤48 characters to ≤3; see S1 for the comment that still describes 48.
   - The newline handling was identity on lines it did not drop.
   - stripSuggestionBlock never relied on the filter running first. The deleted comment's only point was that the filter had to leave `1| label` intact.
   - `fs` and `path` left verbalStreamFilter.ts together with diagLog. Neither is imported anymore, and process.type is no longer read there.
   - WhatToAnswerLLM's own diagLog test (`WhatToAnswerLLM.diagLog.test.ts`) still guards the main-process-only rule.
4. **Tests.** The chains.test pin swaps `not.toContain('filterVerbalLines(gen())')` for the stronger `not.toContain('filterVerbalLines')`. The removed verbalStreamFilter.test blocks are the three `filterVerbalLines` describes plus `runFilter`. No other function's case was removed. Offer parsing (`1| label`) is still covered by the extractSuggestions and stripSuggestionBlock describes.
5. **Orphans.** The `ANSWER_RESTART` import in verbalStreamFilter.ts is still used by cutAtWordBudget. No shared helper was deleted: every removed name had callers only inside the removed code. Deleting verbalStreamFilter.diagLog.test.ts is correct, because its only target was gone. The vitest/runtime-swap helper rationale moved to `WhatToAnswerLLM.diagLog.test.ts:16`.

## Not shown
- I did not run the tests or tsc; the pass counts are the implementer's (2522 passed, 1 known load failure, 6 known tsc errors).
- There was no live app exercise. The behavioural evidence is the audit (0 of 2,475 in-app answers) and the replay (3,393 of 3,394 identical).
- Lab harnesses were checked by grep only. I did not try running any against a rebuilt dist.
