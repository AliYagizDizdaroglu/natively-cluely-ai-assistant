# Task 1 — interview records survive crashes, quits and kills; one command exports an interview for analysis

Repo: Natively (Electron + TypeScript interview assistant). Work ONLY in the worktree
`C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\.claude\worktrees\interview-records`
(branch `fix/interview-records`, based on b3cd1b9f; `node_modules` is a junction to MAIN's — do not run npm install).
Commit there (small commits, conventional style like the repo's history, end each message with
`Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`). Never push. Never touch other checkouts.
Never start the Electron app. Do not dispatch subagents.

## Why (measured 2026-11-10)
- `MeetingPersistence.stopMeeting()` (electron/MeetingPersistence.ts) is the ONLY writer of a meeting, and only
  `AppState.endMeeting()` (electron/main.ts ~2495) calls it, i.e. only when the user presses Stop.
  A crash, a kill (`taskkill /F`, the test harness's normal stop) or quitting the app mid-meeting leaves NOTHING in
  natively.db; the transcript and answers live only in memory (`SessionTracker.fullTranscript` / `fullUsage`).
  Evidence: no meeting saved since 2026-10-18 although ~10 hour-long smoke/flight runs happened.
- `app.on("before-quit")` (main.ts ~3956) does not end or save an active meeting.
- `recoverUnprocessedMeetings()` already exists and, at startup, re-processes meetings saved with `is_processed = 0`
  (title + summary via LLM). Reuse it; do not write a second recovery path.
- natively.db was found b-tree corrupt and silently so; nothing in the app reports it.

## Requirements
R1 Autosave. While a meeting is active, every 60 s persist the current snapshot (transcript incl. flushed interim,
   usage, start time, duration so far) as an UNPROCESSED meeting (`isProcessed: false`, same placeholder shape that
   `stopMeeting` writes: title "Processing...", summary "Generating summary...") under ONE meeting id per session.
   `stopMeeting()` must then use that same id, so the final save replaces the autosaved one: one meeting row, and
   NO duplicated transcripts / ai_interactions rows after any number of autosaves + the final save.
   - 60 s is a constant with a provenance comment (worst-case loss on a crash/kill = 60 s of the interview).
   - Skip the autosave when the session is shorter than 1 s or has no transcript and no usage (mirror stopMeeting's guard).
   - Do NOT send 'meetings-updated' to windows on autosave (no UI churn mid-interview).
   - An autosave failure logs `console.error('[MeetingPersistence] autosave failed', err)` and the meeting continues.
   - The timer starts when a meeting starts and is cleared when it ends (and on reset); find the start hook
     (where the session start time is set / meeting becomes active) and the end hook yourself; no timer leak.
   - Re-saving: `DatabaseManager.saveMeeting` uses `INSERT OR REPLACE INTO meetings` + plain INSERTs for children.
     Whether REPLACE cascades to children depends on `PRAGMA foreign_keys` — CHECK it in DatabaseManager. If it is not
     guaranteed ON, delete the meeting's transcripts and ai_interactions inside saveMeeting's transaction before
     re-inserting. Prove "no duplicates" with a test against a real better-sqlite3 database if the test setup allows,
     otherwise with the closest existing DatabaseManager test pattern (look for existing *.test.ts around db/).
R2 Save on quit. In `before-quit`, if a meeting is active, persist it synchronously (the R1 autosave function is fine:
   better-sqlite3 is synchronous) BEFORE the process exits, so the next start's recoverUnprocessedMeetings finishes it.
   Log `[MeetingPersistence] saved active meeting on quit (<n> transcript lines)`.
R3 Startup integrity line. When DatabaseManager opens the DB, run `PRAGMA quick_check` once and log either
   `[DatabaseManager] integrity: ok` (console.log) or `[DatabaseManager] INTEGRITY FAILED: <first 5 result lines>`
   (console.error). Nothing else changes (no repair, no refusal).
R4 Export script `scripts/export-interview.mjs` (plain Node >= 22 ESM; use `node:sqlite` — no new dependency;
   confirm the read-only open option exists in the installed Node `node -v` = v22.19.0 before relying on it).
   CLI:
   - `node scripts/export-interview.mjs --list` prints the 15 newest meetings: index, start (local time), duration,
     title, transcript lines, answers, processed yes/no.
   - `node scripts/export-interview.mjs [--id <meetingId> | --index <n>] [--db <path>] [--logs <dir>] [--out <dir>]`
     exports one meeting (default: newest by start_time).
   - Defaults: db `%APPDATA%\natively\natively.db`; logs dir = repo root (the folder holding natively_debug.log and
     verbal-diag.log, i.e. the script's parent dir); out = `%USERPROFILE%\Documents\natively-interviews\<YYYY-MM-DD_HHmm>_<slug of title>`.
   - Writes into the out dir:
     * `interview.md` — header (title, local start, duration, transcript line count, answer count, processed, DB
       quick_check result), then ONE chronological timeline merging transcript lines and answers, each prefixed with
       its `mm:ss` offset from meeting start and a label (INTERVIEWER / ME / ASSISTANT for transcript speakers
       interviewer / user / assistant, ANSWER for ai_interactions with its question).
     * `interview.json` — `{ meeting, transcripts, interactions, integrity }` raw rows.
     * `logs/` — copies of natively_debug.log, natively_debug.log.1, verbal-diag.log when present (missing ones are
       listed in interview.md, not an error), plus `verbal-diag.meeting.log` = only the verbal-diag lines whose leading
       ISO timestamp falls within [start - 60 s, start + duration + 300 s].
   - Must work while the app is running (WAL): open read-only; if the open fails, exit 1 with a message naming the path.
   - Fail loudly: no meetings / unknown id / index out of range -> exit 1 with a clear message. Never print transcript
     text to stdout except in `--list` titles; print the out dir and the counts.
   - Tests: a vitest (or node:test if vitest cannot import the .mjs cleanly — pick what the repo already does for
     scripts) that builds a fixture natively.db with node:sqlite in a temp dir (the three tables' real columns from
     DatabaseManager.ts migration v1), runs the exporter, and asserts the timeline order, labels, offsets, the
     verbal-diag window slice and the error exits.

## Constraints
- TDD: write each test first, watch it fail, then implement. Break-check the important ones (revert the fix, see red).
- Surgical: touch only what these requirements need; match surrounding style and comment density.
- Type gates: `npx tsc --noEmit -p electron/tsconfig.json` (6 pre-existing errors are known; report the count before
  and after — it must not grow) and root `npx tsc --noEmit`.
- Tests: run the files you add/touch plus `electron/MeetingPersistence*`/`electron/db/*` related suites with
  `npx vitest run <files>`; report pass/fail counts. Do not run the whole suite (slow, has cwd-relative writers).
- The env var NATIVELY_HAIKU_SHADOW must not be set by anything you write.

## Report
Write the full report to `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\interview-records-1110\task1-report.md`:
commits (sha + subject), per requirement what you changed (file:line) and which test proves it, break-checks done,
tsc counts before/after, vitest counts, every state you did NOT exercise, and any concern.
Return only: status (DONE / DONE_WITH_CONCERNS / BLOCKED / NEEDS_CONTEXT), commit shas, one-line test summary, concerns.
If the Write/Edit tools refuse paths in the worktree, stage files under your scratchpad and copy them in with
PowerShell (`Copy-Item`), normalising to LF; say so in the report.
