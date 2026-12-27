# A2: start the smoke and the flights when the PC is idle, not at a clock time

Folder: `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\q4-1210\launch` (lab tooling, not a git repo; back up every file you change to `backups\2026-12-13-pre-A2\` first).

## Why
On 2026-12-12 the smoke was registered for 10:01 with StartWhenAvailable OFF. Windows Update restarted the PC at 09:59, so the trigger was missed and the task never ran. A clock time also cannot know whether the user is at the PC (the app answers any audio on the machine).

## Requirements
1. **New `wait-idle.mjs`** (node, async child processes only, no sync spawns):
   - Every 60 s it checks, and exits 0 only when ALL hold in the same check:
     - user idle >= `--idle-min` (default 10) minutes, read with GetLastInputInfo through a short PowerShell call;
     - no process matching `/^wow.*\.exe$/i` (the same rule as machine-gate code 20);
     - the audio peak is quiet, reusing `audio-peak.ps1` the way machine-gate does, threshold `--peak` default 0.01;
     - the PC is on AC power (Win32_Battery BatteryStatus 2; no battery counts as AC).
   - `--deadline "yyyy-MM-dd HH:mm"` (local): if not ready by then, exit 28 with the reason that blocked the last check.
   - `--start-broadcast`: once the other conditions hold, if the "NVIDIA Broadcast.exe" process is absent, start `C:\Program Files\NVIDIA Corporation\NVIDIA Broadcast\NVIDIA Broadcast.exe`, wait 20 s, and confirm it is running (exit 29 if not). Broadcast must start before any model load (it has to come first). Never stop it.
   - One log line per check: time, idle s, wow, peak, ac, verdict. Never print anything else from the machine.
   - `--fixture <json>` replaces every reading, for tests, the same pattern machine-gate.mjs uses. Read it.
2. **Launchers (`gen-launchers.mjs`):** in the smoke and flight launchers, run `wait-idle.mjs --start-broadcast --deadline <from env WAIT_DEADLINE>` BEFORE the machine gate. A non-zero exit ends the launcher with that code (the static exit-code rem line lists 28 and 29). Step1 is unchanged. Regenerate the launchers with the generator for commit 9c0c6da073e1290530ac7e61f04dd6a4c36f4566 (the current WT HEAD), then run `node arm.cjs`; it must print `ARMING: all OK`. If arm.cjs checks launcher contents, extend its checks for the new step instead of weakening them.
3. **`register-task.ps1`:**
   - add `-Deadline "yyyy-MM-dd HH:mm"` (required for smoke and flight), passed to the launcher as WAIT_DEADLINE;
   - turn StartWhenAvailable ON (a missed T, e.g. after a reboot, then starts at the next chance);
   - ExecutionTimeLimit = the existing hours + the wait window (T to Deadline), rounded up.
   - Keep the plan-only default (no -Register = registers nothing) and the existing refusals. Update the header comment that says StartWhenAvailable is OFF.
4. **Tests:** fixture-driven tests for wait-idle:
   - ready;
   - each single blocker (idle short, wow present, loud, on battery);
   - the deadline reached -> 28;
   - the Broadcast start path, with an injected starter, not a real launch.
   Use whatever test style the folder already uses (look for *.test.mjs or arm.cjs self-checks). Mutation: remove the idle check, show a test fails.
5. **One live read-only run:** `node wait-idle.mjs --deadline <now+2 min>` with no `--start-broadcast`. The user is at the PC, so it must exit 28 citing idle. Quote the log lines.

## Rules
- Do not register, start or delete any scheduled task; do not start the app, Broadcast or any model; do not play audio.
- No secrets; nothing from .env. Do not spawn subagents.
- Report to `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\q4-1212\A2-report.md`: what changed, the before/after (missed trigger and user-present behaviour), the tests, the live run lines, the arm result, and concerns. Return only status, a one-line test summary, and concerns.
