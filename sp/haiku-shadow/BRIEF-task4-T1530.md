# Task 4: move flight r6's T from 2026-11-04 10:30 to 2026-11-04 15:30 in the pinned grading tools

Context: flight r6 (label `b1-final-r6`, build MAIN `b3cd1b9f…`) did not fly at 10:30 (smoke gate not met). The user approved
a new attempt today; the controller sets T = **2026-11-04 15:30** TST (precheck 15:24). Nothing else about r6 changes: same
commit, same day 2026-11-04, same quota day, same waiver date, same rules.

This is the same mechanical change as the previous T move (18:00 -> 2026-11-04 10:30). Its diff is the template:
`C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\haiku-shadow\T1800-to-1104.diff.txt` — read it first and repeat it
for 10:30 -> 15:30 (every T, every derived clock string such as `Wed 11/04/2026 10:30:01.34`, every "wrong T" neighbour
such as `10:31` -> `15:31`, every precheck 10:24 -> 15:24 if present).

Files (all in `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\bundle-1\flight\grade\`):
- `score-b1.mjs`, `launch-grader-b1.mjs`, `cal-score-b1.mjs`, `mutants-score-b1-r6.mjs`
- search the whole `bundle-1` tree (excluding `*.bak`, `*.diff.txt`, `*.out.txt`, `apply-check*.cjs`, `AMENDMENT*`) for any
  other `2026-11-04 10:30` / `10:31` / `10:24` / `T07:30` / `07:30:00` occurrence that belongs to r6 and change it the same way;
  report every file you touched and every one you deliberately left.

Procedure:
1. Back up each file you change as `<name>.pre-r6-T1530.bak` before editing.
2. Make the edits. Write the combined diff to `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\haiku-shadow\T1104-to-1530.diff.txt`.
3. Re-run, exactly as the previous T move did (see `cal-score-b1.r6.T1104.out.txt`, `cal-score-b1.r4.T1104.out.txt`,
   `cal-haiku-read-b1.T1104.out.txt` in the same folder for the commands' expected shape):
   - `cal-score-b1.mjs` for r6 and for r4 -> must pass 142/0 each; r4 output must be identical to `cal-score-b1.r4.T1104.out.txt`
     apart from timestamps. Save as `*.T1530.out.txt`.
   - the mutant suites: r6 must catch all (45/0 before), r4 36/0. Save outputs.
   - `cal-haiku-read-b1.mjs` -> 68 ok as before. Save output.
   - the dry run of `launch-grader-b1.mjs` (or score-b1's dry mode) that names the commit and T: it must print
     `commit b3cd1b9fcdc9415bffc5b8879626d22da279206a T 2026-11-04 15:30`. Save output.
   Every cal that loads a model/fetch runner runs under the no-network preload
   `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\flight-eq\A8\cal-mut\nonet.mjs` (as before); zero real fetches.
4. Do NOT run the full guard calibration `smoke\guard-b1-cal.mjs` (it kills every tail.exe on the host). Do not touch
   anything in the MAIN checkout (C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant), do not run git, do not
   start the app or any scheduled task, never read or print .env or any key.
5. Write the report to `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\haiku-shadow\task4-report.md`: files changed, files
   left, each cal's result line quoted, any concern. Do not dispatch subagents.

Return only: status (DONE / DONE_WITH_CONCERNS / BLOCKED), the cal result lines, concerns.
