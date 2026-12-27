# Brief: Qwen backup starts at 6 s; the breaker's stall mark stays at 10 s (fix-1202)

Read this first: it is your requirements, with the exact values to use verbatim.

## Where this fits
The app (Electron, `electron/`) answers interview questions with Gemini through a hedge (`LLMHelper.streamGeminiWithHedge`, ~line 3600-3850): front leg (3.5-lite) at 0 s, back leg (3.1-lite) at 2.5 s, and a local Qwen leg (Ollama) that today starts at `QWEN_STALL_MS` = 10 s after the round's t0 if no leg has a token yet (`stallFire`, re-checked at fire time). The same 10 s callback ALSO counts a breaker failure ("rule b") for each 3.1-lite leg with no first token (`qwenBreakerFailure('stall')`). 3 counted failures open the breaker (Qwen replaces 3.1-lite as the back leg for 10 min). Code: `electron/llm/qwenFallback.ts`, `electron/LLMHelper.ts` ~3831-3842.

The user ruled 2026-12-02: **start Qwen at 6 s, keep the breaker's stall mark at 10 s.** Evidence (lab `fix-1130/stall-sim.mjs`, `breaker-sim.mjs`, `qwen-wins.mjs` over 1,497 logged answers): starting at 6 s cuts the overload-day p95 first token 14.3 -> 10.6 s; Qwen wins 5 -> 8 of 958 healthy-day answers; but a 6 s breaker mark would open the breaker in 6-11 of 24 healthy meetings (vs 0-1 at 10 s), so the mark must stay at 10 s.

## Repo / branch
- Repo: `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant` (MAIN). Do NOT edit MAIN's working tree; MAIN is on `fix/coding-style-suffix-all-gemini` at `25a455d0`, shared with other sessions.
- You run in your own git worktree. First command: `git switch -c fix/qwen-start-6s 25a455d0` (base must be exactly 25a455d0).
- Commit on `fix/qwen-start-6s` only. Trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never `git add -A`, never `git stash`, never push, never start the Electron app, never use Monitor or `tail -f`, never dispatch subagents.
- If your worktree has no `node_modules`, create a junction to MAIN's: `cmd /c mklink /J node_modules "C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\node_modules"`. NEVER run `git worktree remove` or any recursive delete on a folder containing that junction.

## Required semantics (exact)
1. New constant in `qwenFallback.ts`: `export const QWEN_START_MS = 6_000;` with a provenance comment (the user ruling 2026-12-02 and the simulation numbers above, in one or two lines). Env override `NATIVELY_QWEN_START_MS`, validated exactly like `NATIVELY_QWEN_STALL_MS` (same accepted forms, same throw style naming the variable). Accessor `qwenStartMs(env = process.env)`.
2. Startup validation: an invalid `NATIVELY_QWEN_START_MS` throws when the fallback is on (same place/way `NATIVELY_QWEN_STALL_MS` is validated). Also throw if the effective start > the effective stall mark (the backup must not start after the mark); message names both variables.
3. `QWEN_STALL_MS` (10_000) keeps its value and its env override but now means only **the breaker's stall mark**. Update its doc comment accordingly.
4. Startup line when on: insert ` start=<qwenStartMs>` immediately BEFORE ` stall=`, e.g. `[Main] qwen fallback: on (default) model=qwen3.8-27b:ud-q3_k_xl start=6000 stall=10000 first-token=8333 breaker=3/10min`. Off line unchanged.
5. Hedge (`LLMHelper.ts`): split today's single stall timer into two timers, both armed where today's is armed and with the same `Math.max(0, X - since())` form, both cleared everywhere today's `stallTimer` is cleared:
   - **Start timer** at `qwenStartMs()`: `stallFire(() => no leg has a token, () => startQwen('stall'))` — identical start behaviour to today, just earlier. Does NOT count any breaker failure.
   - **Mark timer** at `qwenStallMs()`: for each 3.1-lite leg (`l.model === GEMINI_FLASH_MODEL && !l.drilled && !l.counted`) that has produced NO first token by now, set `l.counted = true` and call `qwenBreakerFailure('stall')`. "No first token" must include a leg that was aborted because the Qwen leg won before the mark (otherwise a Qwen win between 6 and 10 s would hide a 3.1-lite stall that today is counted). A 3.1-lite leg that DID produce a token, or that ended with an error already counted (overload), is not counted. If you find the leg state cannot express "aborted because Qwen won, no token", add the minimum field needed and say so in the report.
   - The mark timer is armed only when today's would be (qwenOn && !qwenLeg at arm time); the start timer likewise. With the Qwen back already running (breaker OPEN) neither is armed (unchanged).
   - Equivalence: for every answer where today's code counts a stall failure at 10 s, the new code counts the same failure at 10 s. When a Gemini token (either leg) arrives between 6 and 10 s, Qwen started at 6 s and is aborted like any losing leg, and no mark is counted (item 6).
