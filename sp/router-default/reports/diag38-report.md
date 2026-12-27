# diag38 report (post-hoc 3.8 Flash diagnostic)

Status: DONE_WITH_CONCERNS. Built, calibrated; no model was called and nothing was committed (LAB files only). Reported-only diagnostic, never a bar.

## Files (LAB = `natively-lab\sp\router-default`)
- `LAB\diag38\DESIGN.md` (written before any grade existed)
- `LAB\diag38\diag38.mjs` (modes `--select <runDir>`, `--plan`, `--run`, `--export`, plus `--read`, see below)
- `LAB\diag38\cal-diag38.mjs`, `cal-diag38.txt` (calibration, 127 checks)
- `LAB\diag38\mutants-diag38.mjs`, `mutants-diag38.txt` (42 mutants)
- `LAB\reports\diag38-report.md` (this file)

## Calibration (synthetic grades and prompts, fake runner, fake roster/judge root; no network)
- `node cal-diag38.mjs`: CAL OK, 127 checks passed, 0 failed.
- `node mutants-diag38.mjs`: 42 of 42 mutants killed. First pass had 3 alive (weakest-ranking max/min with one weak answer per id; acceptable answers hidden by the cap; resume not exercised) plus one key-overwrite mutant alive; each got a new check and all are killed now.
- What the checks cover:
  - Selection order: wrong first by source (in-app and appended pipeline, then Live, then bare), then weakest by grader correctness, ties by roster order; an id wrong in two sources sits under its best source; acceptable and ungraded answers never selected; ids without a captured prompt skipped and replaced by the next.
  - Cap: 14 wrong ids give 10 items; `MAX_ITEMS * 2 = 20`; 11 or 12 items in `selection.json` refused by `--plan` and `--run` before any call; the loop never starts a unit at or above 20 counted requests (day's earlier requests included, cut re-asks counted); an overshoot by a last-request cut re-ask is reported and exits 1.
  - B: built from the roster question (plus parent for a follow-up) with sentinels proving no transcript, PREVIOUS RESPONSES, EARLIER QUESTION or LIVE LISTENER text survives; system, profile, intent block and trailer kept; coding path (`CONVERSATION:`), marker at start, and refusals (two markers, none, no trailer, no label, empty question). The fake runner confirms A calls got the transcript and B calls did not.
  - Blinding: 2 files, the two answers of one id never in the same file, seeded shuffle, keys `q01..`, no arm/roster id in any pairs item, `heard` and `question` identical for both arms, key in `keyhold\` outside `blind\`, no overwrite.
  - Reading table, quota day (07:00 UTC), resume (stored answers cost 0), runner guard, seams inert without `DIAG38_CAL=1`.
- Extra evidence, not a calibration: `buildB` run on all 798 real captured prompts of the 2026-10-06T23-01-59 smoke run: 798 built, 0 refused, system unchanged, 744 had a PREVIOUS block, 186 a LIVE block, 6 an EARLIER block, all removed, trailer and profile kept, exactly the two roster lines present. Nothing printed.

## Design decisions to know
- Reuse: the request path is the sidecar's runner `sp\gemma-answers.mjs` (focused-Flash replay of captured prompts, key read in-process from MAIN's `.env`, `GEMMA_MAX_TRIES=1`, stream-cut re-ask, same filter chain), spawned once per request; guard on its markers as in `flash-h40b-sidecar.mjs`. Scoring facts come from `grade\score-rd.mjs` (`loadReal`, `joinInapp`, `accept`, `isWrong`); the blind builder's `rng`/`shuffle` and the judge's `RUBRIC`/`questionForGrader` are imported, not copied.
- `--read` is an addition beyond the four requested modes: it joins verdicts (`diag38\verdicts\verdicts.diag38-N.json`) to the key and prints the reading table with ids only.
- A "right" = correctness 2 and on_topic 2 on the single grade; "wrong" = anything else (hard 0 marked `(c0)`).
- Export splits answers over 2 files so no grader sees both answers of one question ("one grader per answer").
- The hard stop is on STARTED requests (no start at or above 20, including the day's ledger `answers\usage.json`). The runner's unconditional stream-cut re-ask can make the 20th request cost 2 (21 total, a 429 on the free tier); this is reported as OVERSHOOT and exit 1, not prevented.
- Selection skips S-only (hidden shadow) answers; appended pipeline answers rank with in-app pipeline-shown.

## Assumptions NOT verifiable without a real graded run
1. `--select` runs through `loadReal` (the scorer's loader, reader included). Its only exercise here was the refusal paths (non-registered folder, missing folder). The success path was tested only through `extractAnswers` on a hand-built `real` object shaped from reading `score-rd.mjs`; the real `key`, `blindGrades`, `inapp`, `log.decisions`, `reported` shapes are as I read them, not observed.
2. Bare-arm per-item grades are read directly from `<run>\interview60.judge.pairs.<arm>.json` and `LAB\grade\verdicts\verdicts.<high|low|captured-high>.json`, only when `loadReal().reported[arm]` is non-null (the scorer accepted their provenance). `reported` holds counts only, so this file read is mine.
3. `interview60.prompts.json` is keyed by roster id and holds the LAST dispatch's capture when an id was dispatched more than once; "the exact prompt for that turn" cannot be resolved finer than the id.
4. B's transcript label (`[INTERVIEWER]:`-style) is read from A's own transcript; B's shape (profile CONTEXT kept, transcript replaced by one or two roster lines) is a judgment about "same template, no transcript". The profile CONTEXT is kept in B on purpose; if the controller wants B without it, that is a one-line change.
5. The runner needs `NATIVELY_ROSTER=live40` (supported by `roster.mjs`) and MAIN's `dist-electron` and `.env` key; the real runner was never executed here (fake only).
6. The grader launch for the two pairs files is NOT built: `launch-grader-rd.mjs` refuses any folder not named `<stamp>-router-default-r1`, so the controller needs a thin derived launcher (pinned `claude-opus-5-5`, `--setting-sources project,local`, one grader per file, verdicts to `diag38\verdicts\verdicts.diag38-N.json`) or an explicitly authorized variation of it. `--read` validates the verdicts with the scorer's `verdictProblem` but cannot check grader provenance.
7. The 20/day full-3.8 quota is also spent by other uses of the same key (the flight, probes); the ledger counts only diag38's own requests.

## Addendum: grader launcher `diag38\launch-grader-diag38.mjs`
Derived from `grade\launch-grader-rd.mjs` (read only; its sha12 is still `edfef2aa8a98`, checked by the calibration). The export now writes `diag38\pairs\pairs.diag38-N.json` (was `blind\`); the 127-check calibration and the 42 mutants were re-run after that rename: CAL OK, 42 of 42 killed. This supersedes item 6 above (the launcher is now built).
- Copied from the registered launcher, not imported: the argv form, pin, `--setting-sources project,local`, dispatch substitution, pin match, the gate's transcript re-read and the post-launch checks. Importing it would overwrite the grading-dir environment the shared attempt machinery reads at import. The shared machinery (`followup-turn\R\launch-grader.mjs`, `audit-graders.mjs`, `check-grader-memory.mjs`) and the registered `rd-grader-dispatch.txt` (read-only) are used as they are.
- Accepts only tags `diag38-1..2`, i.e. `LAB\diag38\pairs\pairs.diag38-N.json`; any other file in `pairs\` (a key, say) refuses the folder. One grader per file. The pin must be exactly `claude-opus-5-5`; a real launch without it is refused.
- Probe gate passes on EITHER (a) the registered launcher's three probe records, accepted explicitly because they carry launcher sha12 `edfef2aa8a98` (`ACCEPTED_RD_LAUNCHER`) while `launch-grader-rd.mjs` still has that sha, each re-read from its transcript (memory ABSENT, one Read and one Write, models = pin; cwdprobe-3 is not pin-checked), OR (b) this launcher's own probes, run only on request with the flag `--probe cwdprobe-1|2|3` (same sequence rules). Launch records (`diag38\launches.jsonl`) carry the gate source, pairs sha, verdicts sha, models, tools and memory.
- Post-launch: exit 1 unless exit 0, one slug .jsonl, memory ABSENT, tools within Read/Write/Edit, CLI model and every assistant-message model equal to the pin, verdicts valid on the pairs keys.
- Calibration `cal-launch-grader-diag38.mjs` (stand-in claude binary, PATH stripped, no model): CAL OK, 75 checks, 0 failed. `--mutants`: 22 of 22 caught (the first run had one survivor, a registered-run style tag `blind-1`, now checked). Covers: seam refused without `DIAG38_CAL=1`; refusals (alias, older and suffixed model id, no model id, foreign and out-of-range tags, unknown option, stray file in `pairs\`) with an invocation count of 0; argv, pairs rules and dispatch substitution identical to the registered launcher's (compared in a child process); exactly three permission rules; gate open/shut cases (other sha, memory loaded, extra tool, wrong model in transcript, edited registered launcher); clean launches via the accepted record and via own probes; post-launch cases (CLI model wrong, suffix, transcript model wrong, no model, memory loaded twice, Bash tool, incomplete verdicts, exit 1, rate limit); existing verdicts and reused cwd refused.
- Not exercised: the real `claude` binary (stand-in only), and the accepted record's real transcripts (look-alikes of the same shape were fabricated; the real `grader-cwd.launches.jsonl` was read only to learn the sha and shape).
- `diag38.mjs --read` does not check grader provenance (`launches.jsonl`); the controller checks the launch records.
