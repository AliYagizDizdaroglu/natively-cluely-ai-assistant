# score-b1.mjs: derivation and calibration report

Authority: `PREREGISTER-b1-final.md` (sealed, sha256 `4fa5db4b...`) section 1, 2 (bars 1-6), 3.5, 4; `USER-RULINGS.md` item 9 (branch A: no blind L/S export; slots 6-8 reported only); `USER-CONFIRMATIONS-b1-final.md` (Q1 yes, Q2 no, Q3 no).

- **TARGET** `SP\bundle-1\flight\grade\score-b1.mjs`
- **sha256** `d9c11d920f415fb7038ecb492299f75be97c5ea042cbc00da70298a5ecc599a9` (sha12 `d9c11d920f41`)
- **SOURCE** `SP\router-default\grade\score-rd.mjs` (sha12 `50e0bc95bfb0`, verified)
- Companions in this folder: `cal-score-b1.mjs` + `cal-score-b1.txt` (the suite and its output), `mutants-score-b1.mjs` + `mutants-score-b1.txt`, `score-b1.pre-grades.out.txt`.
- Calibration cases ran in `C:\Users\sotka\AppData\Local\Temp\claude\b1score-cal\` (synthetic run folders only; RUN was never written). No model was called.

## 1. What changed vs SOURCE

Kept from score-rd (copied, not imported): `accept` / `isWrong` / `readGrade` (acceptable = both graders correctness 2 and on_topic 2; wrong = either grader correctness 0), `verdictProblem`, `provenanceProblem` (last launch record clean: exit 0, `slugJsonl` 1, memory ABSENT, model exactly the pin in the CLI and every transcript message, tools within Read/Write/Edit, launcher version, `pairsSha12` and `verdictsSha12` binding), the same-session guard, the run-folder name rule (label `b1-final`), "the scorer runs the reader itself" and `--reader-out` refusal, `joinInapp`, the supersede routine (r1 7.3), `parseReader` (VOID lines, integrity counts, cross-checks of flags against counts), the exit codes (0 scored, 2 refused).

Removed (they belong to r1 only): the blind export, the key and the build record; Quality (L >= S - 1); No-regression on HARD items; r1's Speed (p50 2500), Fallback and Routing bars as gates; the `build-blind-rd.mjs` import.

Added:
- **The verdict order of section 1**: VOID, FAIL, PASS, else INCONCLUSIVE; plus two non-final states the registration implies: PENDING (no gating grades yet) and NOT FINAL (the user's answers not recorded). PENDING and NOT FINAL are never PASS.
- **Bars 1-6** with the registered numbers: acceptable >= 42 of 47 and 0 wrong; FAIL at <= 39; 40-41 INCONCLUSIVE; Live-shown wrong = a pair joined to a `shown=live` turn; text half 0/0/0/0; p50 <= 4100 and p90 <= 5400 on the reader's `SPEED shadow_first_token q_src=all`; bar 5 items answered 47/47, doubles <= 1, nothing shown 0, failed answers 0, silent-listener only with an ear episode (the ear-gap3 method, run inline), router down > 2.0 min = VOID; bar 6 automated half (OBS) and the human half (Q1).
- **Bar 4a** per dispatch: each `[Main] dispatch` is paired with its `[Answer] cue rule:` line and its `[Answer] cues:` line; `skipped` iff `noCue(heard question=)`. **gate-heard.mjs has no run argument** (it loops over a hard-coded run list and writes a json), so it cannot be spawned on RUN. The scorer checks its sha256 (`1a604cd2...`) and then loads the tool's own `DISPATCH`, `readDispatches`, `idsForDispatches`, `wc` and `noCue` source lines out of the file with `new Function`; the gate is the tool's code, not a copy. The tool exists and is the registered file.
- **Bar 4b**: `check-smoke-cues.mjs` v5 is spawned on the folder (must read CLEAN, and must have read THIS folder); plus per answer: no non-empty block on a skipped answer, no empty or missing block on a sent answer, well-formed >= 90%, nothing over 3 lines x 5 words.
- **Bar 4c**: `__CUES__`, `__MORE__`, `[CUES FIRST]` or any `__[A-Z][A-Z0-9_]*__` in the in-app `answer` fields and the Live texts of `router-live.json`.
- **Tool provenance**: reader (`2d17df40226e`), check-smoke-cues (`c4b6a970`), gate-heard (`1a604cd2`), read-smoke-b1 (`a2cb436e`) are each checked by sha256 prefix before use; a missing or different tool refuses the scoring. The S-H and OBS rows come from `read-smoke-b1.mjs`'s own exported `analyze()` (S-SL, S-CUE and the drill rows are not this registration's rows and are ignored; `launcherText` is passed as null so the dist proofs stay a separate VOID line).
- **VOID lines**: dist proofs (the launcher log slice from the last `=== LAUNCHER b1-flight start` must hold `B1 PROOFS: ALL PASSED` twice and no `unchanged ... no` line), session failed before the 10th dispatch and router down > 2.0 min (the reader's VOID CHECK lines), OBS automated failure, "The hour was NOT spent" in the launcher log, `RUN EXIT` not 0, `interview60.flight.done.json` missing, and the user answers (`--q1 --q2 --q3`: Q1 no, Q2 yes-during, Q3 yes-during, any `none`).
- **Per-item reading for bars 1 and 5**: the item of a dispatch is the play-window item (`OFFSET_MS` 1150) of its `q_at`; bar 1 counts the pair of each item's FIRST in-hour dispatch.
- **Deadline** (3.4): later of `finishedAt` + 24 h and 2026-10-12T19:00:00Z (reset + 6 h); a gating grader whose last record ended after it, or an incomplete pair of graders after it, makes INCONCLUSIVE.
- **Reported only, printed, never gating**: bar 7 routing, pipeline-shown-only p50/p90 beside bar 3, the cue sent/skipped split, heard no-cue ids and flips against the roster, acceptable by level and by shown, and the `high` / `low` / `captured-high` arms (one grader each; a provenance problem there is printed as `REPORTED PROBLEM` and gates nothing).
- **Output**: ids, turn numbers, counts and ms only. Verified: 0 of 47 questions and 0 of 46 answers (first 25 characters) appear in the pre-grades output; every calibration case asserts no synthetic question, answer or cue text in stdout.
- **Seams** (`--reader-script`, `--now`, `--runs-dir`) work only with `SCORE_B1_CAL=1`; without it they are refused.

Assumptions made where the registration is silent (stated, not hidden):
1. An in-hour dispatch with no in-app pair, whose item has no other claimed pair, is UNREADABLE for every item, not only HARD ones (b1 bar 1 covers all in-app answers). A double's extra answer (the item has another claimed pair) is ungraded and counts for bar 5 only.
2. The doubles gate reads both the S-H count (dispatches minus 47 + 2 probes) and doubles per item; either over 1 is INCONCLUSIVE.
3. Silent-listener with an "ear episode" is decided by the ear-gap3 method (>= 5 consecutive uncaptioned utterances after the first caption, needs >= 10 captions); ear-gap3.cjs itself is a throwaway over all runs and cannot be run on one folder.
4. Q answers are passed as flags; "Q3 no only scrolled" is passed as `no`, as the confirmations file applies it.

## 2. Calibration (103 checks, 0 bad; full list in `cal-score-b1.txt`)

Every case builds a synthetic run folder (47 invented items I01..I47, invented log lines, stub reader replaying the shape of the real reader's output with numbers patched, real `check-smoke-cues`, real gate code, real `analyze()`), spawns the real scorer CLI, and compares the exit code, the VERDICT token and bar lines. Each case breaks exactly one thing from the all-met baseline.

| group | cases | exit | result |
|--|--|--|--|
| PASS (baseline; acceptable exactly 42; p50 4100 / p90 5400 exactly; 1 double; Q2 yes-before; Q2/Q3 not sure; silent-listener WITH an ear episode; superseded turn with graded replacing text; a reported arm with a wrong answer; a reported arm with memory LOADED; an earlier bad record then a clean one) | 11 | 0 | all pass |
| PENDING / NOT FINAL (no grades; only g1 graded; user answers not recorded) + FAIL on g1 alone | 4 | 0 | all pass; "PENDING" is never "PASS" |
| VOID, one per line: dist proofs once; proof file changed; session failed before the 10th dispatch; router down 3.0 min (and exactly 2.0 min is NOT void); OBS other session; OBS no overlay; OBS no electron sample; hour NOT spent; run exit 1; done.json missing; Q1 no; Q2 yes-during; Q3 yes-during; Q1 unanswered; VOID wins over FAIL | 15 | 0 | all pass |
| FAIL, one per line: wrong pipeline-shown; wrong Live-shown; text half (each of the 4 counts); acceptable 39; on_topic 1 counts as not acceptable; leaked `__CUES__`, `__MORE__`, `[CUES FIRST]`, generic `__X__`; gate mismatch sent-on-short, skipped-on-long, missing rule line | 16 | 0 | all pass |
| INCONCLUSIVE: acceptable 40, 41; p50 4101; p90 5401; 2 doubles (and 2 doubles masked in the S-H count); item never dispatched; empty block on a sent answer; block over 3 lines; over 5 words; non-empty block on a skipped answer; cue-check NOT CLEAN on a stray duplicate line; empty block with the marker but rule sent; silent-listener without an episode; UNREADABLE unclaimed turn; superseded without graded text; an append; integrity (no decision line; capture MISMATCH); nothing shown; a failed answer; session failed after the 10th dispatch; Q1 not sure; grades missing past the deadline (two ways); a grader finished late | 27 | 0 | all pass |
| GRADING (a slot is dropped and listed, never used): **missing pin** (CLI model alias; transcript carries another model; `pinned` false); **memory LOADED**; memory LOADED with a wrong grade in that slot (the wrong grade does NOT produce a FAIL); non-empty memory dir; last record not clean; exit non-zero; tool outside Read/Write/Edit; another launcher version; pairs hash changed; verdicts edited after the launch; same session for both graders; slugJsonl 2 | 14 | 0 | all pass: `GRADING PROBLEM <slot>: ...` printed, bars 1 and 2 UNREADABLE, verdict INCONCLUSIVE, never PASS |
| REFUSED (exit 2): seam flag without `SCORE_B1_CAL`; `--reader-out`; bad `--q1`; no `--run-dir`; folder with `-r2` suffix; smoke folder; folder absent; launcher log absent; unusable reader output; timeline absent; each of check-smoke-cues / gate-heard / read-smoke-b1 missing; each of those three and the reader not the registered file (sha256 prefix) | 17 | 2 | all pass |

**Mutation check** (`mutants-score-b1.txt`): 46 one-place mutants of the scorer (each threshold, each VOID/FAIL line, each provenance check, the verdict order, each bar-5 and 4b condition), the suite run against each: **46 caught, 0 escaped**. A first round escaped 8: 4 were closed by new cases (doubles masked by a missing probe; cue-check CLEAN isolated by a stray cues line; empty block with the expected-empty marker but rule sent), and 4 were removed as redundant, not hidden: "PASS needs Q1 yes" (bar 6 already fails on any Q1 other than yes), "grading problems clean for PASS" (any such problem already drops the slot), "failed answers ignored" (the S-H row carries the same count) and "over 3x5 ignored" (an over-size block is also malformed, so CLEAN fails first). Those four checks are defence in depth that no input can isolate.

## 3. Run on the real RUN (no grades): `score-b1.pre-grades.out.txt`

Run with `--grade-dir` pointing at an EMPTY scratch folder (see the disclosure below), `--q1 yes --q2 no --q3 no`. Verdict line: `VERDICT PENDING (gating grades not yet present)`. Non-grade bars: 3 MET (p50 3363, p90 4509, n 46), 4a MET (48 dispatches, 24 sent / 24 skipped, 0 mismatches), 4b MET (CLEAN, 24/24 well-formed), 4c MET (0 of 65 shown texts), 6 MET; **bar 5 NOT MET: 46 of 47 items answered, RH02 never dispatched** (S-H row: 48 dispatches, 0 unanswered, 0 doubles). So the run cannot be PASS; at best INCONCLUSIVE, and FAIL only if the grades show a wrong answer or acceptable <= 39. Bars 1 and 2 print PENDING.

## 4. Disclosures

- **Grades had already landed** in this grade folder (`launches.jsonl`, `verdicts/verdicts.inapp.g1|g2.json`, written 22:37-22:38) while I was working. I did not launch them. My first smoke run of the (then uncalibrated) scorer, before any calibration, read them once and printed a verdict; it was a debugging run and is not saved or cited here. The saved pre-grades output uses the empty folder so that it is the "no grades" reading you asked for. Running the scorer for real on the real grade folder is a separate call for the controller.
- The registration's "start graders within 2 h of the last section 4 answer" is a process rule and is not scored.

## 5. Not exercised

- **The real reader on a VOID run** (exit 3): the VOID path is exercised only through the stub that replays the real output shape; the real reader's VOID lines were not produced.
- **A real superseded turn, an appended turn, a real double, a real silent-listener failover**: synthetic only (RUN has none of them).
- **A `phase=done` supersede** and the cross-turn text-match refusal of the supersede routine: ported from score-rd, not re-exercised (the cases use `phase=streaming`).
- **Reported arms with a pairs file restricted to the ids the in-app grades missed** (ruling 9): the scorer prints `acceptable x wrong y of n graded` for whatever the pairs file holds and cannot tell a subset from the full file.
- **The user aborting the run** has no file signal; only `RUN EXIT`, the `NOT spent` line and `flight.done.json` stand for it.
- **The exact real deadline arithmetic against a real clock** beyond the two synthetic cases; the `now` seam was used.
- The scorer has not been Opus-reviewed (registration 3.5 requires that before graders launch; the controller schedules it).
