# F3 report: flight-drill launcher (lab tooling, no app code)

Status: DONE. Final line: `ARMING: all OK` (arm.cjs run 3 of the 4 allowed; run 1 died at once on the missing file, run 2 is the failing run below).

## Files changed (folder q4-1210\launch)
- gen-launchers.mjs: `--target drill` (VARIANTS.drill = wt-llama, run f3-drill, launch-flight-drill.cmd; tag flight-drill; the drill value is the constant DRILL_GEMINI_FAIL, the 22-token spec from the brief verbatim; one `set` line after `set NATIVELY_FLIGHT_FOCUSED=off`, i.e. after the clear block; own description rem, launcher log flight-drill.launcher.log, error log natively-q4-flight-drill-launcher-error.log). Writes ONLY launch-flight-drill.cmd.
- register-task.ps1: `-Kind flight-drill` (task Natively-q4-flight-drill, launch-flight-drill.cmd via run-hidden.vbs, wt-llama, 5 h run + wait, same StartWhenAvailable).
- arm.cjs: launch-flight-drill.cmd added to the `kinds` loop (bytes, guards-only copy, 35 mangled-guard copies, idle-wait checks), to the wav:check loop; new block 3f (below). Two small hardening edits: a missing launcher is a BAD line, not a crash.
- NEW: launch-flight-drill.cmd (generated, 15441 bytes, 276 lines, ASCII + CRLF), baked HEAD 5dae6cca7dbeaf4a073a9a680a6cf8c96d5780a4 (wt-llama).
- Backups: backups\2026-12-13-pre-F3\ (gen-launchers.mjs, register-task.ps1, arm.cjs, the three launchers).

## Arm output, new checks
BEFORE (run 2, launcher absent): BAD launch-flight-drill.cmd exists; BAD bakes undefined; BAD names/logs; BAD exactly one set line (0); BAD equals launch-flight.cmd mapped back (every line differs); BAD set-after-clear; BAD parse (no drill launcher); then a crash on the missing file in the wav:check loop (now guarded). OK: flight/guard launchers hold no NATIVELY_DRILL_GEMINI_FAIL value.

AFTER (run 3, after `node gen-launchers.mjs --target drill --commit 5dae6cca7dbeaf4a073a9a680a6cf8c96d5780a4`):
```
OK  launch-flight-drill.cmd: ASCII and CRLF on every line
OK  launch-flight-drill.cmd: guards-only copy prints GUARDS_ALL_PASSED (exit 0)
OK  launch-flight-drill.cmd: 35/35 mangled-guard copies exit with their own code (9,7,8,6,5,11,12,13,16,17,18)
OK  launch-flight-drill.cmd exists
OK  launch-flight.cmd and launch-flight-guard.cmd set no NATIVELY_DRILL_GEMINI_FAIL value
OK  launch-flight-drill.cmd bakes 5dae6cca... = HEAD of wt-llama (5dae6cca...)
OK  launch-flight-drill.cmd: wt-llama, run label f3-drill, own logs and error log; no wt-guard, f2-guard, q4-1210, flight.launcher.log
OK  launch-flight-drill.cmd: exactly one "set NATIVELY_DRILL_GEMINI_FAIL=<value>" line (1)
OK  launch-flight-drill.cmd = launch-flight.cmd with the names mapped back, minus the description rem and the one NATIVELY_DRILL_GEMINI_FAIL line (differing lines: [2] of 276)
OK  launch-flight-drill.cmd: the set line (249) comes after the clear line (229)
OK  launch-flight-drill.cmd: NATIVELY_DRILL_GEMINI_FAIL value parses with the real parseGeminiFailDrill (wt-llama dist): {"ok":true,"n":22,"reason":null}
OK  launch-flight-drill.cmd: its wav:check line runs through run-with-main-env.mjs (1 line(s))
ARMING: all OK
```
Parse calibration: a temp copy with `stall@40` changed to `stall@38` (duplicate ordinal), run through the same 3f block, gave exactly one BAD, the parse check: `{"ok":false,"n":null,"reason":"parse"}`; the other six 3f checks stayed OK. The copy and the temp arm script were removed.

## Hashes (SHA256) of the three existing launchers, before = after (also equal to the backups)
- launch-flight.cmd 3EE83C839B22F19564483EE62B989A1A3AB38004A9A64F355681D89BE6E455F1
- launch-flight-guard.cmd A8852595CF978A15A12E0F5B0D79F4A204C8413815F2CF72A2B2DBA85A45E753
- launch-smoke.cmd D56D92D37CAE0771CEA348EDF30199221FED170675F6E43E92F17417CFA01BD7

## register-task.ps1 dry run (-Kind flight-drill, no -Register)
```
PLAN task=Natively-q4-flight-drill at=2026-12-16 22:00 deadline=2026-12-17 06:00 arguments=//B //nologo ".../run-hidden.vbs" ".../launch-flight-drill.cmd" "2026-12-17 06:00" "-" launcher=.../launch-flight-drill.cmd workingDirectory=...\whole-turn\.claude\wt-llama limitHours=13 (run 5 + wait 8) interactive=yes hidden=yes (wscript.exe + run-hidden.vbs) startWhenAvailable=yes
PLAN ONLY: nothing registered (add -Register)
```

## Not shown / residual
- No launcher run, no task registered, no app started, no .env read. Worktrees untouched (only read-only `git rev-parse HEAD`).
- The parse check uses the BUILT dist of wt-llama: if wt-llama is rebuilt from a different faultDrill.ts the check follows the dist, not the .ts. The ordinal semantics (answers counted from meeting start, probe answers included) are taken from the brief, not re-verified in the app.
- The ARMING check on launch-flight.cmd baking HEAD of wt-llama still passes, so the drill launcher and flight launcher share the same baked commit; regenerating one without the other after a new commit would fail arm.
