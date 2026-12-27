P5r CALIBRATED; STOP (A+ is dropped)

Rule applied exactly (rev10 section 6, "P5r" verdict rule): lower-reading blocked Live answers > 2 per hour in live40 OR st25 -> A+ is dropped. Both groups exceed it (live40 2.38/h, st25 4.57/h). One round, no re-run, no other reading or variant substituted. Per the rule: no P1 re-run, no P0 run, no Live call, no build; report to the user.

## Headline (registered reading: (a) meeting-first + (b) answered; drill-direct blocks excluded, appended included, per hour on the same M as P5)
| | blocked Live answers lower (certain) | upper (possible) | hours M | per hour lower / upper | STOP |
|---|---|---|---|---|---|
| live40 (9 runs) | 7 | 35 | 2.94 | 2.38 / 11.91 | STOP |
| st25 (3 runs) | 3 | 3 | 0.66 | 4.57 / 4.57 | STOP |
| all 12 | **10** | 38 | 3.59 | 2.79 / 10.58 | |

- P5 for comparison (not the P5r reading): live40 15 / 43 (5.11 / 14.64 per h), st25 5 / 5 (7.61 / 7.61), total 20 / 48.
- Out of 489 dispatched turns, 175 were logged Live-shown (row 5). 10 of those are blocked in the lower reading, 38 in the upper. Blocked dispatched turns of any row: lower 82, upper 182.
- Drill-direct blocks excluded from the count: 0 (the only drill-only block is a row-3 turn). Late supersedes 0. `prev-undispatched-late` lower bound 4 (not visible: 175 row-5 turns). Longest cascade: lower 3, upper 25.
- Size of the miss: at M = 2.94 h the limit of 2/h allows at most 5 live40 answers (5.88); the count is 7. st25: M = 0.66 h allows 1 (1.31); the count is 3.

## Where the lower-reading blocked Live answers come from (first-match event, rows logged 5)
| group | prev-undispatched | prev-unshown | all other events |
|---|---|---|---|
| live40 | 0 | 7 | 0 |
| st25 | 2 | 1 | 0 |
- Upper reading: live40 35 (all `prev-unshown`), st25 3 (2 `prev-undispatched`, 1 `prev-unshown`).
- Per run and per event tables: `tables.md`; per-turn first events: `results.json`.

## What (a) and (b) each remove (report-only variants, never deciding)
| variant | live40 lo / up | live40 per h lo | st25 lo / up | st25 per h lo | total lo |
|---|---|---|---|---|---|
| neither (P5 reading; reproduces P5 exactly) | 15 / 43 | 5.11 | 5 / 5 | 7.61 | 20 |
| (a) only | 7 / 35 | 2.38 | 3 / 3 | 4.57 | 10 |
| (b) only | 15 / 43 | 5.11 | 5 / 5 | 7.61 | 20 |
| (a) + (b), registered | 7 / 35 | 2.38 | 3 / 3 | 4.57 | 10 |
- (a) removes all 10 (8 live40 + 2 st25 first dispatches of a run, all logged row 5). (b) removes 0 blocked Live answers in either reading and 2 blocked turns (any row; lower 106 -> 104 with (b) alone, 84 -> 82 on top of (a)).
- Why (b) is nearly inert on these runs (`evidence-5-diag-b.txt`): of the 132 decision lines at rows 2/4 with a non-"hard" route, 78 have 1 word, 50 have 8 or more, and only 4 have 2-7 words. The turns that block through `prev-unshown` in the lower reading are 8+-word answers (or simulated row-6 parents logged at row 5 with 8+ words) that were not shown, so the threshold cannot exempt them.
- The 8 dup lines in the 12 runs all carry the id of the dispatch before them (none of t, none of another turn), so the P5 counter's dup handling (P*'s dups only) loses nothing on these data.

