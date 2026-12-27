# Smoke scripts for Version 2: report

Files: `../rec/v2-run.mjs`, `../rec/check-v2.mjs` (new); `../rec/gen-rec.mjs` (extended: extra NAME=VALUE args become `set` lines).

## Generator commands (from `night-1224/rec`)
H=714a789ae3ac6a771e265eb6ffc98f029b29a2d3 (head of feat/simple-pipeline; wt-n5 must be checked out at it AND built)

    node gen-rec.mjs v2s  $H v2-run NATIVELY_PIPELINE=2 V2_SMOKE=plain NATIVELY_QUESTION_DETECTION_MODEL=
    node gen-rec.mjs v2d1 $H v2-run NATIVELY_PIPELINE=2 V2_SMOKE=drill NATIVELY_FAULT_DRILL=router-drop@101 NATIVELY_QUESTION_DETECTION_MODEL=
    node gen-rec.mjs v2d2 $H v2-run NATIVELY_PIPELINE=2 V2_SMOKE=drill NATIVELY_FAULT_DRILL=router-mute@101 NATIVELY_QUESTION_DETECTION_MODEL=
    node gen-rec.mjs v2d3 $H v2-run NATIVELY_PIPELINE=2 V2_SMOKE=drill NATIVELY_DRILL_GEMINI_FAIL=both@3,both@4 NATIVELY_QUESTION_DETECTION_MODEL=
    node gen-rec.mjs v2sw $H v2-run NATIVELY_PIPELINE= V2_SMOKE=switch NATIVELY_QUESTION_DETECTION_MODEL=

After a run: `node check-v2.mjs <label>` (exit 1 on any FAIL).

## Tested (offline only)
- `--plan` on the real clips: plain 256 s (10 items), drill 234 s (8), switch 3 x 83 s (3 x 3). Second 101 = wav offset 86 s, inside A08 (82.3-89.4).
- Known answer, made-up logs: good run all PASS; bad run FAILs 2a (lost), 2b (double), 4 (Groq twice), also 6 (no join, as built); mute and switch logs pass 7.
- The five launchers generated into a scratchpad copy; `set` lines read back. None generated in `live4-router/launch`, none run.

## Concerns
- The n24c template sets NATIVELY_QUESTION_DETECTION_MODEL=none (Groq off). The commands unset it; v2-run refuses `none`.
- No "gemini-down" FAULT_DRILL kind exists; v2d3 uses NATIVELY_DRILL_GEMINI_FAIL (answers 3 and 4, by answer number, not by second).
- Point 7 for drop: a new socket need not log `rotate reason=silent`, so it asks for Groq why=not-whole|no-call plus any session up/reconnect/rotate. If the text rule marks A08 first, Groq is not asked and it FAILs: read by hand.
- switch: the saved value is restored by rewriting `%APPDATA%\natively\settings.json` after the app is killed (unset stays unset). A killed scheduled task skips it.
- Never run: app, playback, CDP screenshots, settings path, timing of the drill. Log patterns come from source and one Version 1 log.
