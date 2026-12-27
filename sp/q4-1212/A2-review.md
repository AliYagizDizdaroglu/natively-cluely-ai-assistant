# A2 review: idle-wait launch (2026-12-13)

Reviewer: Opus, read-only. Folder `L` = `natively-lab\sp\q4-1210\launch`. Diffed against `L\backups\2026-12-13-pre-A2\`.

## What I ran
- `node arm.cjs` -> `ARMING: all OK` (every A2 line OK: 5 launcher checks per kind, 27 wait-idle fixture cases, mutation target found, the mutant check passes, `node --check wait-idle.mjs`).
- `register-task.ps1`, plan-only (no -Register):
  - smoke T 2026-12-14 22:00, Deadline 06:00 -> `limitHours=10 (run 2 + wait 8)`, `startWhenAvailable=yes`;
  - flight with a 30 min window -> `6 (5 + 1)`;
  - missing Deadline, Deadline before T, step1 with -Deadline, smoke with -Keep, and a past T -> all `REFUSED`, exit 2;
  - step1 -Keep -> plan OK.
- Read-only machine facts:
  - AC sleep timeout = 0 (never), so the PC cannot sleep before the 10 min idle threshold.
  - `NVIDIA Broadcast.exe` exists at the hard-coded path, and its manifest says `asInvoker`, so a Limited task can start it.
  - VRAM now 3396 MiB, with WoW up and Broadcast down.
  - The old tasks `Natively-q4-smoke` (T 2026-12-12 10:01) and `Natively-q4-step1` (T 2026-12-11) are still registered: StartWhenAvailable False, no WAIT_DEADLINE.

## Answers to the five questions
1. **Does the night start when the user leaves?** Yes, for a registered task with T and Deadline, under these conditions: a user session exists, the PC does not sleep (it never does on AC) and the readings work.
   - The Deadline is parsed as local time in both places: `TryParseExact` with Kind Unspecified, and `new Date(y,m-1,d,h,mi)`.
   - The cmd quoting is right. `/c "set "WAIT_DEADLINE=..." && "launcher""` has more than two quotes, so cmd strips only the outer pair. The report proved this with a stub launcher.
   - The time limit covers the wait plus the run.
   - Each reading has a 30 s timeout. An unreadable reading counts as blocked, and the Deadline is mandatory in the launcher, so no path waits forever.
   - GetLastInputInfo under the Interactive task is not proven, but the risk is low: it runs in the same session.
   - The defects are below: guards that go stale during the wait, a start after the Deadline, and the console window.
2. **VRAM 1950 after Broadcast starts:** PASS. 772 MiB was measured with Broadcast up on 12-12, which leaves about 1180 MiB of margin. The 3396 MiB now is with WoW running; WoW blocks the wait and the gate anyway. Not proven: a transient during Broadcast's first 20 s of effect loading.
3. **Broadcast start:**
   - Correct exe, and `asInvoker`.
   - It starts only when the same check's process list lacks it, so it is never started twice in one run.
   - Nothing stops it.
   - Caveats are in the minor findings below.
4. **register-task.ps1:**
   - The plan-only default is kept.
   - All old refusals are kept (Kind, T format, T in the future, -Keep step1-only, existing name), and new ones were added.
   - The time-limit maths is right: run hours + ceil(Deadline - T).
   - StartWhenAvailable is `$true`.
   - The header is updated.
5. **Would arm.cjs fail if the wait step were removed?** Yes. With the wait line removed, `iWait = -1`, so `iWait > iRun` is false: BAD. The exit-code propagation check (`lines[iWait+1..4]`) and the WAIT_DEADLINE guard check would fail too.

## Findings

### I1 (important): the build and tree guards run hours before the run
- **Where:** `launch-smoke.cmd:62-72` vs `:205`, `launch-flight.cmd:238`, `gen-launchers.mjs:92` vs `:124` and `:155`.
- **Scenario:** The task fires at T (say 18:00, user at the PC). Guards 11 (dist markers), 12 (HEAD = the baked commit) and 13 (no tracked diff) pass at 18:00. Then the wait lasts until the user leaves at 02:00. During those 8 h the user or an agent commits in wt-llama, checks out another branch or rebuilds dist (PLAN step 2 is a rebuild in this same WT). The gate does not re-check any of that, so the night flies a build the launcher never verified. The `commit %HEADSHA%` log line still names the 18:00 commit, so the record is wrong too.
- **Before A2:** guards and run were seconds apart.
- **Fix:** in `gen-launchers.mjs`, move the WAIT_DEADLINE guard and the wait-idle call to just after the WT `cd` (before guard 7), or repeat guards 11/12/13 after the wait. Extend the arm.cjs ordering check to match, for example "wait before the HEAD guard", instead of "after RUN-SECTION-BEGINS". The guards-only copy must then cut before the wait, or skip it.

### I2 (important): a task that starts after the Deadline still runs
- **Where:** `wait-idle.mjs:108-123`. The Deadline is checked only after a BLOCKED check; a READY first check exits 0 at any time.
- **Scenario:** StartWhenAvailable is now ON. The PC is off or logged out through the whole window (T 22:00 to Deadline 06:00) and the task starts at the next logon, say 13:00 the next day. After an automatic sign-in following an update, with no input since boot, idle is soon >= 10 min. The first check is READY, so the smoke or flight runs in the daytime: an audible run, past the window the user chose.
- **Why it matters:** The brief's "if not ready by then, exit 28" is meant to bound when the run may start.
- **Fix:** before the first check, `if (deadline && Date.now() >= deadline) { log DEADLINE_REACHED ...; exit 28 }`. Also add a fixture case: PAST deadline + ready fixture -> 28. Today the battery-AC cases use PAST + ready -> 0, so those cases need a future deadline instead.

### I3 (important): a console window opens at T and stays open for the whole wait, while the user is at the PC
- **Where:** `register-task.ps1:57-59`. The Interactive logon runs `cmd.exe /c ...` with a visible console; the run now waits inside it.
- **Scenario:** Before A2, T was picked for when the user was away. Now T is meant to come while the user may be present. At T a blank cmd window takes focus, which can minimise fullscreen WoW. It then sits on the desktop for up to Deadline - T hours. If the user closes it or presses Ctrl+C, the night dies with no error-log line: the task ends early, and `natively-q4-*-launcher-error.log` gets nothing.
- **Fix, one of:**
  - Say in RUNBOOK section 0b and in the register plan line that the window will appear and must not be closed.
  - Or start the action minimised and hidden. For example, `conhost.exe --headless cmd.exe /c ...`, after checking that the exit code still propagates. Or use a tiny `wscript` hidden wrapper. Prove the exit code again with the stub launcher.

  At minimum, document it.

### M1 (minor): stale AC wording after fix round 1
- **Where:** `wait-idle.mjs:5` and `:71`, `RUNBOOK.md:23`.
- **Problem:** These still say "BatteryStatus 2" only, but the code uses {2,3,6,7,8,9,11}. `RUNBOOK.md:28` says "16 fixture cases"; there are now 27.
- **Fix:** update the text.

### M2 (minor): Broadcast gets only one 20 s look, and runs with the WT as its working directory
- **Where:** `wait-idle.mjs:96` and `:111-113`.
- **Problem:** A cold start just after a reboot, or a start that hands off to another process name, fails the whole night with exit 29, with no retry. `spawn` gives Broadcast the WT as its working directory, which is not how a Start-menu launch runs it.
- **Fix:** poll every 5 s up to 60 s before exit 29, and pass `cwd: path.dirname(BROADCAST_EXE)`.
- **Also unproven:** whether the Task Scheduler kills a detached Broadcast when it stops a task at ExecutionTimeLimit. That would break "never stop it" only on a timeout.

### M3 (minor): the restart scenario depends on a user session
- **Where:** `register-task.ps1:59` (LogonType Interactive).
- **Problem:** After a Windows Update restart, StartWhenAvailable can start the task only once the user is signed in, either by automatic restart sign-on or by a manual logon. The report's "starts at the next chance" is true only with a session.
- **Fix:** add one line to RUNBOOK section 0b. Note that I2's fix is what keeps such a late start safe.

### M4 (minor): stale tasks block re-registration, and the RUNBOOK does not say so
- **Where:** RUNBOOK sections 3 and 6.
- **Problem:** The old `Natively-q4-smoke` task exists, so `-Register` refuses with "already exists". Only ARMING.md:9 mentions this.
- **Fix:** add the deliberate `Unregister-ScheduledTask -TaskName Natively-q4-smoke` step, done by the user, to RUNBOOK section 3.

### M5 (minor): ambiguous exit codes
- **Where:** `gen-launchers.mjs:126` and `:157`.
- **Problem:** wait-idle's exit 2 (bad arguments), or 1 (a node crash), comes out as the launcher's exit code. That overlaps with "the run own exit code". The error-log line tells them apart, but the task's Last Run Result does not.
- **Fix (optional):** map a non-0/28/29 wait-idle exit to a dedicated code, for example 15.

### M6 (minor): the gate does not re-check idle
- **Where:** `launch-smoke.cmd:207-212`.
- **Problem:** Between READY and the gate there are about 20-30 s (the Broadcast wait plus the gate's 5 s peak read), and the gate does not re-check idle. A user returning in that window is not caught; WoW and audio are re-checked.
- **Fix:** accept, or re-read idle after BROADCAST_UP.

## Not shown
- No real task-scheduler run.
- No real Broadcast start, so the VRAM transient after a fresh start is unknown.
- GetLastInputInfo in a locked session under the Interactive task is untested.
- No battery hardware.
- The cmd window and focus behaviour (I3) is inferred from the Interactive logon type, not observed.

Spec: PASS
Quality: CHANGES

## Re-review 1 (fix round 2)

### What I ran
- `node arm.cjs` -> `ARMING: all OK`, 101 OK, 0 BAD. That includes:
  - the guards-only copies for all three launchers;
  - the new ordering checks;
  - the real wait-section copies: 14 without WAIT_DEADLINE, 28 with a passed deadline;
  - the wrapper checks;
  - the plan check;
  - the passed-deadline fixtures;
  - the idle-check mutant.
- My own wrapper probe. The stub is `scratchpad\w ü dir\stub launch.cmd`: a space and non-ASCII in the path, writing to `%~dp0out`, exiting with `%STUBCODE%`. I ran it through `wscript //B //nologo run-hidden.vbs ... "2026-12-14 06:00" "-"` with the working directory set to `C:\Windows`:
  - stub exit 0 -> wscript exit 0;
  - stub exit 7 -> wscript exit 7;
  - stub exit 28 -> wscript exit 28;
  - the log landed in `<stub dir>\out\t.launcher.log` with `dl=2026-12-14 06:00 a1=` (an empty extra argument).
