# Re-check of BRIEF-task2-archive.md, Revision 1 (independent, read-only)

Reviewer: Opus, 2026-11-10. Read: BRIEF-task2-review.md, BRIEF-task2-archive.md (rev 1), BRIEF-task2-archive.rev0.md
(diffed), DESIGN-auto-archive.md. Code spot checks at MAIN 8b0831ce (`git rev-parse HEAD` = 8b0831ceca12...).

## Verdict: APPROVE_WITH_FIXES

Every first-review finding is addressed and every controller ruling is now in the body; no body text still states an
overruled behaviour. Three new gaps would make a Sonnet implementer guess or block it test-first (I-A, I-B, I-C); all are
small text fixes. No Blocking finding.

## First-review findings: status

| Finding | Status | Where |
|---|---|---|
| B1 KEEP ruling / "30 s audio" undefined / crash path | Fixed (but see I-A: on the crash and quit path the gate is bypassed by the no-row branch) | D10, D11, R9 step 2, tests 4a-4e |
| B2 Section 7 vs smoke ruling; V14 unmeasurable on a kill | Fixed | D11 checkpoint, `track stats`/`prompt stats` lines, section 7 A + R, V14 from last stats lines, "Not run by the smoke" list |
| I1 Step order, `logs` argument | Fixed | R9 1-8, step 6 `logs` pinned, test 1 asserts md header lines |
| I2 Unbounded padding | Fixed | D13, R4 constants, tests 11-12, RR18 |
| I3 Re-run idempotence | Fixed in requirements; test 13 as written is unsatisfiable (I-C) | D12, R9, test 13 |
| I4 Unknown ids | Fixed | R8 "Unknown ids", test 14 |
| I5 Two meetings | Fixed | test 15 |
| I6 Whole-file diag read | Fixed (bounded by byte offset + window); window end undefined on the crash path (I-B) | F5, R8 `diagOffset`, R9 step 5 |
| I7 Unexercised live paths | Fixed | RR16, section 7 "Not run by the smoke" |
| M1 4 GiB ceiling | Fixed | D2 |
| M2 Rename retries | Fixed | D5, test 12 |
| M3 Stop-path log snapshot | Fixed | RR17, R9 step 4 |
| M4 Row-absent reason | Fixed | R7, D10 |
| M5 pid / worktree commit | Fixed | R8 `readAppCommit` + 5 cases (module location unnamed, Minor m3) |
| M6 Stall distortion | Fixed | RR2 |
| M7 "Processing..." slug | Fixed | D5, test 3 |
| M8 Thread pool | Fixed | RR19 |
| M9 Tautological md test | Fixed | test 1 |

## Rulings in the body

| Ruling | In body |
|---|---|
| KEEP >= 30 s REAL audio, padding excluded, persisted every 60 s | D10, D11, R4 `realSamples`, test 4d (zeros do not count), 4c (checkpoint) |
| No user-driven smoke; periodic `[Archive] track stats` feed the gate | Section 1, section 7 (A + R), D11, V14. Log lines are timestamped by `logToFile` (`main.ts:69` `new Date().toISOString() + ' ' + msg`), so V14's "that line's time" is readable |
| Silence pad capped per write | D13, R4 (`MAX_PAD_SAMPLES_PER_WRITE = 32_000`), tests 7, 11, 12 |
| `*.tmp` then rename, resumable after a kill | D12, R9 header, test 13 |
| Diag slice from a byte offset | R8 `diagOffset`, R9 step 5 |
| Slug from DB title, `interview` while `Processing...` | D5, test 3 |
| Rename retried with backoff | D5, R9 step 8, test 12 |

## Important

### I-A. On the crash and quit path a content-less meeting never reaches the KEEP gate: the no-row branch archives it unconditionally
- Evidence: `autosaveNow()` returns without saving when `transcript.length === 0 && usage.length === 0`
  (`MeetingPersistence.ts:75`), and `saveActiveMeetingOnQuit` uses the same call (`:92`). So a crashed, killed or quit
  meeting with 0 lines and 0 answers has NO DB row, and D10 / R9 step 2 send every `no row` case to "archived anyway with slug
  `no-db-row`", whatever its `realSec`. Only the stop path writes an empty placeholder row (`stopMeeting` `:156`;
  `saveMeeting` has no empty check), so only the stop path ever applies the gate. Consequences: (1) "a long silent meeting
  does not pass" (D10) is false for crash/quit: a user who opens a meeting and quits gets a `no-db-row` folder of zeros
  (up to 115 MB/h per track); (2) test 4c's fixture (`readMeeting` -> ok:true with 0/0 rows, `closed:false`) cannot occur in
  the app, so the checkpointed-`realSec` gate it proves is dead code in production.
- Fix: in D10 / R9 step 2: `reason:'no row'` means 0/0 by construction (autosave saves whenever there is content at a 60 s
  tick), so apply the gate with counts 0/0: `realSec >= 30` or unknown (no checkpoint) -> archive as `no-db-row`; else skip
  (`skipped ... reason=no content (0 transcript lines, 0 answers, <x.x> s real audio)`). `db not open` and
  `start_time not integer` stay "archive anyway" (nothing can be proven). Change test 4c's `readMeeting` to
  `{ok:false, reason:'no row'}`, and add 4f: no row + checkpoint with `realSec` 5 -> skipped, staging deleted. Update RR8
  (a kill in the first 60 s with no checkpoint is the remaining unconditional keep).

