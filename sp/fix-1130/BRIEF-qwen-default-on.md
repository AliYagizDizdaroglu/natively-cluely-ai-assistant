# Brief: Qwen local fallback ON by default (fix-1130)

Read this first — it is your requirements, with the exact values to use verbatim.

## Where this fits
The app (Electron, `electron/`) answers interview questions with Gemini. A local Qwen model via Ollama joins as a backup leg when Gemini stalls/fails (`electron/llm/qwenFallback.ts`, `qwenLocal.ts`, hedge in `LLMHelper.streamGeminiWithHedge`). Today it runs only with `NATIVELY_QWEN_FALLBACK=1`. The user ruled 2026-11-30: **on by default**. Two flights with it on: 0 failed answers.

## Repo / branch
- Repo: `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant` (call it MAIN). Do NOT edit MAIN's working tree; MAIN is checked out on `fix/coding-style-suffix-all-gemini` at `b22bb66d` and other sessions share it.
- You run in your own git worktree. First command: `git switch -c fix/qwen-default-on b22bb66d` (base must be exactly b22bb66d).
- Commit on `fix/qwen-default-on` only. Trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never `git add -A`, never `git stash`, never push, never start the Electron app, never use Monitor or `tail -f`, never dispatch subagents.
- If your worktree has no `node_modules`, create a junction to MAIN's: `cmd /c mklink /J node_modules "C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\node_modules"`. NEVER run `git worktree remove` or any recursive delete on a folder containing that junction.

## Required semantics (exact)
`NATIVELY_QWEN_FALLBACK`:
| value (after trim) | result |
|---|---|
| unset | ON |
| `''` (empty / whitespace) | ON |
| `'1'` | ON |
| `'0'` | OFF |
| anything else (`yes`, `true`, `2`, `on`, `off`, …) | throw, message names `NATIVELY_QWEN_FALLBACK` and says `"1"`/unset = on, `"0"` = off |

Everything that today keys on "the flag is exactly '1'" must key on this rule instead:
1. `electron/llm/qwenFallback.ts` `qwenFallbackEnabled` (+ its doc comments: "Off unless exactly '1'" etc.).
2. `electron/llm/qwenShadow.ts` `qwenShadowEnabled`: the shadow may run only when the fallback is OFF, i.e. fallback value trimmed === `'0'` AND shadow flag === `'1'`. It must not throw on a bad fallback value (startup validation throws elsewhere). Keep the no-import-between-modules rule; `qwenFallback.test.ts` pins the spellings agree — extend it so it also pins that the two modules agree on on/off for unset, '', '1', '0'.
3. `electron/test/golden/interview60.run.mjs` `appStop`: release Qwen unless the flag is `'0'` (keep `opts?.releaseQwen !== false`). The line `process.on('exit', appStop);` must stay byte-identical (launchers grep for it).
4. grep `electron/` (and `electron/test/golden/*.mjs`) for every other reader of `NATIVELY_QWEN_FALLBACK` / `=== '1'` on it, and the drill guard (`armGeminiFailDrill … qwenOn`). Report each one and what you did.
5. `describeQwenFallbackAtStartup`: with `'0'` → `['[Main] qwen fallback: off']` (unchanged text). With it on, keep today's lines; if unset/empty, add nothing else unless a test needs it (do not invent new log formats).

## Tests (test first — watch each new one fail before the change)
- New/changed unit tests pinning the table above for `qwenFallbackEnabled` and `qwenShadowEnabled` (unset → shadow off even with shadow '1'; '0' + shadow '1' → shadow on).
- Every existing test that relies on "unset or '' means off" (e.g. `hedgeBaseline.test.ts` "with NATIVELY_QWEN_FALLBACK off, every hedge scenario equals the baseline", `qwenFallback.hedge.test.ts:280`, `qwenBreaker.test.ts:306`, `qwenFallbackMeeting.test.ts:83`, `LLMHelper.qwenRunnerOptions.test.ts`, `qwenShadow.test.ts`, others you find) must now set `'0'` explicitly to mean off. Do not weaken any assertion.
- A test proving default-ON is harmless with **no Ollama**: flag unset, Ollama fetch rejects (connection refused) → meeting-start warm-up does not throw, a stalled-Gemini answer still completes from Gemini, and after N failures the breaker opens. If the existing suites already prove one of these with the flag '1', parametrize to also run with the flag unset rather than duplicating. If any of these is NOT true in the code, STOP and report it (do not patch behaviour beyond the flag rule).

## Gates (run, quote the summary lines in your report)
- From your worktree: `node node_modules/vitest/vitest.mjs run` (full suite). Baseline at b22bb66d: 2644 pass, 0 fail.
- `node node_modules/typescript/bin/tsc --noEmit -p .` and `node node_modules/typescript/bin/tsc --noEmit -p electron/tsconfig.json` — the second has exactly 6 pre-existing errors; you must add 0.

## Report
Write the full report to `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\fix-1130\report-qwen-default-on.md`: commits, files, every reader found (item 4), test names added/changed, gate outputs, anything you could not do. Return only: status (DONE / DONE_WITH_CONCERNS / BLOCKED / NEEDS_CONTEXT), commit SHAs, one-line test summary, concerns.
