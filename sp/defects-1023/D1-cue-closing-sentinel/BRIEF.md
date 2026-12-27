# D1 — closing `__CUES__` leaks into the shown answer (brief for the implementer)

## Where this fits
Natively (Electron interview assistant). Defect queue item 1 after flight r3 (2026-10-23), which FAILED only on this: a bare `__CUES__` line was shown above the spoken answer (item RH15).

## Root cause (established; do not re-derive, but you may verify)
- The model is told (CUE_RULE, `electron/llm/prompts.ts`) to OPEN its reply with `__CUES__` and `N| phrase` lines, then the spoken answer.
- In 9 of 1,339 recorded cue replies (~0.7%) it ALSO CLOSES the block with a second `__CUES__` line before the answer:
  ```
  __CUES__
  1| Recommendation model dropped conversion
  2| Added caching and latency guardrails
  __CUES__
  At Pandora, we shipped ...
  ```
- `extractCues` and `stripCueBlock` (`electron/llm/verbalStreamFilter.ts`, ~lines 438–552) end the block at the first non-empty non-cue line and pass THAT line and everything after it through as prose — so the closing `__CUES__` is shown.
- Second path to the same leak (streaming only): the early-close rule (`if (head !== '' && !CUE_LINE_PREFIX.test(head))`) releases a partial line as prose as soon as it cannot become a cue line. A partial closing sentinel (`_`, `__C`, `__CUES`) fails CUE_LINE_PREFIX, so it is released before the line completes.
- Evidence: app log of r3 shows cues extracted (`[Answer] cues: [two phrases]`) yet `[Answer] full: "__CUES__\nAt Pandora..."`; verbal-diag shows the same head on 2026-10-06 (x2) and 2026-10-12 (x1).

## Required behaviour
1. Inside the cue block (after the opening sentinel, before the first prose line), a line whose trimmed text is exactly `__CUES__` is CONSUMED like a blank line: never shown, never a cue. The block stays open; the next non-empty non-cue line starts the prose, as today.
2. Streaming: while in the block, a partial line whose trimmed text is a proper prefix of `__CUES__` (e.g. `_`, `__`, `__CUE`) is HELD (not early-closed). It is released as prose only when it can no longer become the sentinel line (a character that breaks the prefix, or end of stream with an incomplete sentinel → prose, as today's prefix-phase rule does).
3. `extractCues(text)` and the joined output of `stripCueBlock` over ANY chunking of `text` stay equal (existing invariant + fuzz test). Extend the fuzz/equivalence test so its generated texts include a closing-sentinel line.
4. Unchanged: no sentinel at the start → text untouched; a `__CUES__` appearing AFTER the prose has begun stays in the prose (out of scope); `__MORE__` handling (stripSuggestionBlock) untouched; trimCues untouched; no prompt change.

## Tests first (watch each fail on the current code, then pass)
- extractCues: the RH15 shape above → cues = the 2 phrases, prose starts with "At Pandora" (no sentinel anywhere in prose).
- extractCues: CRLF and surrounding spaces around the closing sentinel line.
- stripCueBlock: the RH15 text split at EVERY index into 2 chunks, and char-by-char → joined output has no `__CUES__`, equals extractCues prose; onCues gets the 2 phrases once.
- stripCueBlock: a chunk boundary inside the closing sentinel (`...guardrails\n__CU` + `ES__\nAt Pandora...`).
- A prose line that merely starts with `__` but is not the sentinel (`__init__ is a method`) right after the cues → released as prose intact, same as before.
- Regression: all existing tests in `electron/llm/verbalStreamFilter.test.ts` and `verbalStreamFilter.diagLog.test.ts` pass unchanged.

## Replay (no-side-effect proof; lab script, NOT in the repo)
Write `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\defects-1023\D1-cue-closing-sentinel\replay.mjs`: load the OLD extractCues (from `git show ea9cfa60:electron/llm/verbalStreamFilter.ts`, or the built `dist-electron/llm/verbalStreamFilter.js` of MAIN) and the NEW one (your build), run both over every unique `"raw"` string found in `answers*.json` files under `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\electron\test\golden` (recursively, skip node_modules) — 6,403 unique raws when last counted. Print: total, changed count, and for each changed raw only (a) whether the ONLY difference is the removal of sentinel line(s) from the prose and (b) cues old vs new equal. Expected: changed = the double-sentinel raws only (about 9–10), each "only sentinel removed". Print counts and ids/files only — never answer text.

## Constraints
- Work ONLY in the worktree `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\.claude\worktrees\whole-turn\.claude\wt-d2`, branch `fix/cue-closing-sentinel` (already created at ea9cfa60). Do not touch MAIN's checkout or any other worktree. Do not push. Never `git stash`, never `git add -A/-u`.
- Minimal change: only `electron/llm/verbalStreamFilter.ts` and its test file(s). Match the file's comment style (short provenance comment with the date 2026-10-23 and "r3 RH15").
- Type check: `npx tsc -p electron/tsconfig.json --noEmit` has 6 pre-existing errors; report the count before and after (must be equal).
- Run the filter tests with vitest from the worktree (`npx vitest run electron/llm/verbalStreamFilter.test.ts electron/llm/verbalStreamFilter.diagLog.test.ts`); also run the whole `electron/llm` folder's tests and report pass/fail counts.
- Commit (one commit) on the branch: `fix(cues): a closing __CUES__ line inside the cue block is consumed, not shown` with a body naming r3 RH15 and the replay counts. End the message with: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Do not dispatch subagents. Never print or read .env values.

## Report
Write the full report to `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\defects-1023\D1-cue-closing-sentinel\REPORT.md`: tests written (with the fail-before output lines), the diff summary, test results, tsc counts, replay output, commit sha, and anything you were unsure about. Return only: status (DONE / DONE_WITH_CONCERNS / BLOCKED), commit sha, one-line test summary, replay changed count, concerns.
