# Task 2 report: flight tooling for the Haiku shadow (flight r6)

Status: DONE_WITH_CONCERNS. Written 2026-11-03. No git was run by me, no MAIN file edited, no app run, no scheduled task, no subagent. The only network call was guard row hs3's final live status check (HTTP 200, status only). Every other run was under the no-network preload (`flight-eq\A8\cal-mut\nonet.mjs`).

Root: `L = C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\bundle-1` (smoke\ and flight\grade\). Backups are `<name>.pre-r6.bak` beside each changed file.

## A. gen-launchers-b1.mjs and the four launchers
- Default `--commit` is now `c8cf7c1baeb9e4490621014cee60f249b35ddc16`.
- Every launcher sets `set NATIVELY_HAIKU_SHADOW=1` (among the run's own names).
- Flight and smoke (real) launchers, before the run (after the guard, before the observer starts): a `haiku-shadow.jsonl` in the MAIN root is moved to `electron\test\golden\interview60.runs\haiku-shadow.before-<kind>.jsonl` (`move /y`), one log line written. If the file is still there afterwards the launcher refuses with a NEW exit code 14 (documented in the launcher's exit-code comment). After `app:stop`: the file is moved to `...\runs\b1-<kind>.haiku-shadow.jsonl` and `=== HAIKU SHADOW file lines N in <file> ===` is logged (N from `%SystemRoot%\System32\find.exe /c /v ""`), else `=== HAIKU SHADOW no shadow file ===`. A flag (`HAIKU_HAS`) keeps an older target file from being reported as this run's. Dry twins only set the env.
- Reproduction check: the OLD generator with the old commit, `--turn-revive 1 --waive-updates`, reproduces all four current launchers byte for byte (so those are the flags they were made with). The new launchers were then made with the same flags and the new default commit.
- Moves calibrated by running the lines extracted from the generated .cmd under cmd.exe in temp folders (`haiku-shadow\gen-cal\cal-shadow-moves.mjs`, flight and smoke): A stale-before + new-after, B new-after only, C nothing, D older target and no new file ("no shadow file"), E no runs folder (exit 14, stale file stays), F mutant without the HAIKU_HAS guards (reports the older file's 3 lines as this run: caught). SHADOW MOVES PASSED both kinds.

| file | before sha256 | after sha256 |
|---|---|---|
| smoke\gen-launchers-b1.mjs | 8b6a3f7a1a4a34651700f91273019c0609d0d08f3be832d43b57a90ba5b82a09 | 01926b2e496d9a7f0e2b6dc45016a16e1321fce40caed840c940c6a0678ca22b |
| flight\launch-b1-flight.cmd | abc3643b321a2432ccb2ef3c3f8b7e13720035b8b7bd1a93f4673c4649532d8a | ba6d4398168e40c6ddd032384dee4844bfcd68beeb6ef9498cfa42d5e11b8c59 |
| flight\launch-b1-flight-dry.cmd | e5ac872af2e9734e8254bb1b1ebea5ce9e418735ccf57b887680b00a560230d1 | 668752191bd0cf06b9d6f5598ee6c6c035a5e5526a6a6a2634e1e818dbb52850 |
| smoke\launch-b1-smoke.cmd | c72f2be7ee88a125852b2a43e56d4a2284220d3184e9b0375e2842fa5e0c03a8 | 4c451b0906a650916e296b1ff4ddf33a4b94ba4b222ba59e101619bd81ef489a |
| smoke\launch-b1-smoke-dry.cmd | 3c0b3d7010aed2786b163f5a623c03cc38dea944bf17bd5c3f0541647a4b39bc | 31e4afad42c4e8887ed299b045611cec6aeffbf8881fa2b359d359a6963ce1cd |

(The generator read each .cmd back: ASCII, CRLF count = line count, no parenthesis inside an if-block echo.) The first line of each launcher's own `certutil` sha in the log will equal the after-shas above.

## B. guard-b1.mjs (new rows) and its calibration
- New small module `smoke\haiku-rows-b1.mjs` (pure functions) plus calibration-only helper `smoke\stub-fetch-b1-cal.mjs`. Guard rows, placed right after the `tr` row and before the git rows (so the calibration reaches them without git):
  - `hs1`: `NATIVELY_HAIKU_SHADOW` exactly `1` (all kinds).
  - `hs2`: `<MAIN>\dist-electron\electron\llm\haikuShadow.js` exists and contains `claude-haiku-5-5`; `dist-electron\electron\LLMHelper.js` contains `haikuShadow`.
  - `hs3`: `<MAIN>\.env` read in-process; exactly one `CLAUDE_API_KEY=` line, refuse if missing, duplicated, empty or if any other name equals it case-insensitively; ONE POST to `https://api.anthropic.com/v1/messages` (model `claude-haiku-5-5`, `max_tokens` 16, prompt "Hello", `x-api-key`, `anthropic-version: 2023-06-01`, 30 s timeout); HTTP 200 required; only the status is printed; the key is never in a message. The `GUARD OK` line now reports the three.
- New guard options (never passed by a launcher): `--env-file`, `--haiku-dist-root` (calibration seams, like `--settings`), and `--only-haiku-key` (hs3 alone, prints `HAIKU KEY: HTTP <n>`).
- Calibration: `guard-b1-cal.mjs` now refuses without the nonet preload, gives every guard child the preload plus a stub fetch, a fake .env and a fixture dist (so the older cases stay no-network too), and has a `--haiku-only` mode (children run with git removed from PATH). Command (from MAIN): `node --import file:///.../flight-eq/A8/cal-mut/nonet.mjs smoke\guard-b1-cal.mjs --haiku-only --out smoke\guard-b1-cal.haiku-r6.out.txt`. Result: CALIBRATION PASSED, 31 ok lines, 0 BAD. Broken once each and refused with the right tag: flag unset (hs1), flag `true` (hs1), flag ` 1` (direct), haikuShadow.js missing (hs2), no model string (direct), LLMHelper.js without the reference (hs2), key line missing (hs3, 0 requests), lookalike name (hs3, 0 requests), duplicate and empty (direct, 0 requests, key never in the message), stubbed HTTP 529 and 401 (hs3, exactly 1 request each), no stub (the blocked fetch fails closed: 1 blocked attempt, the one expected). Happy path on both kinds: passes hs1-hs3 and stops at the next row (`b1`, the stale dist), exactly 1 stub request whose shape was checked (POST, url, model, max_tokens 16, one-word prompt, key equal to the fake value, version header, abort signal). `--only-haiku-key` stub 200 prints `HAIKU KEY: HTTP 200` exit 0; stub 503 refuses. Totals: zero real fetch attempts outside the one deliberate case; the cal process itself 0.
- Cal-of-the-cal: with `if (status !== 200) fail(` mutated to `if (false) fail(` the cal went CALIBRATION FAILED (3 BAD: 529, 401, `--only` 503); the guard was restored (sha below equals the pre-mutation copy).
- Live: `node smoke\guard-b1.mjs --kind flight --only-haiku-key` from MAIN: `HAIKU KEY: HTTP 200`, exit 0.

| file | before sha256 | after sha256 |
|---|---|---|
| smoke\guard-b1.mjs | 59f538735f3d95e4da090d351121bae5809c441c3bb72075ef33a5d5c2e360b8 | c22229f693558e060ac342d0bae2aea56ecd705095815f3e62d0ce72a1125646 |
| smoke\guard-b1-cal.mjs | 15d9162a82f01d8c4392cec08b89c142c4461a9600c983ea50374c7b3e322d2a | 60e131731ed5b37cb1a50fb4ffb265f5deb4c8aba8d9198c4062bc777af08e15 |
| smoke\guard-b1-cal.txt (note appended) | ae9fe53e61f01b7c8733e24c989d0107bef26785745472ac34c970e848ebee29 | 5262d4f9e20268103f3e1f34c6708577612f962354e46585af014aaeb7b7ad62 |
| smoke\haiku-rows-b1.mjs (new) | - | bf6ea9136ae9605b824012e076d0099ee2b167efb89f6eba9d7a513641aee104 |
| smoke\stub-fetch-b1-cal.mjs (new) | - | a257109d486941272a37530abdec3de3c86cac23689a4b7f33a908494deb25fd |

## C. score-b1.mjs, launch-grader-b1.mjs, cal and mutants for `--label b1-final-r6`
- Both tools accept `b1-final-r6`; the r4 rule set (G1 pins, G2 fixed deadline, G3 block, G4 folder assertion, G5 revive row, K1 answer-model row with the same two-lite list) is selected by `IS_R4` (now true for r4 and r6) and `R4` carries r6's own values: commit `c8cf7c1baeb9e4490621014cee60f249b35ddc16`, T `2026-11-03 16:00`, day `2026-11-03`, deadline `2026-11-04T20:59:00Z` (AMENDMENT-r6 4.4). Grade dir `flight\grade-r6\` by the existing label rule. Refusal texts say `r6` for r6 (`SITTING`). The shadow writes no answer-source / won-by line, so the K1 row needed no change.
- G1 re-pin by the r4 method: r6 uses the SAME pins as r4; verified on disk before relying on them: `check-smoke-cues.mjs` 4e741581...12c5 and `read-smoke-b1.mjs` 569df7a8...0f0d (both match), `gate-heard.mjs` unchanged (1a604cd2).
- `--label b1-final-r5` stays refused (r5 never flew). The label list text in both tools names r6.
- `cal-score-b1.mjs` gained `--label b1-final-r6` (same r4 cases on r6's commit/T/day/deadline/clock, shifted +1 day). The r4 mutant suite was copied to `mutants-score-b1-r6.mjs` (every cal run passes `--label b1-final-r6`; S04 and S26/L10 re-aimed; S27-S31, L11-L13 break the r6-only constants once each).
- Results (all under nonet, fixture `C:\Users\sotka\natively-fixtures\b1score-cal`):
  - r4 label, new tools: `CAL PASSED: 141 checks, 0 bad` (same as the pre-change baseline). Output `cal-score-b1.r4.after-r6.out.txt`.
  - r6 label: `CAL PASSED: 141 checks, 0 bad`; with the OLD tools the same r6 cal fails 140 of 141 (the cal discriminates). Output `cal-score-b1.r6.out.txt`.
  - Old labels b1-final, r2, r3: cal output with old tools vs new tools is byte-identical (`haiku-shadow\gen-cal\cal-old-labels.mjs`; their pre-existing 93/95/95 bad are the known on-disk-pin refusals of the cal header, unchanged). r4 differs in exactly one case, the unknown-label message text (now lists r6): the regex was updated in the cal.
  - r4 mutant suite (unchanged file): `MUTANTS: 36 mutations, 0 survived, 0 bad controls; no-network preload: 993 processes, 0 fetch attempts` (`mutants-score-b1-r4.after-r6.out.txt`).
  - r6 mutant suite: `MUTANTS: 44 mutations, 0 survived, 0 bad controls; no-network preload: 1181 processes, 0 fetch attempts` (`mutants-score-b1-r6.out.txt`).
  - Read-only dry checks with the real tools and the r4 folder: `score-b1.mjs --label b1-final-r6 ...` and `launch-grader-b1.mjs --plan --label b1-final-r6 ...` both stop at `the launcher log holds 0 start lines for r6 (commit c8cf7c1b T 2026-11-03 16:00); exactly 1 is needed` (no r6 block exists yet); `--label b1-final-r5` is refused.
- Diffs: `score-b1.r6.diff.txt`, `launch-grader-b1.r6.diff.txt`, `cal-score-b1.r6.diff.txt` (all in `flight\grade\`).

| file | before sha256 | after sha256 |
|---|---|---|
| flight\grade\score-b1.mjs | b2e1d45b1b40be1bf6ccaac694069c4959de7838b45f53cd3d5643ba345c14b5 | 6ab26e89294a12f46669b6fe0cd0a27b88132b82a0e2a4e2c43d2dd7c481050e |
| flight\grade\launch-grader-b1.mjs | cc52869f7178b2acea1016b34dfed35eb62c602b40611d9363a0c15247ff206e | da91767ad77a9b4cc36544f5a632b2877e32cdeebecb9432fd76f0e9788738c8 |
| flight\grade\cal-score-b1.mjs | 34c56ad70bca3c4ae845c332d7d28330625e467122299128b7958faf5ddbb7e9 | 49e194ea4e2aba6813992b70797a94ebf819b252f91021bfd18b80a5ed03dea2 |
| flight\grade\mutants-score-b1-r6.mjs (new) | - | 03736a16adedbec016d9f60936a9105edb17c9be5f1a2384f7236eba7d6f10de |

Note: the launcher sha pinned inside grading records is `launch-grader-b1.mjs`'s own sha12 (`da91767ad77a`), so any r6 grading record carries the new one. The r4-era `launches.jsonl` records are not touched.

## D. flight\grade\haiku-read-b1.mjs (new, descriptive)
- `node haiku-read-b1.mjs --run <run folder> --shadow <b1-flight.haiku-shadow.jsonl> --out <dir> [--root <MAIN>] [--expect-lines <n>]`. It imports `parseLog` from score-b1.mjs for the in-app decisions (play-window item, `shadow=` first-token ms, shown); the window rule (`startedMs + 1150 + startSec*1000`, an item owns up to the next start, the last up to `timeline.endedMs`) is COPIED because `itemAt`/`OFFSET_MS` are not exported, and the cal checks it against `parseLog` at five boundary instants. Records before the hour or after `endedMs` are counted as outside every window; non-JSON lines, records without a usable `startedAt`, skips (count), errors (count + messages) are all counted. Dedupe per item on `promptSha`, earliest kept; the earliest kept record is the one compared. Text goes through MAIN's built chain exactly as `haiku-spike.mjs` (stripCueBlock, filterCodeFences, filterVerbalLines, stripSuggestionBlock, stripSpokenNotation). Writes `<out>\interview60.answers.haiku55-shadow.json` (id, q, level, topic, model `haiku55-shadow`, spoken, offers, cues, words, ttft, total, finish, token fields) and `<out>\haiku-read-b1.out.txt`. The table prints ids and numbers only: record/window/skip/error/dedupe counts, n in-app / n Haiku / n both, Haiku vs in-app first-token p50/p90 on the same questions (also split by in-app shown=pipeline/live and a per-item difference median), Haiku total p50/p90, word medians, cache hits / n and writers, tokens and $ at list (kept calls, and every non-error record = what the hour cost), stop reasons. p50 = the score's median, p90 = the score's nearest rank. `--expect-lines` refuses when the launcher-logged count differs (AMENDMENT-r6 4.1); an empty file refuses; an error share above 20% is flagged as UNUSABLE per 5.4.
- Calibration `flight\grade\cal-haiku-read-b1.mjs` (synthetic fixture built in a temp dir, under nonet, output `cal-haiku-read-b1.out.txt`): CAL PASSED, 30 ok. Covers: one record in a window (I01), one before the hour and one after (counted 1/1), a duplicate promptSha (deduped 1, the earliest kept: ttft 2000 not 1), an images skip, an error record (message listed), a non-JSON line, the filter chain (fence and offers block removed), table sums/$/latency/word medians against hand computations, --expect-lines mismatch and empty file refusing, the CLI (exit 0 / 2), the window rule vs `parseLog`, and `interview60.judge.mjs <run> --answers <file> --export` accepting the file (3 answers). Five mutants of the reader (dedupe removed, before-the-hour rule removed, error branch removed, skip branch removed, after-the-hour rule removed) each change the count they own (dedupe 1 to 0 as the brief asked). Zero fetch attempts.
- sha256: haiku-read-b1.mjs `5b7c1eaddc0ff2bd0faf84313b590f4b8456496242aa090bcd641d201f570d5b`; cal-haiku-read-b1.mjs `c69abe65714e9f2d3ad927f6db0570d7d69f061355c4636b45a3f92a01b69bb0`.

## E. Not touched
AMENDMENT-r6, AMENDMENT-r5 and every registration file, MAIN, `.env`, the app, any scheduled task, `night-gates-waive-updates.ps1`.

## Files changed or created
Changed: smoke\gen-launchers-b1.mjs, the four launchers, smoke\guard-b1.mjs, smoke\guard-b1-cal.mjs, smoke\guard-b1-cal.txt, flight\grade\score-b1.mjs, launch-grader-b1.mjs, cal-score-b1.mjs.
New: smoke\haiku-rows-b1.mjs, smoke\stub-fetch-b1-cal.mjs, smoke\guard-b1-cal.haiku-r6.out.txt, flight\grade\haiku-read-b1.mjs, cal-haiku-read-b1.mjs (+ .out.txt), mutants-score-b1-r6.mjs (+ out), the r6 cal/mutant outputs and diffs, `haiku-shadow\gen-cal\` (cal-shadow-moves.mjs, cal-old-labels.mjs, cal-note.txt, old/ and new/ generator fixtures), and the `*.pre-r6.bak` backups.

## Open concerns
1. MAIN's dist is stale: `dist-electron\electron\llm\haikuShadow.js` does not exist and `LLMHelper.js` predates its source, so guard hs2 (and the older stale-dist row `b1`) will refuse until the dist is rebuilt from c8cf7c1b. A real/dry guard run before that rebuild fails by design.
2. The full older-row guard calibration (rows 10b and others that use the guard's repository queries) was NOT re-run: you said not to run git and the cal's old cases invoke it. Only the Haiku rows were calibrated end to end (`--haiku-only`). The old cal now stubs hs1-hs3 for its cases and needs the preload; the controller should run it once on a rebuilt tree.
3. r6's T (`2026-11-03 16:00`) is a constant in both tools. A rule-1 re-arm writes a block with another T; the tools must then be edited (one value in two files plus the cal's SIT), or the amendment's "reads that T instead" is not met by the code.
4. hs3 sits before the clock/git rows and runs in every guard call, including the dry twin and any retry: one 16-token paid request each time. A non-200 (including an overload 529) makes the guard refuse and blocks the Gemini flight (AMENDMENT-r6 O1).
5. The launcher moves rely on the app writing `haiku-shadow.jsonl` in its cwd; `run.mjs` starts the app with `cwd: PROJ` (MAIN), which I checked in source, not live. If the file lands elsewhere the launcher logs "no shadow file".
6. In-app first token in the reader is the decision line's `shadow=` field (bar 3's quantity). For turns shown by Live that is the pipeline's first token, not the Live first-audio (`live_first_ms`); the shown split is printed to show this.
7. Case names inside the cal still say "r4" when run with `--label b1-final-r6` (the assertions use r6 values).
8. The launcher count line uses `find.exe`; if it cannot be read it logs `lines unreadable` rather than failing.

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

---

# Fix round 3 (commit re-pin c8cf7c1b to b3cd1b9f)

Status: DONE. Only the build commit changed: `c8cf7c1baeb9e4490621014cee60f249b35ddc16` to `b3cd1b9fcdc9415bffc5b8879626d22da279206a`; T stays 2026-11-04 10:30. Backups `*.pre-r6-B3.bak` for the generator, the four launchers and the four grade files; diffs in `haiku-shadow\B3-commit-repin.diff.txt` (each launcher differs by exactly its commit line). No git, no MAIN write, no app run, no full guard cal, no network (nonet preload), no key printed.

## Changes
- `smoke\gen-launchers-b1.mjs`: default `--commit` is `b3cd1b9f...`; launchers regenerated with `--turn-revive 1 --waive-updates` (the generator read the bytes back; 171/120/160/121 lines, CR count = lines).
- `score-b1.mjs`, `launch-grader-b1.mjs` (also the comment `(b3cd1b9f / 2026-11-04 10:30)`), `cal-score-b1.mjs` (SIT r6), `mutants-score-b1-r6.mjs` (S27 and L11 keep r4's commit as the mutation target): r6's commit only. The r4 values are untouched; the r4 cal output is byte-identical to the previous round's.

## Other `c8cf7c1b` pins (grep over bundle-1 and haiku-shadow, backups excluded)
- Changed: the five tool files above, the four launchers (via the generator).
- Left as history: all `AMENDMENT-r6*` and `CHECK*` files (the controller's), `task1/2/3` reports and reviews, `BRIEF-task*`, round-0/1/2 diff and out files, `gen-cal\new\` fixtures and `edit-t1104.mjs` (earlier fixtures and records), `land-haiku-shadow.sh`, `land-haiku-shadow-key.sh` and `live-probe.cjs` (the landing scripts and probe for the earlier build, not r6 tooling pins).

## Results (tails)
- r6 cal `CAL PASSED: 142 checks, 0 bad`; r4 cal `CAL PASSED: 142 checks, 0 bad`, identical to the previous r4 output (`cal-score-b1.r6.B3.out.txt`, `cal-score-b1.r4.B3.out.txt`).
- Mutants: r4 `MUTANTS: 36 mutations, 0 survived, 0 bad controls; no-network preload: 993 processes, 0 fetch attempts`; r6 `MUTANTS: 45 mutations, 0 survived, 0 bad controls; no-network preload: 1189 processes, 0 fetch attempts`.
- Reader cal `CAL PASSED (68 ok)`. Launcher-moves cal on the new launchers: `SHADOW MOVES PASSED` (flight and smoke, 16 ok).
- Dry run: `REFUSED: the launcher log holds 0 start lines for r6 (commit b3cd1b9f T 2026-11-04 10:30); exactly 1 is needed`.

## New sha256
| file | sha256 |
|---|---|
| smoke\gen-launchers-b1.mjs | 75f11b55fa1c8a390218dd41634419475696d0835570241fa1694e6e1df6c26d |
| flight\launch-b1-flight.cmd | 84b08c69994e1de033c05cf9ff1dc8c5ea160578c279ddc58a39f4e7fc3cfd36 |
| flight\launch-b1-flight-dry.cmd | 35519ae7260a9b784985185ae7769b896d540b029ca77e0d2ef6c8d3e2a8b35a |
| smoke\launch-b1-smoke.cmd | 9c3633bad9f14848ca7c208098107aed465b6e06b83f209a7e792dfc9ee43c11 |
| smoke\launch-b1-smoke-dry.cmd | cf4587763bffeb1f087e2a4e7b9b55201e6d8f611be78b6c510be646fe5f0a26 |
| flight\grade\score-b1.mjs | 90ba6eb79f63b5e188f202a21f756d2e452222a1ada9a55cae866f0bb8f1b9e9 |
| flight\grade\launch-grader-b1.mjs | 99e3659af609e18dc8dcb818a3e75d0518be949aa2d4228ad41128fa2f7e89e8 |
| flight\grade\cal-score-b1.mjs | f363f51ab1a268adddb09cbf67612f328489aaf9e5fe40e89835044a91a2b966 |
| flight\grade\mutants-score-b1-r6.mjs | 313b3f12690b196336c204dbbda35191af09eef907a5e0a2bd9b8e98fea91707 |

## Concerns
1. The guard pins HEAD through `NATIVELY_FLIGHT_COMMIT` (now `b3cd1b9f`) and `b1-proofs`/hs2 read the dist: both only pass once MAIN is at that commit and the dist is rebuilt; I did not run the guard.
2. Launcher shas changed, so the dry twin's `certutil` line and the arming record need the new values above. The guard's own sha is unchanged this round.
3. The Opus review of the re-pin is still to be done.
