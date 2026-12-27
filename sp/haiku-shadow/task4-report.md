# Task 4 report: r6 T 10:30 -> 15:30 (2026-11-04)
Status: DONE_WITH_CONCERNS (concerns below are minor)

Files changed (backup `<name>.pre-r6-T1530.bak` beside each, in bundle-1\flight\grade\):
- score-b1.mjs (R4.T r6), launch-grader-b1.mjs (comment + R4.T), cal-score-b1.mjs (SIT r6: T, Twrong 15:31, clock 15:30:01.34, runH 15, beforeH 14), mutants-score-b1-r6.mjs (S28 pair 15:30/15:31)
- Diff: T1104-to-1530.diff.txt (5 changed lines). Edit script: edit-t1530.cjs; runner: run-t1530.cjs.

Left deliberately: day (2026-11-04), deadline (2026-11-05T20:59Z), trailClock/trailT/lateClock (22:30/22:00/07:00, unrelated to T), shiftMs, waiver date, commit; smoke\night-gates-waive-updates*.ps1 (date only); launch-b1-flight*.cmd (T comes from env NATIVELY_B1_T, no literal); bench\ logs (hits are unrelated timestamps); *.bak/*.out.txt/AMENDMENT*.
No literal 10:24 / T07:30 / 07:30:00 belonging to r6 found.

Results (all under nonet preload; outputs in bundle-1\flight\grade\*.T1530.out.txt):
- cal-score-b1 r6: CAL PASSED: 142 checks, 0 bad
- cal-score-b1 r4: CAL PASSED: 142 checks, 0 bad; identical to cal-score-b1.r4.T1104.out.txt (diff empty)
- mutants r6: MUTANTS: 45 mutations, 0 survived, 0 bad controls; no-network preload: 1189 processes, 0 fetch attempts
- mutants r4: MUTANTS: 36 mutations, 0 survived, 0 bad controls; no-network preload: 993 processes, 0 fetch attempts
- cal-haiku-read-b1: CAL PASSED (68 ok)
- dry run (score-b1 r6, synthetic empty launcher log): REFUSED: the launcher log holds 0 start lines for r6 (commit b3cd1b9f T 2026-11-04 15:30); exactly 1 is needed

Concerns:
- The tool prints the short commit (b3cd1b9f), not the full 40 chars as in the brief's expected line; same as the T1104 behaviour. A synthetic log line with the full commit + `T 2026-11-04 15:30` passed the G3 key match (then stopped at clock parsing, as expected for a fake line).
- r6 cal output differs from T1104 only in derived UTC folder stamps (07-46 -> 12-46), expected.
- cal-score needs `--work C:/Users/sotka/natively-fixtures/b1score-cal` (the default Temp dir lacks the template). The dry run used a scratch dir under Temp\claude\t1530dry.
