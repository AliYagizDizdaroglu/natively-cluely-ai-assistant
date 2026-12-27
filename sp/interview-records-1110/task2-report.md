# Task 2 report: interview archive (implementer)

Worktree: `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\.claude\worktrees\agent-a76a18133e4888e7e`
Branch: `feat/interview-archive`, base `8b0831ce` (verified). No push. node_modules junction not committed.

## Commits (base 8b0831ce)
| # | sha | subject |
|---|---|---|
| 1 | dd80bd90 | refactor(export): the interview format lives in electron/archive/interviewFormat.ts, shared with the app |
| 2 | 252a5d12 | feat(archive): NATIVELY_ARCHIVE switch, refused when invalid, logged at startup |
| 3 | ac751acb | feat(archive): WAV header write and repair |
| 4 | 73c8f645 | feat(archive): 16 kHz track writer that keeps the meeting timeline with bounded padding |
| 5 | 48109e76 | feat(prompts): an archive sink beside verbal-prompts.log |
| 6 | 2579fd4d | feat(persistence): meeting lifecycle events for the archive |
| 7 | 77b109d7 | feat(db): export rows with the reason a row is absent, and the startup integrity verdict |
| 8 | fdc52466 | feat(archive): record, checkpoint, archive at stop, split on Ctrl+R, quit, app info |
| 9 | 3c4a331e | feat(archive): resumable startup sweep |
| 10 | 24d8c7ce | feat(archive): wire the archive into the app |
| 11 | 141a4777 | test(archive): discarded recording and a shrunk diag log (extra, not in the brief) |

Note on 8/9: `sweep()` and the whole archive job are one code path, so the sweep code landed in commit 8; commit 9 adds the sweep tests (4c, 4e/10, 4f, 4g, 8, 9, 11, 12, 13, 16 second half) and the prompts-via-openStream change that makes a killed session testable.

## Requirement -> change -> proof
- R1: `electron/archive/interviewFormat.ts` (all functions), `scripts/export-interview.mjs` (dynamic `import()` in `main()`, `await main()`, header comment >= 22.18). Tests: `exportInterview.script.test.ts` unchanged and green (10); `interviewFormat.test.ts` (8).
- R2: `electron/archive/archiveMode.ts`; `main.ts` startup `console.log(describeArchiveAtStartup(...))` inside the existing refusing-to-start try. Test `archiveMode.test.ts` (10).
- R3: `electron/archive/wav.ts`; `wav.test.ts` (3).
- R4: `electron/archive/AudioTrackWriter.ts`; `AudioTrackWriter.test.ts` (12, tests 1-12).
- R5: `electron/llm/promptCapture.ts` (`setPromptArchiveSink`, sink call before the env-gated file write); 4 new cases in `promptCapture.test.ts` (22 total).
- R6: `electron/MeetingPersistence.ts` (`MeetingLifecycleListener`, `setLifecycleListener`, `notifyLifecycle`, hooks in startAutosave / rotateAutosaveId / saveActiveMeetingOnQuit / stopMeeting), `electron/IntelligenceManager.ts` (`setMeetingLifecycleListener`). `MeetingPersistence.lifecycle.test.ts` (9).
- R7: `electron/db/DatabaseManager.ts` (`getMeetingExportRows`, `getStartupIntegrity`, `startupIntegrity` field). 3 new cases in `DatabaseManager.saveMeeting.test.ts` (10 total).
- R8/R9/R10: `electron/archive/InterviewArchive.ts`, `electron/archive/appInfo.ts`. `InterviewArchive.test.ts` (28): 1, 2, 3, 4a, 4b, 4c, 4d, 4e+10, 4f, 4g, 5, 6, 7, 7b, 8, 9, 11, 12, 13 (baseline vs abort after each of the 8 steps + truncated gz), 14, 15, 16 (both halves), 17, plus discarded and shrunk-diag. `appInfo.test.ts` (6).
- R11: `main.ts` (import, `archiveRoot()`, `interviewArchive` field, construction after IntelligenceManager, `archiveAudio`, `sweepInterviewArchive`, 3 system taps, 4 mic taps, sweep chained after recovery). Proof is the build marker check only: `npm run build:electron` (fresh dist timestamps 22:04:54/55), `dist-electron/electron/archive/InterviewArchive.js` exists, `main.js` has `archiveAudio("me"` x4 and `archiveAudio("interviewer"` x3.

