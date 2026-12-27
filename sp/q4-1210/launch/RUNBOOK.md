# q4-1210 night RUNBOOK (launch tooling)

Build: WT = `...\natively-cluely-ai-assistant\.claude\worktrees\whole-turn\.claude\wt-llama`, branch `feat/local-llama-answer-guard`, HEAD `f949112195dc66f4845c9935a25df71862dcd335`, dist built.
Tools: `...\natively-lab\sp\q4-1210\launch\` (this folder, `L` below). Night harness: `...\q4-1210\night\` (`N`). Nothing here is registered; nothing has been run live.

If HEAD moves: `node L\gen-launchers.mjs --commit <40 hex>`, then `node L\arm.cjs` must print `ARMING: all OK`.
Order (PLAN, PREREG rev2): 0 pre-flight, 1 step 1, 2 Task 10 flip + rebuild (then regenerate launchers with the new HEAD), 3 smoke, 4 step 3 (`N\run.mjs`), 5 grading, 6 flight, 7 report.

## Pre-checks, before EVERY step (read only; each is also what machine-gate.mjs does)
| Check | How | Rule |
|---|---|---|
| WoW absent | `node L\machine-gate.mjs` (code 20) | `/^wow.*\.exe$/i`; never closed by us. WoW present: smoke = not run, step 3 = INCONCLUSIVE units (PREREG) |
| Quiet audio | `powershell -File L\audio-peak.ps1 -Seconds 5` (code 25, gate `--peak 0.01`) | the app answers whatever the machine plays |
| Broadcast + eye contact | gate 22 = process `NVIDIA Broadcast.exe`; eye contact itself is read by `N\eye.mjs` (step 1/3 harness), not by the gate | eye contact ON |
| VRAM free | smoke: `--vram 1950` (code 23; 15,360 - 13,410, DESIGN); step 1/3: the night harness owns its memory rules | |
| No llama / Ollama model | gate 24 (process, `~\.natively\llama-server.pid`, ports 8091/8092), gate 26 (`/api/ps` empty) | the lab owns 8091 |
| Usage below 85% | `get_usage` (5-hour window) before launching ANY agent; above 85% launch nothing new | CLAUDE.md |
| No other agent in the window | `ListAgents` empty; no build, tsc, vitest, esbuild, node from the WT while a step 1 unit or a step 3 run is in its window (the harness voids the unit) | PLAN night order |
| Machine | `node L\machine-gate.mjs --vram 1950` prints `GATE_ALL_PASSED` or `GATE_FAILED codes=...` | exit = lowest failing code |

## 0b. Idle wait (A2, 2026-12-13): smoke and flight start when the PC is idle, not at a clock time
`wait-idle.mjs` runs in `launch-smoke.cmd` and `launch-flight.cmd` right after the WT `cd` and BEFORE the dist-marker, HEAD and tree guards (11, 12, 13) and the machine gate, so those guards check the tree that actually runs after the wait (the commit log line comes after it): `node L\wait-idle.mjs --start-broadcast --deadline "%WAIT_DEADLINE%"`. Step 1 does not wait.
- Every 60 s it needs, in the same check: user idle >= 10 min (`idle-ms.ps1`, GetLastInputInfo), no `/^wow.*\.exe$/i` process, audio peak <= 0.01 (`audio-peak.ps1`), on AC (Win32_Battery BatteryStatus 2, 3, 6, 7, 8, 9 or 11; no battery = AC). One log line per check (`WAIT time idle wow peak ac verdict`) in `<kind>.launcher.log`.
- `--start-broadcast`: once those hold, if `NVIDIA Broadcast.exe` is absent it starts it, waits 20 s, confirms it runs. Broadcast is started before any model load; it is never stopped.
- Exit codes: 28 deadline reached first (the log names the last blocker), 29 Broadcast did not come up, 14 `WAIT_DEADLINE` not set (launcher guard), 2 bad arguments. Any non-zero exit ends the launcher with that code.
- Read-only check by hand: `node L\wait-idle.mjs --deadline "yyyy-MM-dd HH:mm"` (no `--start-broadcast`; reads only). With the user at the PC it exits 28 citing idle.
- Registration needs the deadline: `register-task.ps1 -Kind smoke|flight -T "yyyy-MM-dd HH:mm" -Deadline "yyyy-MM-dd HH:mm" [-Register]`. T = earliest start, Deadline (after T) = give up. StartWhenAvailable is now ON (a T missed by a reboot starts at the next chance, then waits for idle). Task limit = run hours (smoke 2, flight 5) + ceil(Deadline - T) hours.
- A deadline already passed when the task starts (PC off over the whole window, StartWhenAvailable fires it the next day) exits 28 at once: no check, no Broadcast start.
- The task is hidden: `wscript.exe //B //nologo run-hidden.vbs "<launcher>" "<Deadline or ->" "<keep or ->"` (no console window while it waits; the launcher's exit code is the task's Last Run Result; proven with a stub launcher exiting 28). Watch `out\<kind>.launcher.log`; stop it by ending the task in Task Scheduler.
- StartWhenAvailable after a restart needs a signed-in user session (Interactive logon); the passed-deadline exit keeps a late start safe.
- Old tasks `Natively-q4-smoke` and `Natively-q4-step1` still exist (old arguments, StartWhenAvailable OFF) and make `-Register` refuse "already exists": the user removes them deliberately first (`Unregister-ScheduledTask -TaskName Natively-q4-smoke -Confirm:$false`).
- Tests: `node L\arm.cjs` runs 29 fixture cases for wait-idle (ready, each blocker, deadline 28, Broadcast start path with a stub starter, 29) and a mutant with the idle check removed.