- Nothing was registered, started or deleted.

### I1: CLOSED
- In `launch-smoke.cmd` and `launch-flight.cmd`, the wait section (lines 20-41) now sits right after the WT `cd` and the line-16 check.
- The live40 and clips checks, guard 6, guards 5, 11, 12 and 13, the harness and tool guards, the machine gate and the `echo === LAUNCHER ... commit %HEADSHA%` line all run after the wait. So they check the tree that runs.
- arm.cjs:66-67 asserts that order. The guards-only copies cut the wait section out (arm.cjs:27-28), so arming still never waits.
- Removing the wait still fails arming: `iWait > 0` is false (arm.cjs:65).

### I2: CLOSED
- `wait-idle.mjs:106-107`: a deadline already passed exits 28 before any check or Broadcast start.
- The fixture "passed deadline + ready -> 28" is in place. The report says that disabling the early exit makes it exit 0.
- The in-loop deadline check (`:128`) is unchanged.

### I3: CLOSED
- The task now runs `wscript.exe //B //nologo run-hidden.vbs "<launcher>" "<deadline|->" "<keep|->"` (register-task.ps1:53, 59).
- The VBS uses `sh.Run(cmd, 0, True)` and passes its result to `WScript.Quit`, so the launcher's exit code becomes the task's result: 0, 7 and 28 were all proven above.
- WAIT_DEADLINE goes in through the process environment, and `keep` is passed through for step1.
- Launcher logs still land in `launch\out`. `OUTD=%~dp0out` is now set inside the wait section (line 21), and `%~dp0` is the launcher's own folder whatever the working directory is (proven with a path holding a space and non-ASCII).
- Plan-only default, old refusals, StartWhenAvailable and the limit maths are unchanged (plan check `limitHours=10 (run 2 + wait 8)`). There is a new refusal for a missing wrapper.

### No regression found. New minor notes (non-blocking)
- **N1:** static guard failures (dist, HEAD, tree, models) now surface only after the wait, and after Broadcast may have started. This is acceptable because arming runs the guards-only copy first. Re-arm after any WT change.
- **N2:** at ExecutionTimeLimit, the Task Scheduler stops the task process, which is now `wscript.exe`, not `cmd.exe`. Whether cmd, node and the app are killed with it is unproven, as it was before.
- **N3:** the launcher's unredirected echoes are now invisible. Nothing relied on them: guard messages go to the %TEMP% error log, and the run output goes to `out\*.launcher.log`.
- **Still open from round 1:** M2, M5 and M6 (skipped by the coordinator). M1, M3 and M4 were addressed.

### Not shown
- A real Task Scheduler run of the hidden task: its Last Run Result, and the Interactive session idle read.
- Whether the Electron app's window and Broadcast's UI appear normally under a hidden parent console. Node's spawn defaults to a normal window, so the risk is low but unproven.

Re-review 1 verdict: Spec: PASS. Quality: APPROVED.
