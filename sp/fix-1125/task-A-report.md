# Task A report: interview60 gate requires 3.5-lite, 3.1-lite only warns

Worktree: MAIN\.claude\worktrees\harness-gate-35, branch fix/harness-gate-35 (from f5179279).

## Changes
- New electron/test/golden/interview60.gate.mjs: pure `probeModels({alive,sleep,log,gapMs})` (5x 3.5-lite 200, 15 s apart; 429 -> "gemini-3.5-flash-lite quota (429)", other -> "gemini-3.5-flash-lite HTTP <s>"; then one 3.1-lite call, non-200 logs `WARN  gemini-3.1-flash-lite HTTP <s> (not required)`, never fails) and `modelRows(s31,s35)` -> {required, warn}.
- interview60.run.mjs: imports the gate; probe() calls probeModels; preflight() has required row 'gemini-3.5-flash-lite answering' and prints a WARN line for 3.1 (never pushed to fail[]). Doc comment gained the 2026-11-24 provenance. run.mjs is not imported by any test and runs main() at top level, hence the sibling module.
- New electron/test/golden/interview60.gate.test.ts (9 tests).

## Verification
- Test-first: gate.mjs first held the OLD logic (3.1 required); 8 of 9 tests failed. After the change 9/9 pass.
- Mutants (both reverted, git status clean after): (1) 3.1 non-200 returns not-ready -> 3 tests failed; (2) required row also needs 3.1 200 -> 1 test failed.
- node --check interview60.run.mjs: exit 0. Root `npx tsc --noEmit`: 0 errors (new files are .mjs plus one test .ts with ts-ignore import).
- Not exercised: run.mjs itself (never run; wiring checked only by node --check and diff review); the real network path of modelAlive; the preflight console output in a real run.

## Uncertain
- 3.1 warn call is made once after the five 3.5 calls succeed (not before), so a failing 3.5 attempt makes no 3.1 call.
- Worktree resolved node_modules without a junction (vitest ran fine).
## Fix round 1 (Opus review findings 1, 2, 3, 4, 7; 5, 6, 8 left as is)
- 1: README.md gate paragraph now names 3.5-lite as required, the PROBE line for 3.5, and the 3.1 WARN line.
- 2: test records sleep args under the default gapMs: [15000 x4]. Mutants (delete the sleep; default 15000 -> 1000) each failed it.
- 3: tests for 3.1 429 in probeModels and modelRows (WARN, ready, required row passes). Mutant (3.1 429 -> stop) failed it.
- 4: third-call test now asserts reason `gemini-3.5-flash-lite HTTP 500` and that 3.1 is never called (assertions added; not separately mutated).
- 7: trailing newlines added to gate.mjs and gate.test.ts.
- Result: 12/12 tests pass; mutants reverted; tsc --noEmit 0 errors.