## 1. Step 1 (PREREG 1): the idle app, then `N\run.mjs --step 1`
1. Register (user picks T): `powershell -NoProfile -ExecutionPolicy Bypass -File L\register-task.ps1 -Kind step1 -Keep -T "yyyy-MM-dd HH:mm" -Register` (no `-Register` = plan only).
   The task runs `launch-step1-app.cmd keep`: guards -> gate (electron not running, no llama) -> idle app (`NATIVELY_QWEN_FALLBACK=0`, no `NATIVELY_AUTOSTART_MEETING`) -> checks (guard line, `qwen fallback: off`, no meeting, no llama, no qwen warm) -> stays alive holding the app.
   Without `-Keep`: 45 s hold, then stop (the plain "starts idle and stops" proof).
2. Camera stand-in page and heartbeat (PREREG 1.1) are set up by the controller, then: `node N\run.mjs --step 1` (it reads the app as already running).
3. End the idle app after step 1: create `L\out\step1-app.stop` (the task then stops the app itself), or `node WT\electron\test\golden\interview60.run.mjs app:stop`.
4. Read `L\out\step1.launcher.log` (lines `STEP1 ... PASS|FAIL`; final `STEP1 APP IDLE PASS`).

## 2. Task 10 (only on step 1 PASS)
Flip `LLAMA_LOAD_MODE_NONE`, test first, rebuild, both tsc, commit. Then `node L\gen-launchers.mjs --commit <new HEAD>` and `node L\arm.cjs`. Never during a unit.

## 3. Smoke (DESIGN, 8 observations)
Deadline per DESIGN: must START by 12:00 UTC 2026-12-10; later or WoW present = "smoke not run: <cause>", INCONCLUSIVE, with the gate numbers recorded.
1. `node L\machine-gate.mjs --vram 1950` must say `GATE_ALL_PASSED`.
2. `powershell ... L\register-task.ps1 -Kind smoke -T "yyyy-MM-dd HH:mm" -Deadline "yyyy-MM-dd HH:mm" -Register` (task limit 2 h + the wait window; audible: it plays a 63 s wav six times over four app launches).
3. Result: `L\out\smoke-<stamp>\` holds `facts.json`, `runA/B/C/D.debug.log`; `node L\check-smoke.mjs --latest L\out` prints PASS/FAIL per observation and `SMOKE PASS (8/8)`. The task runs it as its last step (`CHECK EXIT n` in `smoke.launcher.log`).
Runs: A llama ON + drills `both@2`, `meta@3` (obs 1-5, then a graceful close for 6); B llama OFF + `NATIVELY_ANSWER_GUARD=0` (obs 1 control, 7); C `taskkill /F` on the electron main, no /T (obs 8); D next start (stale line or none).

## 4. Step 3 runs
`node N\run.mjs --step 3 --calls-used <N> --guard-sha <SHA> [--only id,id]` (everything is checked before the first request). Same pre-checks. No agent, build or test in the window.

## 5. Grading
`node N\run.mjs --grade` (blind export, graders one at a time), then `node N\run.mjs --tally` (never partial). Graders: Opus, memory absent, `claude -p` with `--setting-sources` per tooling_grader_claude_mem; one at a time (tooling_grader_oauth_logout).

## 6. Flight (WT build, llama ON, guard ON) - NOT registered
1. Pre-checks above (no VRAM limit). `copy-assets.mjs` has already copied `live40.wav`, `probe-continuous.wav`, `live40-tts-local\`, `interview60.cues\` into the WT (gitignored there).
2. User picks T: `powershell ... L\register-task.ps1 -Kind flight -T "yyyy-MM-dd HH:mm" -Deadline "yyyy-MM-dd HH:mm" -Register` (limit 5 h + the wait window).
3. The task: guards -> gate -> `wav:check` -> stand-in `WT\.env` (no key; removed afterwards only if the launcher made it) -> `interview60.flight.mjs q4-1210` through the key wrapper -> `app:stop`. Arms: high, low, captured-high; focused arms off.
4. Grade in-app + bare 3.5-lite HIGH + bare 3.1-lite LOW side by side (feedback_grade_bare_arms); the pass record is `passes/<run>.md` + `passes/INDEX.md`, committed with the change it measures (feedback_pass_records). The flight itself exports but does not grade.

## 7. Report
Morning report: first item the M8 line; the smoke result (8/8, or "not run: cause" with the gate numbers), step 1 and step 3 verdicts, what stayed unproven (ARMING.md "Not proven").
