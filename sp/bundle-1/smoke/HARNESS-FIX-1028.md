# Harness fix 2026-10-28 (bundle-1 smoke tooling)

Files changed (backups: *.bak-1028.*): read-smoke-b1.mjs, b1-precheck.ps1. gen-launchers-b1.mjs and launch-b1-smoke.cmd NOT changed (the reader already receives the launcher log by default path; no new argument needed).

1. False PASS. New pure `voidReason(launcherText, dirName)` in the reader: VOID (stdout + SMOKE-READ.txt, exit 14, no rows) when the newest run folder (UTC name) predates `T` of the LAST `=== LAUNCHER b1-smoke start ... T <time>` line, when there is no launcher log, or when the log holds `APP START attempt N of N failed`. `--reread` skips the check to read an older run on purpose.
   Deviation from the brief: a bare non-zero `=== RUN EXIT` is NOT void by itself. Every real smoke exits 1 (the judge row "not run" fails the gate; the 10-27 and 06-03 runs both have RUN EXIT 1 and valid folders). The 07:00 failure is caught by the stale folder and by the app-start-failed line.
2. Blind spot. S-H now FAILS when dispatches < expected or any roster id has no dispatch whose q_at lies in its play window (item playedAt - 1.5 s .. next playedAt - 1.5 s). No allowance exists in the spec/amendment, so missing = FAIL. The reading starts `LOST QUESTION: no dispatch for roster id(s) <ids>`.
3. Precheck gap. New gate `app-deps` (function Get-MissingAppBins, before the dry twin): FAIL when MAIN node_modules\.bin lacks concurrently.cmd, wait-on.cmd, vite.cmd or electron.cmd. A FAIL disables the main task like any other gate. Nothing registered or started.

Self-test: red 13 ok / 5 BAD of 18 (new cases only), green 18/18 (14 analyze cases incl. lost-dispatch naming R06 and no-windows, 4 void cases incl. a not-void control).

Real runs (reader, scratch --out, SMOKE-READ.txt untouched):
- 2026-10-28T06-03-05-b1-smoke: S-H FAIL "no dispatch for roster id(s) RE14", 48 of 49; 4 PASS, 2 FAIL (S-H, D2). The old reader on the same run: S-H PASS, D2 FAIL (D2 failed before).
- 2026-10-27T04-22-59-b1-smoke (--reread): 49/49 dispatches, S-H PASS, S-SL, S-CUE, D1, D2 PASS. OBS cannot be reproduced (that run's observe log was overwritten), so the original "6 PASS" is 5 PASS + OBS no-log. The same run WITHOUT --reread: VOID, exit 14.

Precheck: the extracted real function against an empty folder: `FAIL missing: concurrently.cmd, wait-on.cmd, vite.cmd, electron.cmd`; against MAIN node_modules\.bin (288 entries now): `OK none missing`. Full precheck not run (it waits for -At, starts the dry task).

Not shown: the gate was not exercised through the full b1-precheck.ps1 run; ps1 parses clean, BOM kept. Reader's window match uses the 1.5 s early-timeline allowance, proven on 3 real runs only (06-03: RE14; 10-27: none; 10-26 17-33: RH19 missing, unchanged by this fix).
