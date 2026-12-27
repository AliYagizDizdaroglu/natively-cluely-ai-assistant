# Task 2 re-review: fix round 1 (task2-review + CHECK2 O8) and fix round 2 (T 18:00 -> 2026-11-04 10:30, R-T2)

Reviewer: Opus, 2026-11-03 (evening TST). Scope: (1) each first-review finding and each required change resolved; (2) nothing new that could arm wrongly, VOID a good run, mis-attribute data, change r4, or leak a key.

## Verdict: APPROVE

0 blocking, 0 important, 3 minor. All three minors are calibration gaps in the descriptive Haiku reader's cal. None affects arming, the r6 verdict, r4, or a key.

## What was run or read (read-only except throwaway temp files)
- Shas on disk equal the report's round-1 and round-2 tables for every file listed (launchers, generator, guard, guard cal, haiku-rows, reader, reader cal, score, launch-grader, cal-score, r6 mutants, waiver + its cal).
- `T1800-to-1104.diff.txt` equals a fresh `diff -u` of each file against its `*.pre-r6-T1800.bak` (6 files; nothing else changed). Round-1 diffs were taken against `*.pre-r6-rev2.bak` (identical to `*.pre-r6b.bak`).
- Re-run under `nonet.mjs`: `cal-score-b1.mjs --label b1-final-r6` -> `CAL PASSED: 142 checks, 0 bad`; `--label b1-final-r4` -> `CAL PASSED: 142 checks, 0 bad`; `cal-shadow-moves.mjs` on the CURRENT flight and smoke launchers -> `SHADOW MOVES PASSED` both (A-H). The launchers' mtime (12:35) is later than the report's moves cal (12:25), so this re-run is the evidence for the current bytes.
- Not re-run: the full guard cal (forbidden), the r4/r6 mutant suites, the reader cal (its mutants write a file next to the reader), the waiver cal (PowerShell; cannot take the node preload). Their outputs on disk were read: r6 mutants 45/0 survived, r4 36/0, reader cal 68 ok, `cal-score-b1.r4.T1104.out.txt` byte-identical to `r4.after-fix1` (cmp).
- `CLAUDE_API_KEY` presence (boolean only, no value) in the User, Machine and current process environment: all False, so I2's new refusal will not fire on this host's task environment as configured now.
- find.exe on a 4-line file with 70 KB lines (redirected stdin): 4, so long Haiku records do not break the launcher count.

## Part 1: first-review findings

| # | Resolved | Evidence |
|---|---|---|
| I1 | Yes | Generator adds `if "%HAIKU_HAS%"=="1" if exist "haiku-shadow.jsonl" set HAIKU_HAS=2` after the move and the `move failed` line; the count stays guarded by `==1` (flight .cmd 145-151, smoke .cmd 152-158). Scenario G (read-only older target + new file) logs `move failed`, no `file lines`; mutant H (the `=2` line removed) reports the older 3 lines. Re-run on current bytes: PASSED both kinds. Dry twins byte-identical. |
| I2 | Yes | `guard-b1.mjs:61` refuses any-case `CLAUDE_API_KEY` in the launcher env before reading .env or fetching; message has no value. Cal case (`guard-b1-cal.mjs:183`): 0 stub calls, tag hs3, `sk-ant` absent from stderr; it would fail without the check (the stub call would happen and the tag would move past hs3). Cal children strip the name by default (47-49). Stored key: reader prints `STORED-KEY lines` (header 3686 precedes `loadStoredCredentials` 3732 in main.ts, so the line is inside the session slice). O1 classifies the env refusal as a key-file problem (AMENDMENT §9.1). |
| I3 | Yes (as CHECK2 A2) | Whole-file dedupe keyed on `promptSha` alone, every status and window, ties to file line (`haiku-read-b1.mjs:80-88`); same/cross-window counted. Cal f2: an I01 copy in I03's window is removed and I03 keeps sha 9...; the errored-earlier I02 case keeps I04's own record. Mutants (i) and (ii) both move. The review's optional "first 3 s spill" line was not built; CHECK2 A2 (registered) replaced it. |
| I4 | Yes (procedure) | AMENDMENT §4.1 now registers the T-edit route; round 2 followed it (backups, diff, r6 cal, r6 mutants, dry run naming `T 2026-11-04 10:30`, this review). No free `--T` flag. |
| I5 | Yes | `guard-b1-cal.r6-full.out.txt`: CALIBRATION PASSED, 61 ok, 0 BAD, 0 real fetch attempts (12:32). The guard was later mutated for C3 and restored (mtime 12:34:56); the report states the restored sha equals the pre-mutation copy, and the current sha equals the report's. |
| M1 | Yes | Judge `--export` child runs with `NODE_OPTIONS --import nonet` and the shared log; the total is asserted (5 processes, 0 attempts). |
| M2 | Yes | Header lines 10-11 state the after-`endedMs` cut as a deliberate difference. |
| M3 | Yes | `haiku-rows-b1.mjs:44` cuts an unquoted ` #...`; two direct cases (cut, and quoted kept). Residual, fail-safe: dotenv cuts unquoted values at any `#`, hs3 only at `\s#`; a key never contains `#`, and a mismatch would 401 and refuse, never pass. |
| M4 | Yes | Guard header line 17 lists tr, hs1-hs3; launch-grader line 21 lists r4 and r6. |
| M5 | Yes | `disp()` renames r4 to r6 in printed names under the r6 label only; old-label output unchanged. |
| M6 | Yes (procedure) | hs3 unchanged by design; the same-T retry risk is superseded by R-T2 (a refusal at arming = no flight that day). |
| O8 C1-C3 | Yes | `NATIVELY_HAIKU_SHADOW` in `ENV_NAMES_GUARDED`; `envPath` takes `--env-file` (no launcher passes it); C3 case on both kinds, and its mutant failed 2 (report). |
| O8 B1-B2 | Yes | K1 case under both r4 and r6 labels (142/0 each); S32 killed. `score-b1.mjs` unchanged except T. |
| O8 A1-A6 | Yes, with m1-m3 below | Line count follows find.exe; malformed rules; E/D before the dedupe; compared record = earliest kept in-window record of any status; coverage rule; gap pairing 0..20000; LIVE_FIRST_MS apart; CACHING DEFECT; timer aborts; `--verdicts` with first-dispatch in-app counting and its refusals. |

