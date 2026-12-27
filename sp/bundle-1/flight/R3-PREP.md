# R3-PREP: launchers for the watched flight b1-final-r3 (prepared 2026-10-20)

No app start, no task registration, no model/API call, no .env value read. MAIN's git untouched (HEAD read from .git/refs).
MAIN branch fix/coding-style-suffix-all-gemini, HEAD = ea9cfa605d58c8c7222cafa56bfa4bbdaadad628 (dist-electron already built).

## Files
- smoke\gen-launchers-b1.mjs: `--label` now also accepts `b1-final-r3` (3 string edits: allow-list, error text, usage comment). Backup of the pre-edit generator: flight\r3bak\gen-launchers-b1.mjs.
- flight\launch-b1-flight.cmd, launch-b1-flight-dry.cmd: regenerated with `--commit ea9cfa60... --label b1-final-r3` into a temp dir, then only the two flight files copied (smoke launchers untouched; their sha equal the 2026-10-09 smoke hashes 2ff6aaa1.../b0d7fb4d...). Generator read-back checks (ASCII, CRLF, no parenthesis in echo) passed, exit 0.
- flight\r3bak\: r2's launchers (flight and smoke) and the pre-edit generator. (r2bak holds the older pre-r2 files.)
- Diff vs r2 launchers: only the commit (999b5152 -> ea9cfa60), the header comment label and the flight.mjs label (b1-final-r2 -> b1-final-r3). NATIVELY_LIVE_ROUTER=1 set explicitly in both.
- sha256: launch-b1-flight.cmd 147EB1E9CB84296EAD23F0934677D426DE663474B652CD3DB6DDE298C1EDD12C; launch-b1-flight-dry.cmd BCD5C930418DD15B046E20F71BB0158749172E8EF07E21CB98D36B364CF8CE64
- Guard (smoke\guard-b1.mjs), b1-proofs.mjs, register-b1.ps1: NOT changed. The guard pins HEAD from the launcher's env and does not check the run label; the b1-proofs markers and prompt shas passed unchanged on ea9cfa60, so no marker update was needed.

## Dry-twin guard chain (launch-b1-flight-dry.cmd "2026-10-21 01:00", run from the launcher itself)
Run 1, the real dry twin: exit 4, FAIL at the first guard check h1: `electron.exe processes running: 8 - an app is already up`. These are the USER's Natively app (parent pid 21108 started from MAIN's node_modules electron, not by this session). I did not stop it. The guard is fail-fast, so run 1 shows nothing after h1.
Run 2, DIAGNOSTIC only: a temp copy of the guard with the electron-count check (h1, line 228) disabled, to see every later check. Copy and its cmd/log deleted afterwards; the real guard file is unchanged. Result exit 0, GUARD OK. So every check except h1 passes; h1 will pass once the running app is closed (re-run the real dry twin to confirm). Note: the OK line's text "host: no app" is a fixed string, not a measurement, in run 2.

