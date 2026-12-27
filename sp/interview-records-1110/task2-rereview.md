# Task 2 re-review: fix round 1 (Opus, read-only)

Scope: the fix round 141a4777..HEAD (699a54cd, 6f0a822b, bf6c909f, 6084e496) in the worktree
`.claude/worktrees/agent-a76a18133e4888e7e`, checked against task2-review.md, with the controller rulings taken from the
"Fix round 1" section of task2-report.md. File:line refers to the worktree.

## Verdict: APPROVE_WITH_FIXES

Every finding is fixed as ruled. Each new test fails when its fix is reverted (10 mutation runs, below). The new diag
reader matched a reference split on every edge case I threw at it. I found one small new defect: syncMs now counts the
md/json render twice (N1, a one-line fix). The other notes are residual risks or optional.

## Checks I ran
- Touched suites in the worktree (vitest 2.1.9, literal paths): 10 files, **120 tests, all pass** (archive/* incl.
  InterviewArchive 37, AudioTrackWriter 12, waitAtMost 3; promptCapture 22; MeetingPersistence.lifecycle 9;
  DatabaseManager.saveMeeting 10). No MaxListenersExceededWarning in the output.
- `tsc --noEmit -p electron/tsconfig.json`: 6 errors, the same pre-existing six (GeminiLiveRouter 1, ipcHandlers 3,
  KnowledgeOrchestrator 2).
- The worktree guard refused `git` in the implementer's worktree, so I used the review package for the diff.
- **Mutation runs** on a scratch copy (`scratchpad/rr`, node_modules junctioned; the worktree was never edited). Each
  run reverts one fix and runs the InterviewArchive and AudioTrackWriter suites (49 tests):

| Fix reverted | Result | Tests that fail |
|---|---|---|
| I1 (a throw becomes "db read threw" again) | 1 failed | I1 |
| I2 (`recording.json` removed before the rename again) | 2 failed | I2a, 12 |
| I2 (skip goes back to a plain `rm` of staging) | 5 failed | 4a, 4d, 4f, I2b, I2c |
| I2 (sweep ignores `*.discard`) | 1 failed | I2b |
| I3 (no `m.add` in `countLines`) | 1 failed | I3 |
| I3 (no `m.add` in the diag loop) | **0 failed** | none (untested, see N1) |
| I3 (no `m.add` around the md/json render) | **0 failed** | none (untested, see N1) |
| M1 (a `once` pair per slice again) | 1 failed | 11 |
| M2 (no backlog cap) | 1 failed | M2 |
| M4 (no failed-start branch in `rotated`) | 1 failed | M4 |
| M5 (origin always `sweep`) | 1 failed | M5 |
| M6 (nothing copied on a header mismatch) | 2 failed | 6, M6 |

- **The hand-chunked diag reader.** I ran 3 extra tests through the real stop path (scratch copy only) and compared the
  output with a reference split on `/\r?\n/` that stops at the first stamped line past the bound. All pass:
  - **CRLF:** a 210 KB slice with CRLF lines, where `\r` is the last byte of the first 64 KiB chunk and `\n` the first
    byte of the next. Multibyte characters (ü, ğ, €, é) sit across the other chunk boundaries, and continuation lines
    have no timestamp. Output is identical, with no `\r` left.
  - **Window end:** the window ends in the middle of a chunk, and nothing after the first past-bound line is kept, not
    even an earlier-stamped line.
  - **Last line without a newline:** an unterminated last line past the bound is dropped; one inside the window is kept
    and gets a `\n`.
  - **Empty slice:** gives an empty file.
  - **Not split:** a lone `\r` is no longer a line break (readline split there; this reader does not). See N4.
- **E claim.** `capturePrompt` has one call site, `LLMHelper.ts:2743`. A grep of `LLMHelper.ts` (4 643 lines) for
  provider calls finds 88 matches. About 45 are distinct calls:
  - Gemini `models.generateContent` / `generateContentStream`, at 628 … 4530;
  - Groq `chat.completions.create` (1547, 2006, 2886, 2923, 4243, 4469);
  - OpenAI (1675, 2956, 3017) and Claude `messages.stream` (1787, 2980, 3056);
  - Ollama `fetch` (419 … 3916), custom provider `fetch` (1629, 1856, 4000), and the Natively proxy (2829).

  These sit behind many separate entry points. **Verified: there is no single choke point.** RR7 ("verbal-technical
  only") stands.

## Per finding

| Item | Status | Evidence |
|---|---|---|
| I1 | **Fixed (as ruled)** | `readMeeting` throws → `FAILED step=db`, `return 'failed'` before the gate (`InterviewArchive.ts:542-550`). Production reaches it: `DatabaseManager.getMeetingExportRows` has no catch, so a better-sqlite3 throw reaches the archive. Residual risk: N2. |
| I2 | **Fixed** | `recording.json` is removed from `target` only after the rename. The manifest shortcut is gone, so a resume re-runs the whole job, which is idempotent (test 13). Skip = remove any stale `.discard`, rename to `<id>.discard`, `afterStep('discard')`, then rm. Every kill point is covered below. |
| I3 | **Partially** | Raw and gunzipped prompt scans are measured (`indexOf`, inside `m.io`, so nothing is counted twice), and so is the diag loop (the meter is stopped around it). But the render is counted twice, and the diag and render additions have no test (N1). |
| M1 | Fixed | One `on('drain')`/`on('close')` pair per `close()`, removed in `finally`. Test 11: at most 3 live `close` listeners, against 3591 before. |
| M2 | Fixed | Cap of 8 MiB on `writableLength`, logged once, later lines ignored. Small gap: N3. |
| M3 | Fixed | The 3 system taps are now after `routerSession?.write` (`main.ts:1478, 1598, 1642`). The 4 mic taps are unchanged (1499, 1687, 1713, 1905). A throwing earlier consumer now skips the archive write; the writer pads by clock, so the timeline stays aligned. |
| M4 | Fixed | `failedStarts` + `rotated()` start the second half (`:371-375`). |
| M5 | Fixed | `enqueue(..., 'stop')` from `saved()`; the sweep keeps `sweep`. |
| M6 | Fixed | On a mismatch, both generations that exist are copied under their own names; the manifest and the md say so. On the sweep path the "current" log is the new session's log, which is noise but harmless. |
| M7 | Fixed | `waitAtMost(recovery, 120 000)` is not awaited in `initializeApp`, so startup is not delayed. The first meeting is never delayed either: its stop-path job only queues behind the sweep, as before. A sweep that fires at 120 s may run during a meeting, but its main-thread work comes in 64 KiB chunks plus one render. The folder title is handled (`PLACEHOLDER_TITLE` → `interview`). The wiring itself has no unit test. |
| M8 | Fixed | `MeetingPersistence.ts` catch body is on its own line. |
| E | Verified, not refactored | See the E claim under Checks. |

### I2 under every kill point
- **During steps 1-7:** staging is untouched and `recording.json` is present, so the next sweep re-runs the job.
  Test 13 covers a kill after each step.
- **The rename fails** (EPERM after 3 retries, or all names taken): staging keeps `recording.json` and the manifest, and
  the job re-runs. Covered by I2a and 12.
- **Killed between the rename and the `rm` of `recording.json`:** the final folder has one extra file. The manifest's
  file list already leaves it out, and a final folder is never swept. Harmless.
- **Skip, killed before the discard rename:** staging is intact, and the gate decides the same way again.
- **Skip, killed after the rename or during the rm:** `<id>.discard` is left. The next sweep removes it (I2b) and counts
  it as skipped.
- **The discard rename fails:** staging is kept and logged as `step=db` (I2c).
- **A stale `.discard` beside a staging folder of the same id:** it is removed before the rename.
- **A UUID that ends in `.discard`:** impossible.

## New findings

### N1. syncMs counts the md/json render twice, and the new diag and render timing has no test (Minor; one-line fix)
- `InterviewArchive.ts`, step 6: `const t0 = performance.now(); render(args); m.add(performance.now() - t0);`. Here the
  meter is **running**: the previous `m.io(...)`'s `finally` restarted it, and `afterStep` does not touch it. So the
  next `m.io` → `stop()` adds the render time again. The manifest line a few lines below says the same thing about
  `stringify`: "inside the running meter". The result is that syncMs over-reports by one render. The error is on the
  safe side for the gate, but the number is wrong.
- Mutations: removing the diag-loop `m.add` or the render `m.add` fails 0 of 49 tests. The I3 test drives only
  prompt size.
- Fix: delete the render `m.add` (and its `t0`), since the running meter already counts it. Optionally, extend the I3
  test: grow a diag slice (e.g. 50 KB vs 4 MB) under the same virtual clock and assert that syncMs rises.

### N2. With the I1 ruling, a meeting whose DB read keeps throwing is never archived, and its debug log is lost (Minor; residual risk of the ruling)
- The job aborts at step 2, before the log copy (step 4) and the diag slice (step 5). The audio and prompts stay safe in
  staging. But the session log `.1` rotates away at the start after next, and the sweep logs `failed=1` at every start.
- natively.db has a known corruption that persists: VACUUM and DELETE both fail on it (project memory). So a read that
  keeps throwing for one meeting is realistic.
- The original I1 fix would not delete anything either: a throw treated as unprovable means "keep" and archive as
  `no-db-row` with `{step:"db"}`. That also captures the logs.
- Options: keep the ruling, but copy the logs into staging before aborting. Or archive as `no-db-row` after N failed
  sweeps. Or accept the risk and record it in the spec's residual risks. This is for the controller to decide, not a
  defect in the code as ruled.

### N3. The prompt-capture failure is only in the console log, not in the manifest (Minor; pre-existing pattern)
- M2's backlog failure, like the old stream-error branch, sets `promptFailed` and logs it. It is never persisted to
  `recording.json`, so `manifest.failures` cannot list it. The manifest's `promptLines` comes from the file and so looks
  complete.
- Fix (optional): persist `promptFailed` / its reason in the checkpoint and close meta, and add `{step:'prompts'}` to
  the failures.

### N4. Minor notes, no action needed
- The discard rename has no EPERM/EBUSY retry, unlike the final rename. A locked folder just waits for the next start.
- A lone `\r` inside a diag line is now kept in the line instead of splitting it. The diag writers
  (`WhatToAnswerLLM.ts:24`, `verbalStreamFilter.ts`) write `\n` endings. Keeping the `\r` is more faithful to the
  source, and the line still follows its stamped parent's fate.
- `failedStarts` is never cleared. It grows by one id per failed start, which is negligible.
- `waitAtMost`'s 120 s timer is not unref'd. That is irrelevant in Electron, where `app.quit` ends the process.

## Not checked
The real app, the M3 and M7 wiring at runtime, better-sqlite3 against a corrupt DB, a real AV lock on the discard or
final rename, and hour-scale sizes. The I3 numbers are proven with a virtual clock, so they show that the segments are
counted, not what they really cost.
