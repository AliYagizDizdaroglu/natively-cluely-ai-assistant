# F3 brief: a drill launcher target (lab tooling, no app code)

Folder: C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\q4-1210\launch (NOT a git repo; back up every file you change to backups\2026-12-13-pre-F3\ first).

## Goal
A third flight launcher, `launch-flight-drill.cmd`, so flight F3 runs the F1 setup (worktree wt-llama, HEAD baked like launch-flight.cmd) with the Gemini-fail drill armed, so the local Qwen4 server answers about half the questions in-app.

## Exactly what to build
1. gen-launchers.mjs: `--target drill` (next to the existing `--target guard`, line ~17-19, and model it on how `guard` is done). It writes ONLY launch-flight-drill.cmd. Differences from launch-flight.cmd, and nothing else:
   - run label `f3-drill` instead of `q4-1210` (the `interview60.flight.mjs <label>` argument), own launcher log `flight-drill.launcher.log`, own error log name (`natively-q4-flight-drill-launcher-error.log`), own description rem;
   - one extra line in the run section, next to the other `set NATIVELY_*` lines:
     `set NATIVELY_DRILL_GEMINI_FAIL=both@3,stall@4,stall@6,stall@8,stall@10,stall@12,stall@14,stall@16,stall@18,stall@20,both@21,stall@22,stall@24,stall@26,stall@28,stall@30,stall@32,stall@34,stall@36,both@37,stall@38,stall@40`
     (grammar: electron/services/faultDrill.ts parseGeminiFailDrill in wt-llama; each ordinal at most once; both@n = every Gemini leg rejects at once, stall@n = the legs never yield. Ordinals count answers from meeting start, probe answers included.)
   - NATIVELY_DRILL_GEMINI_FAIL is in the CLEAR list (line ~40): it must be cleared BEFORE and set AFTER, so the set must come after the clear block.
   - same worktree (wt-llama), same commit argument as `--target all` (`--commit`).
2. register-task.ps1: `-Kind flight-drill`, modelled exactly on `flight-guard` (task name `Natively-q4-flight-drill`, runs launch-flight-drill.cmd through run-hidden.vbs, same StartWhenAvailable/deadline handling).
3. arm.cjs: checks for the drill launcher, modelled on the guard block (lines ~87-115):
   - launch-flight-drill.cmd exists, ASCII+CRLF, the mangled-guard copies exit with their own codes (reuse the existing loop/helper used for the other launchers), the guards-only copy prints GUARDS_ALL_PASSED;
   - it bakes HEAD of wt-llama;
   - mapped back (f3-drill -> q4-1210, flight-drill -> flight, minus the description rem and the one NATIVELY_DRILL_GEMINI_FAIL line) it equals launch-flight.cmd line for line;
   - its NATIVELY_DRILL_GEMINI_FAIL value parses: import or re-implement nothing; instead run the real parser from the built dist of wt-llama (`dist-electron/electron/services/faultDrill.js`, `parseGeminiFailDrill(spec, {packaged:false, harness:true, qwenOn:true})`) and require ok:true with 22 tokens;
   - the set line comes after the CLEAR line that clears it;
   - its wav:check line runs through run-with-main-env.mjs (the existing check loops over launch-flight.cmd and launch-flight-guard.cmd; add the drill launcher).
   - Also: launch-flight.cmd and launch-flight-guard.cmd must NOT contain NATIVELY_DRILL_GEMINI_FAIL= with a value.

## Test first
Add the arm.cjs checks FIRST, run `node arm.cjs` and show they fail (the launcher does not exist yet), then build, regenerate with `node gen-launchers.mjs --target drill --commit <HEAD of wt-llama>` and show `ARMING: all OK`. Also calibrate the parse check: a temporary copy with a duplicate ordinal must make that check BAD (then remove the copy).

## Constraints
- Do not run any launcher, do not register any scheduled task (dry-run register-task.ps1 without -Register is fine), do not start the app, never read .env or print keys.
- Do not touch the worktrees (no git commands that write), do not touch launch-flight.cmd / launch-flight-guard.cmd / launch-smoke.cmd except via regeneration that leaves them byte-identical (check with a hash before/after).
- arm.cjs takes ~4-6 min a run; run it at most 4 times.
- Spawn no subagents.

## Report
Write F3-report.md next to this brief: files changed, backups path, arm output lines for the new checks (before and after), hashes of the three existing launchers before/after, the dry-run register-task output. Reply with status + one line.
