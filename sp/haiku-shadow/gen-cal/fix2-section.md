
---

# Fix round 2 (T move to 2026-11-04 10:30, controller ruling R-T2)

Status: DONE. Registered T-edit route only: backups `*.pre-r6-T1800.bak` (score-b1, launch-grader-b1, cal-score-b1, mutants-score-b1-r6, night-gates-waive-updates.ps1 and its .cal.ps1); diffs in `haiku-shadow\T1800-to-1104.diff.txt` (115 lines, 6 files; edit script `gen-cal\edit-t1104.mjs`). No git, no MAIN write, no full guard cal (its orphan-tail case kills every tail.exe), no network (all runs under the nonet preload), no key printed.

## Values (each derived by the rule the r4 entry follows)
- T `2026-11-04 10:30` (Wed), precheck 10:24; run-folder day `2026-11-04` (10:30 local is 07:30Z, same UTC day).
- Deadline 2026-11-05 23:59 TST = `2026-11-05T20:59:00Z` (score `R4.deadlineMs`, cal SIT, mutants S04/S31).
- Cal SIT r6: `day 4`, `T 2026-11-04 10:30`, `Twrong 2026-11-04 10:31`, `clock Wed 11/04/2026 10:30:01.34`, `runH 10` (the run folder is hh:46:22 local: r4 20 for T 20:15), `beforeH 9` (T hour - 1: r4 19), `trailClock Wed 11/04/2026 22:30:01.00`, `lateClock Wed 11/04/2026 22:00:01.00` (r4's 22:30 / 22:00 on the T day), `trailT 2026-11-05 07:00` (07:00 the next day, as r4's 11-03 07:00 and r6's earlier 11-04 07:00), `shiftMs 172800000` (the r4 base dates move by 2 days, so now/recording times keep their distance to the deadline).
- score-b1.mjs: `T`, `day`, deadline literal and its comment; launch-grader-b1.mjs: `T`, `day` and the comment naming T; mutants: S04, S28, S29, S31, L12 re-aimed at the new literals. r4 values are untouched.
- Waiver: `$WaiverDate = '2026-11-04'`; its cal's six cases re-dated to 2026-11-04 and the "another date is refused" case moved to 2026-11-03 (it had to stay a different date).
- Not changed on purpose: the synthetic run-folder name `2026-11-03T15-46-22-b1-final` inside `cal-haiku-read-b1.mjs` (a fixture label, not r6's T), and the guard/launchers (they take T as an argument).

## Results (tails)
- `night-gates-waive-updates.cal.ps1`: `CAL OK 7/7`.
- r6 cal: `CAL PASSED: 142 checks, 0 bad` (`cal-score-b1.r6.T1104.out.txt`). r4 cal: `CAL PASSED: 142 checks, 0 bad`, byte-identical to the previous r4 output (`cmp` equal; `cal-score-b1.r4.T1104.out.txt`).
- Mutants: r4 `MUTANTS: 36 mutations, 0 survived, 0 bad controls; no-network preload: 993 processes, 0 fetch attempts`; r6 `MUTANTS: 45 mutations, 0 survived, 0 bad controls; no-network preload: 1189 processes, 0 fetch attempts`.
- Reader cal: `CAL PASSED (68 ok)`.
- Dry run (read-only): `score-b1.mjs --label b1-final-r6 ...` -> `REFUSED: the launcher log holds 0 start lines for r6 (commit c8cf7c1b T 2026-11-04 10:30); exactly 1 is needed` (`score-b1.r6.T1104.dryrun.out.txt`).

## New sha256
| file | sha256 |
|---|---|
| flight\grade\score-b1.mjs | 4a3d937bbfa2ac025cc6aa20e7638e163bf6135b04889d7c9aecb0bc10a76335 |
| flight\grade\launch-grader-b1.mjs | 95b9abf7ab1839c8c15b44a67d291ab26506d099fdf2bf8a3aeeb44bd0875a33 |
| flight\grade\cal-score-b1.mjs | 7bf711eaa421dc31bd63f212d776c72952c9e6d46ba9314dbb903a29731d7d5b |
| flight\grade\mutants-score-b1-r6.mjs | 196d028a14234228eb30af49c7d9f04300b23b4a30c7c887a992307cc7c34cfd |
| smoke\night-gates-waive-updates.ps1 | 33b4c5640a6790148ca45b6e53115f0bddfc4c3d6e03827d3bb51a58fffd6ec8 |
| smoke\night-gates-waive-updates.cal.ps1 | 70abc1faa79b533d6343f74ef4a64715d2c1878c7f666cea10b9ad6f41bfc1ca |
(All other round-1 files are unchanged; their round-1 shas stand.)

## Concerns
1. The Opus review of the T change is still to be done (the ruling requires it); the guard and launchers were not re-hashed or re-run, as nothing in them carries T.
2. The waiver now expires on 2026-11-04: a rule-1 re-arm after midnight, or any run on another date, needs it re-dated again with its cal.
3. The grader dispatch file names and the weekday strings are only cal-side; the real launcher clock lines come from the machine, so the real r6 block's start-line weekday is taken from the log, not from the tools.