## Calibration (each held before any count was read; order as registered)
1. `evidence-0-expectations.txt`: every changed expectation old -> new and every new case (A1-A6, B1-B5, rev10's B3 (i)/(ii), plus C1-C5 for the (b) readings the registration states without naming a case), written BEFORE `counter.mjs` existed (folder then held only `fixtures.mjs`, `stub.mjs` and that file).
2. `evidence-1-stub.txt`: suite (46 cases: 28 amended P5 cases, A2-A6 incl. A3b/A6b, B1-B5, C1-C4, 3 REAL) against the stub: 0 passed, 46 failed.
3. `evidence-2-counter.txt`: same suite against the amended `counter.mjs`: 46 passed, 0 failed. (`evidence-2b-...`: against P5's unamended counter, 5 passed, 41 failed, so the suite discriminates the amendments.)
4. `evidence-3-mutations.txt`: 24 mutants, all killed (>= 1 failing case each): P5's 8 one-rule mutants (drop-prev-missing retired per rev10); (a) dropped; meeting-first = first dispatch of the log; meeting-first also skips `prev-undispatched` / `prev-undispatched-late` / `stray-output` (3 mutants); exemption also on the meeting's second dispatch; window lower bound dropped; no error without a meeting line; threshold 7; threshold 9; (b) on P*'s dup lines; (b) on `prev-undispatched` and `stray-output`; P5's >= 2 lower rule kept; upper also requires >= 8; simulated row-5 parent always answered; row-3 parent can be answered.
5. REAL checks inside the suite: the known appended turn (10-26 05-22, turn 22) blocks its next dispatched turn; REV3-RECHECK's recorded counts (8 dup lines, 0 before q_at, 4 negative live_first_ms, all rows 2-4) reproduced; structure of the 12 runs: exactly 1 `[Main] Starting Meeting...` before the first dispatch, `session connect` minus `session reconnect attempt` = 1, in every run.
6. The neither-amendment variant (`noA`, `noB`) of the new counter reproduces P5's counts exactly (live40 15 / 43, st25 5 / 5, total 20 / 48), which shows that the copy changed nothing except the two amendments.

## P0 GO clause (computed with `P0/gain.mjs` over `P0/LABELS.json` + `P0/KEY.json`; read-only)
- labelled 74, keyed 74; EASY 47, of which already Live-shown 5; **gainable = 42**. HARD labelled with a Live-shown parent: 1.
- GO iff gainable >= 12 AND gainable / 2 > P5r's lower-reading blocked-Live count on the same runs. 42 >= 12 holds; 42 / 2 = 21 > 10 holds. **The clause would be met (GO) numerically.** It is moot: P5r's STOP drops A+ before P0 is to be run (rule: "no P0"). P5's 20 would also have passed it (21 > 20).

## Interpretations and choices (P5's interpretations 1-17 apply unchanged)
- Meeting start = the `[Main] Starting Meeting...` log line (ISO clock); a dispatch is meeting-first when it is the first dispatch line after such a line in file order. Its events: `prev-undispatched-late` (P5's condition), a spoken `unpaired` line with its time in (meeting start, t.at] (no gap test; both readings), a spoken `dup` line whose id is not t's in that window (`stray-output`); nothing else (no `prev-pending`, no `router-change`). The meeting-first turn's own state feeds its successor as in P5.
- (b): the decider of P* / of a simulated row-6 parent: row 3 or `route=hard` never; logged row 5 -> `live_words >= 8` in both readings, else neither; rows 1, 2, 4 -> `>= 8` both readings, `1..7` upper only. P*'s dup lines and all `unpaired` / `stray` lines keep `live_words > 0 and route != hard`.
- Spoken unpaired lines still pass through P5's strict / conservative gap assignment unchanged (the amendment list allowed no other change), including lines that now also sit in a meeting-first window.
- An offline `Starting Meeting` time is the log timestamp of the line (second-level clock shared with the dispatch lines, as P5's interpretation 17).

## Not covered
- Offline only: no replay through the built arbiter (`sim-f`), no `openedAt` (W is the dispatch-time proxy, as in P5), RT start times unknown (only the end).
- The 3-word `route=invalid` unpaired lines of st25 still count as spoken (P5's interpretation 6); st25's two `prev-undispatched` blocks depend on that choice. Not varied here (sensitivity is not asked for by the registration, and the verdict rule forbids substituting a variant).
- The 12 runs hold one meeting each: the second-meeting path of (a) and the Live-mode off->on restart are exercised by synthetic cases only (A2).
- Nothing was run against a model, the app was not started, no repo file or git state was touched. Log text was not copied anywhere; all outputs are counts and ids.

## Files (folder `followup-live/P5r/`)
`counter.mjs`, `fixtures.mjs`, `test.mjs`, `stub.mjs`, `mutate.mjs`, `run.mjs`, `diag-b.mjs`, `evidence-0-expectations.txt`, `evidence-1-stub.txt`, `evidence-2-counter.txt`, `evidence-2b-unamended-P5-counter.txt`, `evidence-3-mutations.txt`, `evidence-4-run-output.txt`, `evidence-5-diag-b.txt`, `tables.md`, `results.json`, this file.
