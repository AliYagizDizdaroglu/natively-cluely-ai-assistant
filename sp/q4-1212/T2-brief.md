# T2: the answer guard on typed and screenshot answers (feat/local-llama-answer-guard)

Work and commit only in the worktree `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\.claude\worktrees\whole-turn\.claude\wt-llama`, on branch `feat/local-llama-answer-guard`. T1 has just landed on top of f9491121; `git log -3` shows its commits.

## Why

The answer guard (`electron/llm/answerGuard.ts`, `guardAnswerHead`) watches only the SPOKEN answer path (`WhatToAnswerLLM.ts` ~line 456-518). Answers that open with planning text ("The user is asking...", "Thinking...") or an error object are retried once or stripped there.

Typed questions and screenshot answers take other paths. They bypass WhatToAnswerLLM's filters: `ipcHandlers.ts` `gemini-chat-stream` (~line 458), `gemini-chat` (~411), `analyze-image-file` (~395), and the screenshot answer path used by hands-free screenshot cues (find it: grep for where screenshot images reach an LLM stream). So a meta head shows up raw there. That matters more once Qwen4 can answer: the local model trips the guard far more often than Gemini (q4-1210: 7 trips in 252 Qwen4 answers vs 0 of 6,218 Gemini answers).

## Requirements

1. **BEFORE measurement, first and before any code change.**
   - Write a throwaway script in `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\q4-1212\t2\`. It runs `classifyHead` (import or copy it verbatim from answerGuard.ts) over every stored typed and screenshot answer you can find. Sources:
     - a COPY of natively.db (never open the live file; copy it to the t2 folder first and read the copy read-only). Find the messages/answers table and which rows are typed or screenshot answers.
     - any flight export that holds screenshot answers.
   - Print ids, source and counts only, never the answer text. Record total answers scanned, hits by kind, and the ids.
   - Calibrate it once: feed it one known bad head (e.g. a string starting "The user is asking") and one clean head, and show it answers differently.
2. **Wrap the typed and screenshot streams in the guard**, behind the same `NATIVELY_ANSWER_GUARD` switch (read per call, default on).
   - Reuse `guardAnswerHead`; do not copy its logic.
   - There is no second model to redirect to on these paths, so the mode is `'strip'` (meta paragraphs dropped, the rest streams). A final trip (nothing left, or an error object) ends the answer with a short visible no-answer message the user can act on, instead of an empty bubble. Look at how the spoken path names its no-answer and match its style.
   - Non-streaming `gemini-chat` and `analyze-image-file`: apply the same classify-and-strip to the full text (a tiny helper over the same functions, or run the full string through `guardAnswerHead` as a one-chunk stream).
   - Log one line per decision with the same shape as the spoken path: `guard: pass held=Nc Nms` / `guard: trip kind=... action=... path=typed|screenshot`, to console and diagLog (whatever the spoken path uses).
   - Do not change the guard patterns: they are calibrated (11/11 caught, 0/6,218 false).
3. **Tests first (vitest, injected/mocked streams; nothing real is called):**
   - for each wrapped path: a clean answer passes byte-identical; a meta head is stripped; a final trip shows the no-answer message; the guard off (`NATIVELY_ANSWER_GUARD=0`) passes the meta head unchanged.
   - Note: `electron/vitest.setup.ts` sets the guard to '0' for the whole suite, so the new tests must set it on themselves and restore it.
   - Mutation: unwire the guard from one path and show which test fails.
4. **AFTER measurement:** replay the same stored answers through the wrapped code's guard function (the real wrapper, fed each stored answer as a stream in 1-3 chunk splits). Report:
   - trips by kind and ids, which must equal the BEFORE hits;
   - held ms p50 / p90 / max on clean answers;
   - clean answers whose output changed: must be **0** (byte compare).

## Rules

- **Tests:** `npx vitest run <your test files>`, then the full suite `npx vitest run`. Report BEFORE and AFTER counts: T1's report gives the after-T1 count; re-measure it at your start.
- **Type-check:** `npx tsc -p electron/tsconfig.json --noEmit`. No new errors (the pre-existing count is in T1's report: `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\q4-1212\T1-report.md`).
- **Do not touch:**
  - `natively_debug.log.1`;
  - `electron/services/faultDrill.ts` (its working-tree mark is not yours).
- **Repository hygiene:** no npm install, no stash, no `add -A`. Stage only your files, by name. The throwaway script and DB copy stay out of the repo.
- **Never:**
  - read or print `.env` or credential files;
  - print any answer or prompt text;
  - spawn subagents;
  - start the app.
- **Commit:** messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Report:** write the full report to `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\q4-1212\T2-report.md`, covering the before/after table, tests, mutation, and concerns. Return only the status, commit SHAs, a one-line test summary, and concerns.
