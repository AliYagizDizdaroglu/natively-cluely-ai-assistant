# A2 report: smoke and flight wait for an idle PC (2026-12-13)

Status: DONE_WITH_CONCERNS. Folder: `natively-lab\sp\q4-1210\launch` (L). Backups: `L\backups\2026-12-13-pre-A2\` (gen-launchers.mjs, arm.cjs, register-task.ps1, RUNBOOK.md, ARMING.md, the three launchers, arm.out.txt).

## What changed
- NEW `wait-idle.mjs` (async child processes only). Every 60 s needs all of: idle >= `--idle-min` (10) min, no `/^wow.*\.exe$/i`, audio peak <= `--peak` (0.01) via `audio-peak.ps1 -Seconds 3`, AC (BatteryStatus 2 on any battery; no battery = AC). `--deadline "yyyy-MM-dd HH:mm"` -> exit 28 with the last blocking reasons. `--start-broadcast`: after the other conditions hold, starts `NVIDIA Broadcast.exe` if absent, waits 20 s, exit 29 if not running; never stops it. One log line per check. `--fixture <json>` (object, or array = one entry per check) replaces all readings; in fixture mode the Broadcast starter is a stub. Unreadable reading = blocked (named), never ready.
- NEW `idle-ms.ps1` (GetLastInputInfo, ASCII, no non-ASCII path, so no BOM needed).
- `gen-launchers.mjs`: smoke and flight run (after the run marker, BEFORE the machine gate) guard 14 (`WAIT_DEADLINE` not set) then `wait-idle.mjs --start-broadcast --deadline "%WAIT_DEADLINE%"`, `set WAITIDLE=%errorlevel%`, a guard exiting with that code. Rem exit-code line lists 14, 28, 29, 2. Guard 17 also checks wait-idle.mjs and idle-ms.ps1. Step 1 unchanged. Regenerated with `--commit 9c0c6da073e1290530ac7e61f04dd6a4c36f4566` (equals the WT HEAD read just before).
- `register-task.ps1`: `-Deadline` required for smoke and flight (format, must be after -T), refused for step1; passed as `WAIT_DEADLINE` via the task command line `/c "set "WAIT_DEADLINE=..." && "launcher""`; StartWhenAvailable ON; ExecutionTimeLimit = run hours + ceil(Deadline - T) hours. Plan-only default and old refusals kept; header comment updated. No variable shares a name with a parameter in another case.
- `arm.cjs`: launcher content checks, 16 wait-idle fixture cases, a mutation case. RUNBOOK.md (new section 0b, register commands) and ARMING.md (A2 update) updated.

## Before / after
| | Before (12-12) | After |
|---|---|---|
| Trigger T missed (Windows Update restart 09:59, T 10:01) | StartWhenAvailable OFF: the task never ran | StartWhenAvailable ON: starts at the next chance, then waits for idle until Deadline |
| User at the PC | gate ran at T regardless of the user (only the audio peak and WoW gate codes 25/20 could stop it) | waits; exit 28 at the deadline naming idle, WoW, audio; the app is not started |
| Broadcast absent | gate code 22 failed the run | started first (20 s), then the gate |
Proven for the argument line: a stub launcher run with the exact `/c ...` string saw `WAIT_DEADLINE=2026-12-14 14:30` and its exit 28 came back as the cmd exit code. Plan output: smoke T 10:01 Deadline 14:30 -> limit 7 h (2 + 5); flight T 10:01 Deadline 12:00 -> 7 h (5 + 2); missing deadline, deadline before T, step1 with -Deadline all refused (exit 2).

## Tests (`node arm.cjs` -> `ARMING: all OK`, 77 OK, 0 BAD)
- wait-idle fixtures: ready 0; idle short 28; WoW present 28; loud 28; on battery 28; no battery = AC 0; idle exactly 10 min 0; `--idle-min 1` with 90 s 0; blocked twice then ready (waits, 0); deadline while blocked 28; bad deadline 2; Broadcast absent without the flag (no start) 0; absent + flag (starter called, then up) 0; never comes up 29; already running (starter not called); not started while another blocker holds.
- Mutation: with the idle check removed (`else if (false)`), the idle-short case exits 0 instead of 28, so its test fails against the mutant (arm.cjs does this automatically).
- Launcher mangled-guard copies: smoke 28/28, flight 35/35, step1 19/19.

## Live run (read-only, no --start-broadcast, user at the PC)
```
WAIT 2026-12-13 01:02:16 idle=0s wow=Wow.exe,WowVoiceProxy.exe peak=0.4916 ac=1 verdict=BLOCKED:idle 0s < 600s (the user is at the PC); WoW running: Wow.exe, WowVoiceProxy.exe; audio not quiet: peak 0.4916 > 0.01
WAIT 2026-12-13 01:03:20 idle=0s wow=Wow.exe,WowVoiceProxy.exe peak=0.0282 ac=1 verdict=BLOCKED:idle 0s < 600s (...); WoW running ...; audio not quiet: peak 0.0282 > 0.01
WAIT 2026-12-13 01:04:24 idle=1s wow=Wow.exe,WowVoiceProxy.exe peak=0.0323 ac=1 verdict=BLOCKED:idle 1s < 600s (...); ...
DEADLINE_REACHED 2026-12-13 01:04:24 (2026-12-13 01:04) not ready; last block: idle 1s < 600s (the user is at the PC); WoW running: Wow.exe, WowVoiceProxy.exe; audio not quiet: peak 0.0323 > 0.01
exit 28
```

## Concerns
1. Existing scheduled tasks `Natively-q4-smoke` and `Natively-q4-step1` (Ready) were found; not made by this work and not touched. They carry the old arguments (no WAIT_DEADLINE) and StartWhenAvailable OFF; if the smoke one fires, the new launcher exits 14 immediately. They must be re-registered deliberately with -Deadline.
2. Not exercised: a real Broadcast start (stub only), a real task-scheduler run, `idle-ms.ps1` under the task's Interactive logon (it reads the same session; proven only from this session), the battery branch on a real battery (fixture only; BatteryStatus 2 only counts as AC, so a charging status 6-9 would wait; conservative by the brief).
3. Peak meter (0.0282, 0.0323 with only background audio) already exceeds 0.01 with the user present; the 0.01 gate stays a placeholder (ARMING "not calibrated"), so at night it may block on ambient system sound.
4. Wait duration at T counts against the task limit by design; a Deadline far past T raises the limit accordingly.

## Fix round 1 (coordinator)
- Bug (concern 2): wait-idle counted only BatteryStatus 2 as AC. Now AC = {2, 3, 6, 7, 8, 9, 11} (the supervisor's set); 1, 4, 5, 10 = on battery; no battery = AC.
- Test first: arm.cjs gained 11 status cases; before the fix 6 BAD (3, 6, 7, 8, 9, 11 exit 28, wanted 0); after: `ARMING: all OK`, 88 OK, 0 BAD.
- 0.01 audio threshold unchanged, per the coordinator.


## Fix round 2
- I1: the idle wait moved to right after the WT cd, before guards 11/12/13 (WAIT-SECTION markers in gen-launchers.mjs); launchers regenerated for 9c0c6da073e1290530ac7e61f04dd6a4c36f4566; arm.cjs checks wait before dist/HEAD/diff guards and the log line after; the real wait section runs as a copy (no WAIT_DEADLINE -> 14, passed deadline -> 28).
- I2: a passed deadline exits 28 before any check or Broadcast start. Fixture clock (now, +60 s per check) added so blocker tests still reach a deadline after a check. Calibration: with the early exit disabled the ready+passed-deadline case exits 0 instead of 28.
- I3: the task now runs wscript.exe //B run-hidden.vbs (new file, supervisor run.vbs pattern); register-task.ps1 plan-only default kept. Proof (nothing registered): stub-exit28.cmd through wscript //B gave exit 28, WAIT_DEADLINE and the extra argument passed; cscript errorlevel 28.
- Minor: M1 wording (AC set, case count), M3 and M4 lines in RUNBOOK. Skipped: M2, M5, M6.
- Result: arm.cjs ARMING: all OK, 101 OK, 0 BAD (29 wait-idle fixture cases). Not proven: a real Task Scheduler run of the hidden task.

