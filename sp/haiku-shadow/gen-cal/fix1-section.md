
---

# Fix round 1 (2026-11-03, after task2-review.md and AMENDMENT-r6-CHECK2.md)

Status: DONE_WITH_CONCERNS. No git write, no MAIN write, no app run, no subagent; the full guard cal ran the guard's read-only repository queries in MAIN, as the controller allowed. No key value printed. Network: none (every cal under the nonet preload; the earlier live hs3 call is not repeated).

## What changed, by finding
- **New T 2026-11-03 18:00.** `score-b1.mjs` (R4.T) and `launch-grader-b1.mjs` (R4.T and the comment naming it): only the T value; `cal-score-b1.mjs` SIT (T, Twrong 18:01, clock, runH 18, beforeH 17); mutant S28 re-aimed to 18:00/18:01. Backups: the controller's `*.pre-r6b.bak` AND CHECK2 N4's `*.pre-r6-rev2.bak` (same bytes, taken before any fix-round edit; the two sources name them differently, so both exist). T-only diffs: `score-b1.r6b.diff.txt`, `launch-grader-b1.r6b.diff.txt` (made before the unrelated M4 comment edit); whole-round diffs: `*.r6-rev2.diff.txt` beside each file. Read-only dry-run: `score-b1.mjs --label b1-final-r6 ...` refuses with `the launcher log holds 0 start lines for r6 (commit c8cf7c1b T 2026-11-03 18:00); exactly 1 is needed` (`score-b1.r6b.dryrun.out.txt`).
- **I4 (re-arm T mechanical):** NOT built. CHECK2 asks only for a procedure (N4 naming), not code; no free `--T` flag was added.
- **I1:** the generator adds `if "%HAIKU_HAS%"=="1" if exist "haiku-shadow.jsonl" set HAIKU_HAS=2` and logs `=== HAIKU SHADOW move failed - the file is still in the MAIN root ===`; the count stays guarded by `==1`. Launchers regenerated (the two real launchers changed; both dry twins are byte-identical to before). `cal-shadow-moves.mjs` scenario G (older target read-only + a new file: move fails, logs "move failed", no "file lines") and mutant H (without the HAIKU_HAS=2 line it reports the older 3 lines): both kinds PASSED.
- **I2:** guard hs3 refuses when `CLAUDE_API_KEY` is in the launcher environment (any case; no value printed, no request made); cal case added, and the cal's children never inherit the name by default. A stored key cannot be seen by the guard: the reader prints `STORED-KEY lines in the app log: n` (the line `Loading stored Claude API Key`, 0 expected). Accepted residual: hs3 tests the `.env` line, not a key the app may load from CredentialsManager; the reader line is the read-time check.
- **I3:** replaced by CHECK2 A2 (global dedupe on promptSha, same-window / cross-window counts). **I5:** the full guard cal ran (below).
- **M1:** the judge export child runs under the preload with a fetch counter (5 processes, 0 attempts). **M2:** noted in the reader header as a deliberate difference from the score. **M3:** hs3 cuts an unquoted inline ` #...` like dotenv (a quoted value keeps its `#`); two direct cal cases. **M4:** guard and launch-grader header comments updated. **M5:** case names print "r6" under `--label b1-final-r6` (stored names unchanged, `--only` still matches). **M6:** hs3 unchanged.
- **O8 C:** `NATIVELY_HAIKU_SHADOW` added to `ENV_NAMES_GUARDED`; `envPath` is now `opts['--env-file'] ?? ${PROJ}/.env` (cal seam); cal case C3 on both kinds (good.env plus the name: tag `10a` naming it).
- **O8 B:** K1 case `K1 PASS in-hour haiku shadow lines are not answering-model lines` in `cal-score-b1.mjs`; mutant S32 (won-by pattern widened to haiku shadow lines) added to `mutants-score-b1-r6.mjs` (44 to 45). `score-b1.mjs` has no other change.
- **O8 A:** `haiku-read-b1.mjs` rebuilt to the A1-A6 spec: find.exe line count (blank lines counted and printed), malformed lines listed by line number, whole-file dedupe with same-window / cross-window counts, E/D computed before the dedupe with `UNUSABLE` above 20%, compared record = earliest kept in-window record whatever its status (errored / skipped / empty-after-filter listed), the coverage rule (`QUALITY not comparable` below 38 or 80% of N), latency with the dispatch gap (0..20000 ms, else `UNPAIRED`), Haiku-from-dispatch, `LIVE_FIRST_MS` printed apart, `CACHING DEFECT`, timer aborts, and `--verdicts` mode (`--pairs --inapp-g1 --inapp-g2`, refusals via `verdictProblem`, Haiku accept1/wrong1 copies, in-app counts by the first in-hour dispatch through `joinInapp`, splits main/followup, shown, and excluding multi-sha items).

## Conflicts resolved
- Backup naming: controller `pre-r6b` vs CHECK2 N4 `pre-r6-rev2`: both written.
- The review's I3 fix and CHECK2 A2 agree; CHECK2's fuller spec was followed (E/D before the dedupe; errored records take part in the dedupe).