## Part 1b: the T move (round 2) against R-T2

Every value follows the rule the r4 entry follows:

| value | r4 | r6 now | rule |
|---|---|---|---|
| T / Twrong | 2026-11-02 20:15 / 20:16 | 2026-11-04 10:30 / 10:31 | T, T + 1 min |
| day (UTC run stamp) | 2026-11-02 | 2026-11-04 | 10:30 TST = 07:30Z, same UTC day (holds for re-arms up to 02:59 TST) |
| clock | Mon 11/02/2026 20:15:01.34 | Wed 11/04/2026 10:30:01.34 | 2026-11-04 is a Wednesday (11-03 was Tue) |
| runH / beforeH | 20 / 19 | 10 / 9 | T hour / T hour - 1; folder 10:46:22 local = 07:46:22Z, inside the block |
| trailClock / lateClock | 22:30 / 22:00 on the T day | same on 11-04 | lateClock still after the folder, so 0 candidates |
| trailT | next day 07:00 | 2026-11-05 07:00 | next day 07:00 |
| deadline | 11-03 23:59 TST = 20:59Z | 2026-11-05T20:59:00Z | T day + 1, 23:59 TST |
| shiftMs | 0 | 172800000 | r4 base dates + 2 days, so G2 instants keep their distance to the deadline (same as 18:00's 1-day shift) |
| waiver | - | 2026-11-04 | guard passes `-At` = NATIVELY_B1_T (`guard-b1.mjs:306`), which starts with 2026-11-04 |

- r4 unchanged: r4's R4 values, SIT row and mutants untouched; r4 cal byte-identical (cmp) and re-run 142/0 by me; r4 mutants 36/0.
- The re-aimed mutants S04, S28, S29, S31, L12 are each KILLED, and each targets the new literal, so each would fail if the T-move value were wrong.
- Waiver cal: the "another date" case now uses 2026-11-03, still a different date. It is also the stronger choice: it proves the old waiver date no longer waives. If `$WaiverDate` had stayed 2026-11-03, cases 2 and 3 would both fail; if the `StartsWith` check were removed, case 3 would fail.
- Left alone correctly: the reader cal's fixture folder `2026-11-03T15-46-22-b1-final` (a label, never matched against R4.day) and the cal-score trailing block's literal `RUN EXIT 1 Mon 11/02/2026 22:50` (pre-existing; it sits after the next start line, so `r4Block` never includes it).

## Part 2: new issues

### m1 (minor): reader-cal mutant (iii) cannot fail
`flight\grade\cal-haiku-read-b1.mjs:220`, with the fixture at 139.
- **Problem.** The `ten3` fixture has 0 malformed lines, so `E === 3` holds on the unmutated reader. The predicate `(m) => !m.unusable || m.counts.E === 3` is therefore true whether or not the mutation is applied, and the "mutant ... changes the count it owns" line is vacuous.
- **Why it is minor.** The rule itself is still protected by the base known-answer check at line 86 (D 10, E 2, with 1 malformed). Leaving malformed lines out of E/D gives 9 / 1 there, which fails.
- **Failure scenario.** A later edit drops the line-86 check, or changes the base fixture. The "malformed counts as an error" rule then has no live check, so a file with many unparseable lines is not flagged UNUSABLE (5.4). The impact is on the descriptive report only.
- **Fix.** Add a fixture with 2 errored + 1 malformed + 8 valid in-window records: E/D is 3/11 (UNUSABLE), and without the malformed line it becomes 2/10 (not above 20%). Use the predicate `(m) => !m.unusable`, plus a control that the unmutated reader gives `unusable === true` on it.

### m2 (minor): an always-ok check, and the UNUSABLE branch of `--verdicts` is uncalibrated
`cal-haiku-read-b1.mjs:183-184` (`say(true, ...)`) and `haiku-read-b1.mjs:226`.
- **Problem.** The check passes unconditionally. Its fixture also refuses on the pairs ids before reaching the UNUSABLE branch. "68 ok" therefore includes one line that proves nothing, and `UNUSABLE: quality not counted` (CHECK2 A6 last bullet) is never exercised.
- **Failure scenario.** A regression prints Haiku and in-app quality counts for an UNUSABLE file. That mis-reports the descriptive comparison, not the verdict.
- **Fix.** Build `--pairs` whose ids equal the `ten3` covered-with-text items. Assert that the output ends with `UNUSABLE: quality not counted` and that `quality === null`. Add a mutant that removes the `if (unusable)` branch, which must fail.

### m3 (minor): the STORED-KEY row has only the zero case
`cal-haiku-read-b1.mjs:108`; the reader at `haiku-read-b1.mjs:136`.
- **Problem.** No fixture log carries the line, so a count that is always 0 (for example, a typo in the matched text) passes the cal. This is the only read-time check of I2's stored-key half.
- **Failure scenario.** The app loads a stored Claude key that hs3 never tested, and the reader prints 0. The Haiku shadow's 401s would then look unexplained. Descriptive only.
- **Fix.** Add one base-log line with the exact text from `ProcessingHelper.ts:78` (`[ProcessingHelper] Loading stored Claude API Key from CredentialsManager`). Assert `STORED-KEY lines in the app log: 1` and the warning text.

### Checked, no issue
- **Arming.** Only two production paths changed. First, the env-var refusal and 10a's new name, both of which fail closed. Second, the post-run move lines, which run after `RUN EXIT` and cannot change the exit code. No launcher passes `--env-file` or `--haiku-dist-root`.
- **VOID.** Nothing new reads Haiku lines into a verdict rule. K1 is calibrated against them (S32 killed).
- **Mis-attribution.** The global dedupe closes I3's cross-window path. The in-app side uses the first in-hour dispatch (the score's rule), and the gap uses that same turn's `at=`.
- **Key.** No new print path. The I2 message and its cal assert that no value appears. Error messages listed by the reader come from the app's record (pre-existing).

## Not shown
- **The real `.env` against 10a's new name.** Whether MAIN's `.env` declares `NATIVELY_HAIKU_SHADOW` was not checked (no `.env` read). If it does, the dry twin refuses with 10a, which is fail-safe, but under R-T2 that means no flight on 11-04. Run the dry twin early enough to fix it.
- **The scheduled task's environment.** This host shows no `CLAUDE_API_KEY` in the User or Machine scope. The task's own environment at 10:24 / 10:30 was not observed.
- **Night-gates at a daytime T.** At `-At 2026-11-04 10:30` they may produce other gate results than at night. Only `updates` is waived, so any other FAIL refuses (safe direction). Not exercised.
- **The waiver's user basis.** The re-date rests on controller ruling R-T2 extending the user's 2026-11-01 one-day waiver. The user's explicit yes to fly on 11-04 is still required (R-T2), and that yes is the gate.
- **Live seams, unexercised until the O3 smoke and the flight.** The launcher move blocks in a real run, the shadow write path, the reader on real r6 data, and `--verdicts` against a real grader file.