| step | result |
|---|---|
| launcher: folder, live40.wav, live40 roster, harness stops app (5952b23) | PASS |
| T argument, 40-hex commit check | PASS |
| wav:check (live40.wav matches live40, 47 items) | PASS |
| dist proofs 1 (all 10 markers, absent-phrase, router instruction e29bf3810128, block-b e11c240063ea, typed 4495445db0c2, cue rule 8e15e4e7dd41, spoken-length 2cad431fde0c, invariant, export) | PASS: B1 PROOFS ALL PASSED |
| guard: roster live40 (47), no model/thinking override | PASS |
| guard: 3.1-lite LOW + 3.5-lite fallback HIGH, hedge ON (5000 ms), follow-up parent OFF | PASS |
| guard: router flag exactly 1, earlier question unset, fault drill ABSENT | PASS |
| guard: dist newer than source | PASS |
| guard: HEAD pinned at ea9cfa60..., tree clean but for 7 allowlisted paths | PASS |
| guard: arms exactly high,low,captured-high; focused arms OFF | PASS |
| guard h1: no electron.exe | FAIL in run 1 (user's app running: 8 processes) |
| guard h1: port 5180 free, no other Natively task, no orphaned tail (0), no tail on the log | PASS (run 2) |
| guard s1: session 1 = console 1 | PASS (run 2) |
| guard r7 ledger: headroom 350 on 3.5-lite (>= 224), 350 on 3.1-lite (>= 90); reset 2026-10-20T07:00Z, 150 script requests | PASS (run 2) |
| guard 13: knowledge mode ON (mtime 2026-07-02, was 2026-09-12 at r2: the file changed, still ON) | PASS (run 2) |
| guard g2: night gates | PASS (run 2; dry T 2026-10-21 01:00) |
| guard: .env carries none of the guarded names | PASS (run 2) |
Not run by the dry twin by design: precheck stamp, clock window.

## Still needs the USER
1. Close the running Natively app (electron pids from MAIN) and any voice chat / audio on the machine; the machine must be quiet for the whole hour (system audio contamination).
2. Pick the time T; then the precheck (smoke\b1-precheck.ps1 stamp) and registration (register-b1.ps1 -Which flight) are done only on the user's go; I registered nothing. Re-run the real dry twin once with the app closed to get a clean GUARD OK. DONE 2026-10-21 03:18 (controller, app not running): "B1 PROOFS: ALL PASSED", "NIGHT GATES OK" (T 2026-10-21 01:00), "GUARD OK" incl. h1 (b1-flight-dry.launcher.log). Re-run it on the flight day if MAIN or the machine changes.
3. Be present and WATCH the flight (for r2 the user did not watch, so bar 6's human half failed).
4. Answer Q1-Q3 (section 4 of PREREGISTER-b1-final.md) verbatim after playback, before any output is opened; same 12 h window.
5. Amendment rev 4 (AMENDMENT-r3-2026-10-20.md, sha256 187b51823a6b868084e3ea378d57dd64ff87971fa400cef878c074af4ec4009b, 2026-10-21; rev 3 was f749c366bf5a48dd6c128dc7aec5e9587caae95f45ca0d3734857499ab118db4). Rev 3 re-checked 2026-10-21: READY WITH FIXES (3 low/info/medium), fixes applied in rev 4.
6. Graders accept b1-final-r3 (launch-grader-b1.mjs:22, score-b1.mjs:24). grade-r3 does not exist yet; cwdprobe-1/2/3 must run under it before grading.
   cal-score-b1 fixture: DONE 2026-10-21 03:35. reader-template.txt regenerated from the real b1-final run (router-hour-read.mjs, counts only) into C:\Users\sotka\natively-fixtures\b1score-cal (ASCII path: fs.cpSync crashes on the OneDrive path). `node cal-score-b1.mjs --work C:/Users/sotka/natively-fixtures/b1score-cal` -> "CAL PASSED: 103 checks, 0 bad". Evidence: flight\grade\cal-r3-fixture.out.txt (sha256 8a1a3b3324abe378bbe9bb09c207e4b573e1ed1c69ebc707ef3ff3fae49701a3, 2026-10-21, last line "CAL PASSED: 103 checks, 0 bad"). Re-run it the same way before grading.
7. Launcher log b1-flight.launcher.log and observe log are shared across b1 flights; the scorer reads from the last start line.
8. Set the dropdown to Gemini 3.1 Flash Lite before T and do not change it (amendment section 2 F2 and section 5).
9. Do not press general:toggle-background during the hour.
10. Approve USER-RULINGS item 12, including the 2cb67958 ride-along (amendment F1). The user already pushed 2cb67958 to origin on 2026-10-21 00:00.
11. Declare the MAIN freeze, Codex and all other sessions included, from registration to the end of the arms.
12. On the dry twin, confirm by eye that the overlay is visible. The opacity-shield path (WindowHelper.ts:626/682) shows the window at opacity 0 first. Content protection (amendment F1) hides it from capture, so a screenshot cannot prove it.
13. Before arming: the F6 live40 echo scan, and the F8 r2 re-export showing turn:30 -> EF05; quote both.
Note: the controller may close the Natively app for the h1 dry run (user approved 2026-10-20 23:45).

Not shown: the real flight with label b1-final-r3 and the scorer on an r3 folder were not exercised; h1 passes only on a machine with no Natively app.