## Calibration results (tails)
- `cal-shadow-moves.mjs` flight and smoke (`gen-cal\cal-shadow-moves.fix1.out.txt`): `SHADOW MOVES PASSED` twice (A-H each).
- Guard, Haiku rows only (`smoke\guard-b1-cal.haiku-r6.out.txt`): `CALIBRATION PASSED`, 34 ok, 0 BAD.
- Guard, FULL (`smoke\guard-b1-cal.r6-full.out.txt`, rebuilt dist, repository queries read-only): `CALIBRATION PASSED`, 61 ok, 0 BAD, zero real fetch attempts. A first full run printed `CALIBRATION FAILED (5)` only because an orphaned `tail.exe` (pid 41348) was on the host (rows h1); the cal's own orphan-tail case runs `taskkill /F /IM tail.exe`, which also ended that process; the second run was clean. C3 mutant (the name removed from the list): `.env declares NATIVELY_HAIKU_SHADOW (C3)` BAD on both kinds, `CALIBRATION FAILED (2)`; the guard was restored and its sha256 equals the pre-mutation copy.
- `cal-score-b1.mjs`: r6 `CAL PASSED: 142 checks, 0 bad`; r4 `CAL PASSED: 142 checks, 0 bad` (`cal-score-b1.r6.out.txt`, `cal-score-b1.r4.after-fix1.out.txt`). Old labels b1-final, r2, r3: identical old-vs-new (`cal-old-labels.mjs`); r4 with the old tools differs in exactly the one label-message case, as in round 0.
- Mutants: r4 suite `MUTANTS: 36 mutations, 0 survived, 0 bad controls; no-network preload: 993 processes, 0 fetch attempts`; r6 suite `MUTANTS: 45 mutations, 0 survived, 0 bad controls; no-network preload: 1189 processes, 0 fetch attempts` (`mutants-score-b1-r4.after-fix1.out.txt`, `mutants-score-b1-r6.out.txt`).
- `cal-haiku-read-b1.mjs` (`cal-haiku-read-b1.out.txt`): `CAL PASSED (68 ok)`; 11 mutants (per-item dedupe restored, errored excluded from the dedupe, malformed left out of E/D, gap bound removed, last dispatch for in-app, on_topic ignored, non-blank line count, before/after-hour rules, error and skip branches) each move their count; zero fetch attempts in the process and its children.

## New sha256 of every changed file (round 1)
| file | sha256 |
|---|---|
| smoke\gen-launchers-b1.mjs | 9b5b03e16eb5bdbecdaf1d8dbd5ce52e9fe2ace8c6f39cfdd5a83078be6eb5b5 |
| flight\launch-b1-flight.cmd | 74721af1f41a49cc1b2e95e9094ed6e5f7b88fc6bc3ed7a615b8a4bdd27985d9 |
| flight\launch-b1-flight-dry.cmd (unchanged) | 668752191bd0cf06b9d6f5598ee6c6c035a5e5526a6a6a2634e1e818dbb52850 |
| smoke\launch-b1-smoke.cmd | d63de31a9baeadf1f9aeaa31941393ccd848192cf9a4eda6b64a96a9dff18e74 |
| smoke\launch-b1-smoke-dry.cmd (unchanged) | 31e4afad42c4e8887ed299b045611cec6aeffbf8881fa2b359d359a6963ce1cd |
| smoke\guard-b1.mjs | e4f4b23cda0f27bae142b8b0a1b71f2afa532360219a745a580eca569b2dff39 |
| smoke\guard-b1-cal.mjs | ef7c3dbfd55c15082a564e539a731e60a7ca9b045dec9db4b1f245152cafb82b |
| smoke\haiku-rows-b1.mjs | 5a1fcf4c63db44ac3fea0a53e1b22b33f7c63006f06205a26725a059f7ef94f1 |
| flight\grade\score-b1.mjs | bbea346748d4547782e58c4a375761db515633c228059f6bff5dd61ef912f8c5 |
| flight\grade\launch-grader-b1.mjs | 6033f0b2c299a2e2a1e54f50305abc7738b429288c93b6d0e6dc1e7b0dbc9d9c |
| flight\grade\cal-score-b1.mjs | 668c366e7a283f328212dcdde0b0e54a28d06f572b2bb06dff6beb87940adc9e |
| flight\grade\mutants-score-b1-r6.mjs | 32641ce64ec290caf47e1148d01d2b2bfd9394f768dcc0f7bd51cef549e3e032 |
| flight\grade\haiku-read-b1.mjs | da7f96b4de01d4972b44bb8b716286b10b850898d7461fa3a36e049aac253192 |
| flight\grade\cal-haiku-read-b1.mjs | 2a197715e26c103b54677df0a46c5d57b86e4c235c4b4daebd0842b01b69d2d3 |
| haiku-shadow\gen-cal\cal-shadow-moves.mjs | 0ff8de1004917b78dd1f840a56dff323f817568287d33450a287a59b4a16cf01 |

(`mutants-score-b1-r4.mjs` and `guard-b1-cal.txt` are unchanged in this round.)

## Open concerns
1. The full cal's orphan-tail case kills every `tail.exe` on the host (existing behaviour); here it ended a leftover watcher. Run it only when no session of yours needs a tail.
2. I4 stays a procedure: a re-arm T still needs the two tool edits plus the cal's SIT (backup name per CHECK2 N4: `*.pre-r6-T1800.bak`).
3. hs3 does not see a stored Claude key; only the reader's STORED-KEY line does, after the hour.
4. Not exercised live: the launcher move blocks inside a real flight, the whole shadow write path (the O3 smoke does that), the reader on real r6 data, and `--verdicts` against a real grader file.
5. In-app counting in `--verdicts` uses the score's `joinInapp` and the first in-hour dispatch; an item whose pair has a join defect counts as neither acceptable nor wrong (as CHECK2 says).
