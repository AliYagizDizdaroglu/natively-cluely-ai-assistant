# Task 2 review: interview archive (Opus, read-only)

Reviewed: branch `feat/interview-archive` (11 commits on `8b0831ce`), worktree `.claude/worktrees/agent-a76a18133e4888e7e`,
against BRIEF-task2-archive.md Revision 2 and DESIGN-auto-archive.md. File:line refers to the worktree.

## Verdict: APPROVE_WITH_FIXES

Nothing found can block the main thread, throw into capture, STT or the answer path, or crash a meeting. Every
lifecycle entry point is guarded twice (`notifyLifecycle` plus each method's own try/catch). `writeAudio` and
`capturePromptLine` cannot throw. No sync fs runs on the audio path. Padding is bounded, and nothing can produce an
unhandled rejection (each `void`ed promise either never rejects or has a handler). Three Important defects should be
fixed before landing: a DB read error can delete a recording, a stranded-staging bug comes from adaptation 4, and the
V14 `syncMs` gate under-reports.

Checks I ran:
- vitest, 10 files, 118 tests, all pass (archive/*, lifecycle, promptCapture, DatabaseManager.saveMeeting, exportInterview.script).
  The run printed `MaxListenersExceededWarning ... 11 close listeners` from AudioTrackWriter test 11 (see M1).
- `tsc --noEmit -p electron/tsconfig.json`: 6 errors, the same 6 pre-existing ones (GeminiLiveRouter 127, ipcHandlers 3460 x2 / 3463, KnowledgeOrchestrator 349 / 351).
- Refused by this session's worktree guard: any `git` command in the implementer's worktree. I used the review package for the commit list instead.

## Critical
None.

## Important

### I1. When the DB read throws, the job treats it as "no row" and can delete the recording (spec R9: "a failed step 2 ... deletes nothing")
- `InterviewArchive.ts:516` turns a throw from `readMeeting` into `{ok:false, reason:'db read threw: ...'}`. `:523`
  puts only `'db not open'` and `'start_time not integer'` in `unprovable`. So a throwing read falls into the
  no-row gate at `:524`: with realSec < 30 the staging folder is deleted (`:528`), and the skip line claims
  "no DB row". With >= 30 s it is kept, but the failure text says "no DB row".
- How it fails: `natively.db` has a known corruption history (memory: corruption in the WAL, meetings and
  ai_interactions share b-tree pages). better-sqlite3 `.get()/.all()` throws `SQLITE_CORRUPT` at Stop or at the
  sweep. A short meeting that has typed questions and answers but < 30 s of real audio is then deleted, although
  its content was never read. The same happens when the meeting row reads fine but the transcripts query throws
  (`DatabaseManager.ts` `getMeetingExportRows` has no inner catch).
- Fix: treat any thrown read as unprovable (keep), and record failure `{step:"db", reason:"DB read failed for meeting <id>: <msg>"}`.
  Add a test: `readMeeting` throws, 5 s real audio, so the meeting is kept as `no-db-row`.

### I2. `recording.json` is deleted before the rename (adaptation 4), which can strand a staging folder for good
- `InterviewArchive.ts:714` deletes `recording.json` before the name is chosen and the rename runs. On resume,
  `:486-496` falls back to `manifest.json`, but only if the manifest exists. Step 7 can fail (`:692-694`), for
  example on disk full, EPERM or AV. If the rename then also fails (EBUSY after three retries, or every name taken
  `:720`), or the app is killed between `:714` and `:724`, the staging folder has neither file. From then on every
  start logs `FAILED step=sweep reason=recording.json unreadable` (`:495`). The audio, prompts and logs are never
  archived, and nothing says the folder holds a complete recording.
- The skip path has the same shape: `fs.promises.rm(dir, {recursive})` at `:528` can fail part-way on Windows (AV
  holding a WAV). The throw escapes `runJobInner`, `enqueue` logs it as `step=sweep` (`:433`), and a half-deleted
  folder (possibly without `recording.json`) stays in `.staging` and fails every later sweep.
- Fix: delete `recording.json` from the final folder after the rename succeeds. A kill in that window only leaves a
  harmless extra file, and `listFiles` already excludes it from the manifest. Alternatively, delete it only when
  `manifest.json` exists. Separately, catch the skip-path `rm` as a `{step:"db"}` failure instead of letting it
  escape. Add a test: the manifest write fails, then the rename fails; the next sweep must still archive.

### I3. `syncMs`, the input to the V14 performance gate, leaves out main-thread work
- R9 defines `syncMs` as including the synchronous code after every await resumes. `countLines`
  (`InterviewArchive.ts:103-115`) scans every byte in a JS loop inside a `pipeline` sink. Its callers wrap it in
  `m.io(...)` (`:549, :552, :560`), so all of that main-thread work counts as I/O wait. The diag slice turns the
  meter off around the whole `for await` loop (`:609-618`), so the per-line regex is excluded too.
- How it misleads: a 1-hour meeting has ~32.5 MB of raw prompts, scanned twice (raw, then gunzipped), about 65 M
  JS iterations, plus ~5 MB of diag lines. That is roughly 100-200 ms of main-thread time missing from a 500 ms
  gate. V14 can pass while the real cost is over the gate. The gate is also uncalibrated (rule 8).
- Fix: in the sink, time each chunk's processing and add it to the meter, or restart the meter inside the loop body.
  Use `c.indexOf(10, i)` to count newlines (also ~10x cheaper). For the diag loop, call `m.start()` / `m.stop()`
  around each iteration body, not around the whole loop. Calibrate with a 30 MB prompts fixture: the reported
  `syncMs` must rise.

## Minor

- **M1. `close()` adds one `'close'` listener per pad slice.** At `AudioTrackWriter.ts:159`, every slice where
  `write()` returns false (always, with 32 000-byte slices against the 16 KiB highWaterMark) adds
  `once('drain')` + `once('close')`. Only the drain listener is ever removed. I observed the warning in test 11.
  In production this prints a MaxListeners warning for any tail pad over ~10 s (a mic or loopback that died
  mid-meeting). Fix: one helper that waits for drain or close and removes the other listener (`events.once` with an
  AbortController, or manual `off`).
- **M2. The prompt stream has no backlog cap.** At `InterviewArchive.ts:254`, a stalled disk buffers prompts in
  memory without limit (~32 MB/h), unlike the 8 MiB cap on the tracks. Fix: check `writableLength` against a cap and
  fail `step=prompts`.
- **M3. The audio tap runs before the answer path's own consumers.** At `main.ts:1463, 1583, 1632`, `archiveAudio`
  sits before `onInterviewerAudio` and the Live tee, and its `getSampleRate()` call (native) is outside any guard.
  It is per spec and the risk is tiny, but moving the three system taps after the `routerSession?.write` line keeps
  the archive's few µs per chunk off the VAD and Live ear and removes any chance of skipping them.
- **M4. `rotated()` ignores the rotation when the old recording failed to start.** At `InterviewArchive.ts:357-358`,
  if `started()` had failed (transient `mkdir` EBUSY), the Ctrl+R second half is never recorded either. Fix: when
  `!r && deps.recording`, call `startRecording(newId, newStartMs, null)`.
- **M5. Stop-path failures are labelled `step=sweep`.** `enqueue` uses that label for any escaped error
  (`InterviewArchive.ts:433`). Pass the `by` value through.
- **M6. The debug log copy is all-or-nothing on a header match.** At `InterviewArchive.ts:575-589`, after a 10 MB
  in-session rotation the stop path copies nothing, though the session's head is in `.1` and its tail in the current
  file (RR5). Given "capture anything", copy `.1` when its header matches, and add the current file as
  `natively_debug.part2.log`.
- **M7. The sweep runs only after `recoverUnprocessedMeetings()` settles** (`main.ts:3589`). If recovery hangs on a
  stalled LLM call, nothing is swept that session, and at the next start `.1` is that session's log, so the crashed
  meeting's own log is gone. Consider a timeout race (e.g. sweep after recovery or after 120 s).
- **M8. Formatting.** `MeetingPersistence.ts` `notifyLifecycle` has `console.error(...)` on the same line as
  `catch (err: any) {` (package line 305). Match the file's style.
- **M9. Identity test R1(c) cannot fail any more.** The script and the app call the same functions; the implementer
  states this. It only guards a future re-inlining. Acceptable; no change needed.

## C. The implementer's adaptations of the spec's test descriptions

| # | Adaptation | Judgement |
|---|---|---|
| 1 | AudioTrackWriter test 5 feeds +1520 ms, not +1500 | **Correct.** R4 defines `atMs` as the chunk END (`target` = samples when the chunk ends). A chunk arriving at +1500 ends at 1500 ms, so 23 680 zeros precede it. The brief's "24 000" contradicts its own formula; arrival ≈ end is also physically right. |
| 2 | Test 4 "ahead" uses a 25-chunk burst within 300 ms | **Correct.** The brief's scenario (10 on time, then 15 at +500) leaves the track BEHIND: 10 chunks end at 200 ms, and 15 more at 700 ms means 8 000 samples = 500 ms of audio at 700 ms, so 200 ms behind. Even read as "at startMs+500", it is exactly aligned, never ahead. The burst puts the track 200 ms ahead, so the drop path is really exercised. |
| 3 | Test 8 manifest stats come from the second checkpoint (+70.5 s), not the 61 s one | **Correct.** `durationMs = 70 500` (D14) needs `statsAsOfMs = 70.5 s`, which only a second checkpoint persists, and that checkpoint overwrites the stats. The brief asked for two incompatible things. No hidden bug. `lastAudioAtMs` is always <= `statsAsOfMs` at checkpoint time, so the `max()` in D14 is redundant but harmless. |
| 4 | `recording.json` deleted right before the final rename (so the final folder has exactly 8 files), plus a `folderBase` shortcut from the manifest | **Hidden bug: I2.** It works when the manifest step succeeded. It strands the folder for good when the manifest failed and the rename then fails or the app is killed. Deleting after the rename gives the same 8-file result without the hole. |
| (5) | Prompts stream opened through `deps.openStream` (`flags:'a'` in main) | Fine. The ids are UUIDs, so append never meets an old file; it makes the kill simulation possible. |

## D. Tests and main.ts wiring

- The tests are strong. The implementer's mutation runs show the key ones fail without their features: the gate,
  diag bound, header check, id guard, gz resume count, rename retries, unprovable `db not open`, owned skip, the
  2 s pad cap, zeros counted as real, and listener rethrow. InterviewArchive.test.ts was written after the code, so
  fail-first was never observed; the mutation runs stand in for it.
- Branches with no test: checkpoint failure, prompt-stream error, an unreadable manifest in the shortcut, a
  `readMeeting` throw (I1), a manifest failure followed by a rename failure (I2), a skip-path `rm` failure, and
  `closeRecording` failing so that a stopped meeting is archived as unclosed. Nothing joins MeetingPersistence and
  InterviewArchive in one test.
- **main.ts, read line by line: correct against R11.**
  - The startup line is inside the existing refusing-to-start try (`:3566`). Validation runs before
    `AppState.getInstance()` (`:3784`), so the constructor's `resolveArchiveMode` cannot throw on a bad value.
  - `archiveRoot()` returns null without `LOCALAPPDATA`: no archive object, `mode=off` line.
  - Construction comes after IntelligenceManager. `getLogFile()` already holds this session's header (the rotation
    is at `:3735-3743`). `readAppCommit` / `readDistBuiltAt` cannot throw.
  - The listener is set only when the mode is on. The object still exists in harness mode, so the sweep always runs (D1).
  - There are 3 system taps on the raw chunk (not `earPcm`) and 4 mic taps (`:1496, 1684, 1710, 1902`). The
    audio-test capture (`:1943`) is untapped.
  - The rate lookup is `?? 48000`. Native capture downmixes to mono in Rust (`microphone.rs:286+`, speaker
    `windows.rs` mono), so `resampleTo16kMono(..., 1)` is right.
  - The sweep is chained after recovery's `.catch` and has its own catch. Quit needs no change:
    `saveActiveMeetingOnQuit` is called at `:4017`.

## E. Data a developer would want that is silently missing

- **Prompts cover only the verbal-technical route** (F6 / RR7): behavioural, coding and Live-router prompts are
  never archived. The spec accepts this, but it is the biggest gap against "capture anything". The user should
  hear it plainly before landing.
- **Answers shown by Live are not lost.** The router's `addHistory` → `addAssistantMessage` writes them as
  ASSISTANT transcript lines (minus texts under 10 chars and "I'm not sure" texts, which are filtered). They are
  also logged as `[RouterAnswer]` / `[Answer] full:` lines, so they survive as long as the debug log is copied
  (see M6 for when it is not).
- **The stop-path debug log is a snapshot** (RR17), and the diag slice at Stop has no 5-minute tail (RR6). Both are
  as specified. A stop-path job that fails is redone at the next start with the full `.1` log, which is better.
- **A quit in the first 60 s with no content always leaves a `no-db-row` folder** (RR8, as specified). `quitting()`
  could persist the live stats best-effort, so the 30 s gate would apply. This is a spec change, not a defect.

## Not checked
The real app, real capture, better-sqlite3 against a real (or corrupt) DB, real AV/indexer locks on rename, and
hour-scale sizes. Like the implementer, I could not exercise any of these. My I3 estimate (100-200 ms) is a
calculation, not a measurement.
