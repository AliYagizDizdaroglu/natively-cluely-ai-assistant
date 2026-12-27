# Brief: Qwen-fallback review follow-ups (fix-1126)

Read this first — it is your requirements, with the exact values to use verbatim.

## Where you work
- You run in your OWN isolated worktree (your session's working directory). FIRST step, in it: `git switch -c fix/qwen-followups-1126 9525accb` (MAIN's head; your worktree may start on another commit, ignore that commit's content). Confirm `git log --oneline -1` shows 9525accb. Commit ONLY on that branch, in your own worktree (`git add <exact paths>`, never `git add -A`, never `git stash`). Never touch MAIN's checkout or any other worktree.
- If `node_modules` is missing in your worktree, create a directory junction to MAIN's: `cmd /c mklink /J node_modules "C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\node_modules"` (from your worktree root). Do not npm install. Do not commit the junction.
- Lab files (outside the repo, not committed): `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\...`.
- Background context (read only if needed): `natively-lab\sp\fix-1125\REVIEW-warm-and-qfflight.md` items 2-5.

## Rules
- Test first: write each test, run it, SEE IT FAIL, then implement. Report the red and green runs.
- No app start, no real Ollama/Gemini/network calls in tests (inject fetch). Do not dispatch subagents. Do not use Monitor or `tail -f`.
- Never read or print `.env`, credentials, or any key. Surgical: every changed line traces to an item below. Match existing style.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Background fact (proven live 2026-11-25)
Ollama RELOADS a loaded model when a request's runner options differ (num_ctx, num_batch), and an aborted request cancels the load. The Qwen fallback legs send `OPTIONS` from `electron/llm/qwenShadow.ts` (`num_ctx: 16384, num_batch: 2048`). Any other request to that same model with default runner options forces a reload, which can kill the next leg at its 8333 ms first-token deadline.

## Items

### A. App Ollama paths send the legs' runner options to the fallback model (electron/LLMHelper.ts)
`callOllama` (~line 481) and `warmUpOllamaModel` (~line 437) post to /api/generate with default runner options. When the target model name equals `qwenFallbackModel()` (from `electron/llm/qwenFallback.ts`), the request must include `num_ctx: OPTIONS.num_ctx, num_batch: OPTIONS.num_batch` (import OPTIONS from `./llm/qwenShadow`; derive, do not copy numbers). Keep callOllama's existing sampling (`temperature 0.7, top_p 0.9`) unchanged. For any other model the body must be byte-identical to today. Put the rule in ONE small exported helper (e.g. `qwenRunnerOptionsFor(model, env)` returning `{num_ctx, num_batch}` or `{}`) in `electron/llm/qwenFallback.ts`, used by both call sites. Tests: fallback model → body has both fields equal to OPTIONS'; another model → no num_ctx/num_batch keys.

### B. Start-up "Hello" must not evict Qwen (electron/LLMHelper.ts `initializeOllamaModel` ~line 596)
Observed 2026-11-25 12:01: the app starts LLMHelper with useOllama=true, the configured model is missing, so it auto-selects `/api/tags`' FIRST model (now `hf.co/unsloth/Inkling-2-Mini-GGUF:UD-Q3_K_XL`) and sends it "Hello"; Ollama evicted the pinned Qwen (13.5 GB, both don't fit in VRAM). Fix: when `qwenFallbackEnabled()` is true and the fallback model is in the available list, auto-select the fallback model instead of `availableModels[0]` (both in the main path and in the catch fallback). Flag OFF → behaviour unchanged (first model). Together with A, the Hello then reaches Qwen with matching runner options (no reload, no eviction). Tests: flag on + Qwen listed second → Qwen selected and "Hello" sent to it with the runner options; flag off → first model as today; flag on but Qwen not listed → first model as today.

### C. Release Qwen when the app ends
1. Harness (`electron/test/golden/interview60.run.mjs`, `appStop()` ~line 197, synchronous, also an 'exit' listener): after the tree kill, if `process.env.NATIVELY_QWEN_FALLBACK === '1'`, synchronously POST `{"model": <NATIVELY_QWEN_FALLBACK_MODEL or the default 'qwen3.8-27b:ud-q3_k_xl'>, "keep_alive": 0}` to `http://127.0.0.1:11434/api/generate` with a hard timeout of 5 s (e.g. `execFileSync('curl.exe', [...], {timeout: 5000})` inside try/catch; Ollama down must not throw). Log one line `APP STOP  qwen release model=<name> ok|failed`. No prompt, no options (an empty keep_alive-0 request expires the runner without loading).
2. App quit (find the `before-quit` handler that calls `void qwenMeetingEnd()` — fire-and-forget, the process exits before the POST lands): make the release actually land on quit, bounded: if the Qwen meeting model is held, `event.preventDefault()` once, await the release with a 3000 ms cap, then quit again; a second before-quit must not loop. Keep it minimal and test it with an injected fetch/timer (release resolves → quit proceeds; release hangs → quit proceeds after 3000 ms; nothing held → no preventDefault).
If C2 turns out larger than ~40 lines or touches unrelated quit logic, stop after C1 and report C2 as DONE_WITH_CONCERNS with what you found.

### D. Lab: qwen-warm.cjs sends the options (not committed)
`natively-lab\sp\overnight-1111\qwen-shadow\qwen-warm.cjs`: the load POST adds `options: { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, num_ctx: 16384, num_batch: 2048, num_predict: 1024 }` (a copy of qwenShadow.ts OPTIONS; add a comment naming the source and saying to keep them equal). Verify with `node --check`.

### E. Lab: flight-mode calibration rows (not committed)
`natively-lab\sp\fix-1125\smoke\guard-qf-cal.mjs` calibrates the QF guard rows in `guard-qf-rows.mjs` (functions `qfEnvProblem`, `qfBuiltProblem`). Flight mode is `NATIVELY_B1_QF==='2'`: fallback must be "1"; BREAKER_MIN, MODEL, STALL, BREAKER_N, SHADOW_MODEL and DRILL unset; shadow empty; startup line must equal `QF_FLIGHT_STARTUP_LINE`. Add known-answer rows for flight mode: one clean env passes; each forbidden variable set (one row each) fails naming it; fallback "0"/unset fails; shadow set fails; built startup line = smoke line in flight mode fails; = flight line passes. Run the cal; every row must give its expected answer, and show one row failing when you deliberately break the rule (then restore).

## Gates before reporting
- `npx vitest run` for the touched test files, then the FULL suite (report counts; known flaky tests: name them).
- `npx tsc --noEmit` (root: 0 errors) and `npx tsc --noEmit -p electron/tsconfig.json` (6 pre-existing errors, no new ones).

## Report
Write the full report to `natively-lab\sp\fix-1126\followups-report.md` (per item: files, tests, red run, green run, commits). Return only: status (DONE / DONE_WITH_CONCERNS / BLOCKED), commit hashes, a one-line test summary, concerns.