## Gates
- `npx tsc --noEmit -p electron/tsconfig.json`: 6 before, 6 after (same 6: GeminiLiveRouter.ts:127, ipcHandlers.ts:3460 x2 +3463, KnowledgeOrchestrator.ts:349/351; line numbers moved from the brief's, content identical), none in a touched file. Root `npx tsc --noEmit`: 0 before, 0 after.
- Tests, last run (15 files, 187 tests, all pass): archive/* (6 files incl. InterviewArchive 28, AudioTrackWriter 12, interviewFormat 8, archiveMode 10, wav 3, appInfo 6), exportInterview.script 10, promptCapture 22, MeetingPersistence.lifecycle 9, MeetingPersistence.autosave 18, IntelligenceManager.resetAutosave 2, DatabaseManager.saveMeeting 10, GeminiLiveRouter 40, SessionTracker.test and SessionTracker.archive. (Whole suite not run, as instructed.)

## Break-checks (mutate, watch fail, restore)
- interviewFormat: renaming the "Answers" header line failed `exportInterview.script.test.ts` (1 test) but NOT the new identity test (c): the script now calls the same module, so (c) cannot diverge. It guards a future re-inlining only.
- AudioTrackWriter: counting zero chunks as real audio failed tests 2, 7(side), 12; removing the 2 s pad cap failed 7 and 12 (3 failed in all).
- MeetingPersistence: rethrowing a `stopped` listener error failed the throwing-listener test.
- DatabaseManager: `ORDER BY id` instead of `timestamp_ms, id` failed the ordering test.
- InterviewArchive, mutated together: gate 30 s -> 5 s (4a failed), diag bound removed (test 1 failed), header check disabled (test 6 failed), id guard removed (test 14 failed). Second set: `promptLines = 0` on the gz-only resume, retry list emptied, `db not open` no longer unprovable, owned-skip removed -> tests 13, 12, 4g, 11 failed.
- Fail-first (test run before the implementation existed) was observed for interviewFormat, archiveMode, wav, AudioTrackWriter, promptCapture, lifecycle, DatabaseManager, appInfo. NOT observed for InterviewArchive.test.ts (impl was written first; it was validated by the mutation runs above instead).

## Deviations and judgement calls
1. `AudioTrackWriter` 4th constructor arg is `{meetingId, track}`, not a bare string, because the FAILED line needs both.
2. AudioTrackWriter test 5: the brief says the first 24 000 samples are zero for a first chunk at +1500 ms, but its own formula (`atMs` = chunk END) gives 23 680 zeros. The test passes the chunk's end time (+1520) so exactly 24 000 zeros precede it.
3. Test 4 "ahead": the brief's description (stall then zero chunks) does not make the track ahead; the test bursts 25 chunks within 300 ms so the track really is ahead, then checks dropped zeros and the final length.
4. Test 8: the brief's "track stats = the 61 s checkpoint's" conflicts with its second checkpoint at +70.5 s (needed for durationMs 70 500); the manifest carries the second checkpoint's stats (realSec ~70).
5. Prompts stream is opened through `deps.openStream` (the same injected factory as the tracks) so a test can destroy it to simulate a kill. main.ts passes `flags:'a'` for both.
6. Extras beyond the brief's schemas: manifest `folderBase`, `prompts.syncMsTotal/syncMsMax`; recording.json `promptSync`. `folderBase` lets a resume finish after `recording.json` was deleted (it is deleted right before the final rename so the final folder has exactly the 8 files of test 1; a staging folder with a manifest but no recording.json means "only the rename is left").
7. `sweep()` rejects with the original error when `onStep` aborts (simulated kill) and stops; the stop-path queue swallows it silently.
8. Skip log reason uses the larger of the two tracks' realSec.
9. In the production build the repo has no `strictNullChecks`, so `!rows.ok` does not narrow the union; the code uses an explicit cast (commented).

## States NOT exercised
- The real Electron app, real native capture (48 kHz chunks were synthesised), real mic, real DB through better-sqlite3 (node:sqlite shim only), real `%LOCALAPPDATA%`, the MSIX shadow (RR12), real graceful quit through `before-quit`.
- Stop path against the real DB with a real `processAndSaveMeeting` (tests use the lifecycle listener with a fake `readMeeting`; `MeetingPersistence` -> `InterviewArchive` were never joined in one test).
- A real kill (process death): simulated by destroying the streams; OS-level partial writes, torn `recording.json` rename, AV/indexer EBUSY on the real folder rename (EPERM injected twice only), disk full on the real disk (injected stream only), the 10 MB log rotation, non-48 kHz devices on the real path (44.1 kHz covered in the writer test).
- main.ts wiring has no unit test: invalid `NATIVELY_ARCHIVE` -> app.exit(1), `mode=on reason=default`, listener only set when mode on, `archiveAudio` rate lookup (`getSampleRate() ?? 48000`), sweep after recovery.
- Unreadable `manifest.json` in the resume shortcut; checkpoint failure branch (`step=checkpoint`); prompts stream error branch; a second archive job while the first is mid-gzip under a 4-thread pool (RR19); unusually large diag slices (held in memory, ~5 MB/h).
- Hour-scale behaviour: the 60-minute sizes and V5-V17 smoke checks are the controller's section 7.

## Concerns
- A resumed job re-derives `archivedBy` from the resumer (`sweep`) even if the first run was the stop path; harmless but visible in a manifest.
- The checkpoint interval is `unref`'d and cleared on stop/discard/quit/split; a crash fixture in tests leaves instance-1 timers alive until the worker exits (no effect on results).
- `finalRename` deletes `recording.json` before choosing a name; if all 99 names are taken the folder stays without it (manifest present) and a later sweep completes via the shortcut (tested in 12).
- Windows-only behaviour assumed for rename retries; `readdir({recursive:true})` needs Node >= 20 (Electron 33 ships 20.18).
- Stop-path debug log is a snapshot at archive time (RR17), diag slice has no 5-minute tail at Stop (RR6): as in the brief.

## Fix round 1
New commits: 699a54cd (M1), 6f0a822b (M8), bf6c909f (M3, M7), 6084e496 (I1, I2, I3, M2, M4, M5, M6; one commit because they all live in InterviewArchive.ts).

| Item | Change | Proof (failed before, passes now) |
|---|---|---|
| I1 | A throwing `readMeeting` logs `FAILED step=db reason=<msg>`, returns failed, staging untouched; a later sweep with a working reader archives it | `fix round 1 > I1` |
| I2 | `recording.json` is removed from the FINAL folder after the rename; the manifest shortcut is gone. Skip = rename staging to `<id>.discard`, `afterStep('discard')`, then rm; a failed rename keeps staging (`step=db`); the sweep finishes any `*.discard` (counted as skipped) | I2a (manifest write fails + rename fails -> later sweep archives), I2b (kill mid-skip -> next sweep finishes), I2c (discard rename fails -> staging kept) |
| I3 | `SyncMeter.add()`; per-chunk timing around the newline scan (now `indexOf`) for raw and gunzipped prompts, the diag slice (hand-chunked instead of readline so splitting is measured), md/json render | I3: with a virtual clock (+1 ms per `performance.now()`), 4 MB of prompts reports > 20 ms more syncMs than 50 KB; the old code reported about the same |
| M1 | one `on('drain')`/`on('close')` pair per `close()`, removed in `finally`; `removeListener` added to `TrackStream` | test 11: max live `close` listeners <= 3 (was 3591) |
| M2 | prompt stream backlog cap 8 MiB, loud `step=prompts` failure, later lines ignored | M2 |
| M3 | the 3 system taps now sit after `routerSession?.write` | build marker: `archiveAudio("interviewer"` x3, `("me"` x4 (no unit test: wiring) |
| M4 | `rotated()` with no open recording and `old` in `failedStarts` starts a recording for the new id | M4 |
| M5 | stop-path escaped errors log `step=stop`, sweep `step=sweep` | M5 |
| M6 | on a header mismatch both `natively_debug.log` and `.log.1` that exist are copied under their own names; manifest `logs.debug` = `session header mismatch: copied ... (natively_debug.log is session X, wanted Y)`; failure entry kept; md "Logs copied" lists what was copied | test 6 updated, new M6 |
| M7 | `electron/archive/waitAtMost.ts`; main.ts sweeps after recovery or 120 s with a logged warning | `waitAtMost.test.ts` (3); main wiring itself not unit-tested |
| M8 | formatting fixed in `MeetingPersistence.ts` | n/a |

Test 12 changed: its second sweep now re-runs the whole job (no manifest shortcut), so the crash's own `step=close` line appears; the test asserts no `step=rename` error instead of an empty error list.

Gates: electron tsc 6 (same six), root tsc 0. Tests: 16 files, 199 tests, all pass (archive/*, exportInterview.script, promptCapture, lifecycle, autosave, resetAutosave, DatabaseManager.saveMeeting, GeminiLiveRouter, SessionTracker x2). Fail-first was observed for all new tests (10 InterviewArchive failures, M1 3591 listeners, waitAtMost unresolved import) before the fixes.

Not exercised: M3 and M7 in the real app; a real AV lock on the discard rename; the I3 numbers on a real 30 MB hour (virtual clock proves the segments are counted, not their real cost; readline-free diag loop is still not byte-for-byte compared with the old one on CRLF files beyond the existing tests).

### E: prompts on routes other than verbal-technical
No single choke point. `capturePrompt` has one call site (`LLMHelper.ts:2743`). `LLMHelper.ts` has ~48 direct provider calls (Gemini SDK, Groq, OpenAI, Claude, Ollama, custom curl, Natively proxy) behind at least a dozen public and private entry points: `chat`, `chatWithGemini`, `chatWithCurl`, `generateContent`, `generateContentStructured`, `generateWithGroq/Natively/Openai/Claude`, `tryGenerateResponse`, `collectStreamResponse`, `generateSuggestion`, `generateMeetingSummary`, `executeCustomProvider`, vision paths, plus the streaming generators in the same file and `WhatToAnswerLLM`/`IntelligenceEngine` building prompts before them. Per the ruling I did NOT refactor. Uncaptured routes (everything except the verbal-technical stream): behavioural verbal route, coding route, vision/screenshot routes, follow-up/clarify/recap/summary generators, the title and summary jobs, typed chat, and the Live router's own session. RR7 stands; archive prompts remain "verbal-technical only".

## Fix round 2
Commit 26b3f24e (one commit; all changes are in InterviewArchive.ts, its test, and `waitAtMost.ts`).

- N1: the render is no longer added to syncMs by hand (the meter is running there, so it was counted twice). Tests: `N1` busy-waits 100 ms inside the render (a title whose `toString` spins once) and asserts 90 <= syncMs < 190 (failed before at ~200); `N1b` grows the diag slice 50 KB -> 4 MB under the virtual clock and asserts syncMs rises (mutation: removing the diag-loop `m.add` fails exactly this test).
- N2 (supersedes the I1 "keep staging" rule): a throwing `readMeeting` now records `{step:"db", reason:"DB read failed for meeting <id>: <msg>"}`, applies no content gate, archives wav, prompts, debug log, diag slice and manifest, and writes `interview.md` with "DB unreadable at archive time: <msg>; re-export the transcript later with scripts/export-interview.mjs --id <id>" and `- Meeting id: <id>`. No interview.json. Folder slug `db-unreadable`; manifest counts `transcriptLines`/`answers` are null. Staging is never deleted on this path. Tests: `N2` (sweep, <30 s audio, 1 prompt line) and `N2b` (stop path, no content). The earlier I1 test was replaced by N2.
- N3: a prompt stream error or backlog cap is persisted as `promptFailure` in recording.json (immediately) and listed as `{step:"prompts"}` in the manifest. Test `N3` covers both kinds.
- N4: the discard rename uses the same 200/400/800 ms retry as the final rename (shared `renameWithRetry`; test `N4`, EPERM twice then success); `waitAtMost`'s timer is unref'd; `failedStarts` entries are cleared on a successful start (no test: not observable from outside). The lone `\r` behaviour of the hand-chunked diag reader is kept as is: a lone `\r` stays inside the line instead of splitting it (readline split there); the diag writers use `\n`.

Gates: electron tsc 6 (same six), root tsc 0. Tests: 14 files, 195 pass (archive/*, exportInterview.script, promptCapture, lifecycle, autosave, resetAutosave, DatabaseManager.saveMeeting, GeminiLiveRouter). Fail-first observed for N1, N2, N2b, N3, N4 before the fix; N1b was already green (the diag timing existed) and was validated by the mutation above.

Not exercised: a real corrupt better-sqlite3 read; the N2 path through the real stop flow with `MeetingPersistence` (the reader is faked).
