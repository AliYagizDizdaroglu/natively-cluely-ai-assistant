# q4-1212 night 2: plan (prepared 2026-12-12 23:40, not started)

Code under test: WT wt-llama, branch feat/local-llama-answer-guard, HEAD 9c0c6da0. Dist built; launchers generated for 9c0c6da0 and armed (ARMING: all OK).
Quota at prep: 5-hour 5%, weekly 26%, reset Mon 14 Dec 13:00 UTC.

## Done on night 1 (2026-12-12)
- T1: Qwen4 loads with -lm none, behind a commit + VRAM check that refuses with a log line; the stop-during-probe race was fixed. Reviewed and approved.
- T2: guard on typed/screenshot/code-hint/brainstorm/refine. Only "Thinking..." heads and unfenced error objects are acted on; meta_subject is observe-only. Reviewed and approved; m6 fixed.
- Suite 2,741 -> 2,807 (1 environment failure, ChipDeduper); tsc 6 -> 6.
- Pipeline dossier: parent loss and not-a-question = 0/flight. Top defect: Live answers hard items (84% vs 95%).
- Smoke NOT run: Windows Update forced a restart at 09:59 (event 1074), 2 min before the trigger. The task had startWhenAvailable=no.

## Before the night (the user)
1. Pause Windows Update for 1 day (Settings > Windows Update > Pause). That is a system setting, so I don't change it myself.
2. Close WoW. Leave the PC on (no sleep), and the camera free.
3. Say "go" and when you leave.

## Night chain (each gate opens the next; nothing runs while the user is active)
| # | Step | Gate to pass | Measures (before -> after) |
|---|---|---|---|
| 0 | Start Broadcast; machine-gate | GATE_ALL_PASSED | VRAM free with Broadcast (night 1: 15,404 MiB) |
| 1 | Smoke (~30 min) | obs 1-5, 7, 8 PASS. Obs 6 (graceful quit) is known to take the kill path; the user checks a tray Quit later | vs smoke 3: Qwen4 first token 4.5 s, guard held 0 c, kill->gone 328 ms. NEW: the probe line's commit/VRAM numbers, Available RAM min |
| 2 | F1 flight, Qwen4 on (~1 h) + camera stand-in page so eye contact runs | the run completes 47/47 items | answered/47, doubles, first word p50/p90, RAM/VRAM min, Broadcast fps; Qwen4 EF items answered live |
| 3 | Grade F1 (Opus, one at a time) + bare 3.5-lite HIGH + bare 3.1-lite LOW | in-app 0 wrong; within ~5-7 good of the control | vs 12-04: 42 + 41/47, 0 wrong |
| 4 | F1 clean -> F2 (same) | same | noise check |
| 5 | Merge prep: a final whole-branch Opus review, merge + default-on plan written | -- | the USER decides the merge; no push |
| 6 | If time is left: defect #3 (the gate holds complete questions +2.5 s) on its own branch, by replay only | replay before/after | held items/flight: 4.7 -> ? |

Defect #1 (Live answers hard items) needs a design talk with the user first, so it is not built tonight.

## Fix for what broke night 1
- Missed trigger: arm tasks with an IDLE trigger instead of a clock time. Task Scheduler "on idle 10 min" + the existing gate (WoW, audio, Broadcast), so a missed time can't strand the chain and nothing starts while the user is at the PC. A small change to register-task.ps1, tested with a dry plan before use.
- Session death: the chain steps live in this file and LEDGER.md; ACTIVE-WORK.json + the supervisor rewake a fresh session after a restart.

## Not covered
- A call app's GPU use beside Qwen4 (Zoom/Meet) is untested; the flight uses a camera stand-in, not a call.
- Typed-path planning heads stay visible (observe-only) until a typed-answer calibration set exists.