6. Re-read today's callback: today the mark fires only when NO leg has a token (it is inside stallFire's start callback). Keep that gating for the mark: at 10 s, count only if no GEMINI leg has a token (a Qwen token alone does not suppress the mark). State in the report how you implemented it.
7. Everything else (both-failed path, redirect round, drills `NATIVELY_DRILL_GEMINI_FAIL`, breaker states, first-token cap 8333 ms, Qwen total cap) unchanged. grep `electron/` and `electron/test/golden/*.mjs` for every reader of `QWEN_STALL_MS` / `qwenStallMs` / `stall=` and report each and what you did.

## Tests (test first: watch each new one fail before the change; quote the failure)
- Unit: `QWEN_START_MS === 6000`; `qwenStartMs` default/override/invalid (mirror the existing `qwenStallMs` tests); startup throws when start > stall; startup line contains `start=6000 stall=10000` (update the existing startup-line expectations; do not weaken them).
- Hedge (fake timers, like `qwenFallback.hedge.test.ts`): (a) no token by 6 s -> Qwen leg starts at 6 s (not before; check at 5,999 ms) and no breaker failure is counted before 10 s; (b) Gemini 3.1-lite token at 7 s -> Qwen started at 6 s, aborted, 0 failures counted; (c) no Gemini token by 10 s, Qwen token at 9 s (Qwen wins) -> exactly one 3.1-lite stall failure counted at 10 s (or explain precisely why the leg state forbids it and what you did); (d) no token at all until 10 s -> exactly the same failure count as today's code; (e) `NATIVELY_QWEN_START_MS=10000` reproduces today's timing for start (start and mark both at 10 s, one Qwen leg, same counts).
- Existing tests that assume Qwen starts at 10 s must be updated to the new behaviour or pinned with `NATIVELY_QWEN_START_MS=10000` where the test is about something else; never weaken an assertion. Note each one in the report.
- Mutation check: after green, revert ONLY the mark-timer split (count at 6 s inside the start callback) and confirm (a) or (c) fails; restore.

## Gates (run, quote the summary lines in your report)
- From your worktree: `node node_modules/vitest/vitest.mjs run` (full suite). Baseline at 25a455d0 (MAIN): 2651 pass / 5 skipped; a worktree may show fewer because some replay tests need MAIN-only data: run the baseline in your worktree BEFORE changes and compare to that.
- `node node_modules/typescript/bin/tsc --noEmit -p .` (0 errors) and `node node_modules/typescript/bin/tsc --noEmit -p electron/tsconfig.json` (exactly 6 pre-existing errors; add 0).

## Report
Write the full report to `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\fix-1202\report-qwen-start-6s.md`: commits, files, every reader (item 7), how 5/6 were implemented, tests added/changed with their pre-change failure, mutation result, gate outputs, anything not done. Return only: status (DONE / DONE_WITH_CONCERNS / BLOCKED / NEEDS_CONTEXT), commit SHAs, worktree path, one-line test summary, concerns.
