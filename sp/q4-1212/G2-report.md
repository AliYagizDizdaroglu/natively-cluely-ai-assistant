# G2 report (2026-12-13): flight launcher for WT-G (feat/router-length-guard)

Status: DONE, nothing registered, nothing started. `node arm.cjs` -> `ARMING: all OK`.
L = `...\natively-lab\sp\q4-1210\launch\`. WT-G = `...\whole-turn\.claude\wt-guard`, HEAD d3b9e500c788a9b57f95f211ad21abc126ff1dd9, tree clean before and after.

## Files changed (all backed up first in `L\backups\2026-12-13-pre-G2\`: gen-launchers.mjs, arm.cjs, register-task.ps1, copy-assets.mjs, and the three launchers)
| File | Change |
|---|---|
| `L\launch-flight-guard.cmd` | NEW. 276 lines, 15,001 bytes, ASCII + CRLF |
| `L\gen-launchers.mjs` | new option `--target guard`: writes ONLY launch-flight-guard.cmd (wt-guard, run label f2-guard, own logs `flight-guard.launcher.log`, own error log `natively-q4-flight-guard-launcher-error.log`). Default run unchanged |
| `L\arm.cjs` | `kinds` gets `flight-guard` (full per-launcher rituals) + new block 3e; wait-copy log regex accepts `-` |
| `L\register-task.ps1` | new `-Kind flight-guard` (launcher, WT wt-guard, task `Natively-q4-flight-guard`, 5 h run). Other kinds unchanged |
| `L\copy-assets.mjs` | optional argument (worktree name, default wt-llama) |
| WT-G `dist-electron` | built (gitignored; tree stays clean) |
| WT-G `electron\test\golden` | 99 audio/cue files copied by `copy-assets.mjs wt-guard` (gitignored) |

Not touched: launch-flight.cmd, launch-smoke.cmd, launch-step1-app.cmd. SHA-256 before = after (E0E7A856BCBF..., BE1E9EB9093B..., 04A86A1778B9...). Regenerating with `--commit 9c0c6da0...` into a temp dir reproduces all three byte for byte, so the generator change did not alter them.

## Build evidence
- How: `node scripts/build-electron.js --force`, cwd = wt-guard (RUNBOOK/ARMING name no other build step; the script uses absWorkingDir). Output: `[build-electron] Done in 2414ms` (esbuild warnings about import.meta only).
- `long-question` in non-test dist: wt-guard `dist-electron\electron\services\routerArbiter.js` YES. wt-llama: NO. Caveat: it does appear in both WTs' `test\golden\roster.test.js`, and in wt-guard's routerArbiter.test.js, so a bare grep of the whole dist matches WT-A too; the discriminating file is routerArbiter.js (arm.cjs checks exactly that).
- Launcher dist markers (guard 11): `local llama: on`, `stale killed pid`, `answer guard: on (default)` present in both WTs (2 files each).

## launch-flight-guard.cmd vs launch-flight.cmd
After mapping back `d3b9e500...`->`9c0c6da0...`, `flight-guard`->`flight`, `wt-guard`->`wt-llama`, `f2-guard`->`q4-1210`, the two files differ only at line 2 (the description rem). So guards 5-18, the idle wait, machine gate, wav:check, env block (Qwen4 GSQ Q2_K_XL shards, llama b13016, `NATIVELY_LOCAL_LLAMA=1`, arms high,low,captured-high, REVIVE, ROUTER, 35 min probe) are identical. Logs: `out\flight-guard.launcher.log`.

## Arm counts
| | OK | BAD | Final line |
|---|---|---|---|
| before (baseline run, same session) | 101 | 0 | ARMING: all OK |
| after | 124 | 0 | ARMING: all OK |

+23 = launch-flight-guard.cmd: ASCII/CRLF, run marker, no-paren echo, guards-only copy GUARDS_ALL_PASSED, 35/35 mangled-guard copies (codes 9,7,8,6,5,11,12,13,16,17,18), 8 wait-section checks (incl. real exit 14 and 28), plus 9 new block-3e checks: baked commit = HEAD of wt-guard, launch-flight.cmd still = HEAD of wt-llama, the commits differ, names/labels/logs of both, equivalence to launch-flight.cmd (differing lines [2] of 276), dist marker/long-question check, both WTs' markers, copied assets in wt-guard.

## register-task.ps1 plan-only (no -Register), `-Kind flight-guard -T 2026-12-16 22:00 -Deadline 2026-12-17 06:00`
```
PLAN task=Natively-q4-flight-guard at=2026-12-16 22:00 deadline=2026-12-17 06:00 arguments=//B //nologo ".../run-hidden.vbs" ".../launch-flight-guard.cmd" "2026-12-17 06:00" "-" launcher=.../launch-flight-guard.cmd workingDirectory=...\whole-turn\.claude\wt-guard limitHours=13 (run 5 + wait 8) interactive=yes hidden=yes (wscript.exe + run-hidden.vbs) startWhenAvailable=yes
PLAN ONLY: nothing registered (add -Register)
```
Regression: `-Kind flight` plan still points at launch-flight.cmd + wt-llama (same limits). Without `-Deadline`: REFUSED as before. Scheduled tasks afterwards: only the pre-existing Natively-q4-smoke and Natively-q4-step1.
(First attempt failed on a PowerShell concatenation bug in my edit, fixed; plan output above is from the fixed file.)

## Not covered
- Nothing run live: the launcher itself, the app, llama, Broadcast, the task scheduler, the hidden wrapper for this launcher.
- Registering both flight tasks: they differ in name (Natively-q4-flight vs -flight-guard), but both would need the PC idle and use port 8091/VRAM, so they must not overlap; no mutual-exclusion check exists. Schedule them apart (each limit 13 h as planned above).
- Commit pin: guard 12 fails (exit 12) if either WT HEAD moves; if wt-guard changes, regenerate with `node gen-launchers.mjs --target guard --commit <40 hex>`, then `node arm.cjs`.
- The existing flight.mjs run folders for label f2-guard are new; the pass-record/judge steps were not dry-run for that label (label is free text in flight.mjs; `q4-arm --dry-run` in arm.cjs still runs from wt-llama only).
- arm.cjs wrapper dry calls (wav:check, app:stop, flight --dry-run) still run only against wt-llama; wt-guard's live40.wav was checked by file existence only (not byte-compared to MAIN, copy-assets copies never overwrite).
- WT-G's guard code itself (router length guard) was not tested here; only that it is in the build.
- RUNBOOK.md/ARMING.md were not updated.