### I-B. `durationMs` of an unclosed recording is undefined, but the diag window, the manifest and V12 need it
- Evidence: `recording.json` gets `durationMs` only in `stopped()` (R8). R9 step 5 bounds the slice by
  `startTimeMs + durationMs + DIAG_AFTER_MS`; the manifest has `durationMs`; V5 and V12 use the duration. For the crash,
  kill and quit paths (the only path the smoke exercises) nothing says where it comes from. A wrong choice (e.g. 0, or
  `Date.now()` at sweep) either cuts the slice or reads to EOF of a file that has grown since.
- Fix: one sentence in R9: duration of an unclosed recording = the DB row's `duration_ms` when a row exists, else
  `wavSec * 1000` after step 1 (and the no-row folder's date uses `recording.json.startTimeMs`, which rev 0 said and rev 1
  dropped from R10). Pin it in test 8 (diag fixture with one line inside the derived window and one just past it).
  Related, state it in RR6: on the crash path the window is meeting + 300 s, so a next session started within 5 min
  (the user restarting after a crash; R itself if it starts within 300 s of A's kill) can land in the slice; V12's
  "no line from R's session" holds only if R starts > 5 min after A's kill or R writes no diag line, so say which.

### I-C. Test 13 ("manifest equal except `archivedAt`") cannot pass for kills after step 1 or step 3, and the abort mechanism contradicts R9's catch rule
- Evidence: (1) step 1 repairs the WAV header of a crash recording; a re-run then gets `repaired:false`, so
  `tracks.*.headerRepaired` differs from an uninterrupted run (true) for every k >= 1. (2) Step 3 deletes raw
  `prompts.jsonl`; a re-run that finds only the `.gz` cannot know `prompts.rawBytes`. (3) R9 says each step catches its own
  failure into `failures`; nothing says a throw from `onStep` is NOT caught, so the "test-only abort" may just become a
  failure entry and the job continues. (4) The baseline is unnamed: stop and sweep runs differ in `archivedBy` and in the
  debug log source (`debugLogPath` vs `.1`).
- Fix: define `prompts.rawBytes` as the gunzipped byte count (derivable from the gz alone); persist `headerRepaired` per
  track in `recording.json` at step 1 (OR-ed with what is already there) so a re-run reports the first repair; state that
  an `onStep` throw propagates out of the job (aborts it, staging left as is) and is never recorded as a failure; name the
  baseline: a crash fixture (`closed:false`) archived by an uninterrupted `sweep()` in a fresh instance.

## Minor

- m1. Tests 14 and 15 sit in task 9 but exercise R8 behaviour built in task 8: they will likely pass on first run, breaking
  "watch it fail". Move them to task 8's row (or say "may already pass; break `stopped`'s id check to see 14 fail").
- m2. `quitting(id)` for the OPEN recording has no InterviewArchive test, and R8 does not say whether it unregisters the
  prompt sink and clears the checkpoint interval. Add: quitting(A) -> streams ended, interval cleared, sink null, staging
  kept with `closed:false`; then a new instance's sweep archives it (the quit path is unit-only per RR16).
- m3. `readAppCommit` is said to be called "in main.ts" and tested from a vitest file, but main.ts cannot be imported in a
  test. Name its module (e.g. `electron/archive/appInfo.ts`, together with `distBuiltAt`).
- m4. `archived ... syncMs` = "sum of the job's synchronous slices" is not defined (V14 gates it at <= 500). Say what is
  timed: e.g. `performance.now()` around each step's code between awaits, summed.
- m5. V7 "50 % of the summed speech of the roster played" names no source for the roster's speech seconds; name it (e.g. the
  summed durations of the played clips in the harness report) or drop the 50 % gate in favour of "reported".
- m6. V15 gates detect p50 only and reports TTFT p90 ungated; design point 6 says "no answer-latency regression". The reason
  given (provider-dominated baseline) is sound, but it is a deviation from the user-approved design: the controller
  should record it as a ruling, not leave it in the check table.
- m7. `started()` while a recording is already open (should not happen; `startAutosave` is idempotent, `:35`) is
  unspecified; one line: close nothing, ignore and log FAILED step=start, or treat as rotated. Low risk.

## Hot path, testability, executability
- Hot path: per-chunk work unchanged in kind (resample, zero scan, one write, at most one 64 KB `ZERO` subarray write);
  checkpoint adds 3 console lines/min through the existing sync `logToFile` and one async `recording.json` rewrite;
  `capturePromptLine` adds one `JSON.stringify` per verbal-technical prompt (timed). No new risk.
- Testability: requirements are numeric and fail without the feature; the gaps are I-A (4c fixture), I-C (13).
- Sonnet-executable after I-A..I-C and m1-m3: yes. Task order and per-task failing tests are otherwise clear.

## Not checked
- Lines of rev 1 that are unchanged from rev 0 were not re-verified against the code (the first review's fact table covers
  them). `IntelligenceManager.reset()` ordering and `main.ts:535` constructor placement were taken from the first review.
