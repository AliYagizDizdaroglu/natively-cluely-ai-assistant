# R3b: recording that cannot fail unnoticed (branch fix/record-robust, base 16196522)

Full suite 3338 passed, 0 failed, 10 skipped (baseline 3311 + 27 new). tsc electron: the 6 known errors. Root tsc: 0.
Not reviewed yet. Not merged, not pushed. App never started.

| Finding | Commit | What changed | New tests |
|---|---|---|---|
| L9 sleep gap | fdc93a9f | A gap over 10 s is written as 1 s silence slices off the audio path; later chunks wait, then go in order. Test 12 rewritten for the new behaviour | writer 13-16 (content, quit mid-fill, disk error, rate/last sound) |
| L8 log lost | f34cc7e7 | `preserveCrashLogs` copies the session's log (both parts if rotated at 10 MB) into each unarchived staging folder before the rename; the archive job uses that copy | 3 |
| H4 setup | a7152657 | manifest.setup: allow-listed switches, models, STT provider and language, live mode, device names, headMovedAt, buildOlderThanHead; tracks.sampleRate | setupInfo 3, appInfo 1, archive 1, wiring 2 |
| L2 dot | 9209469a | Dot on the TopPill logo: off (hollow), green, amber, red; tooltip says which side. State also served on renderer load. Failed start retried at the 60 s tick | archive 4, dot 3, wiring 2 |
| H2 replay | b3518c3d | `electron/test/golden/archiveReplay.mjs`: replay.wav, draft timeline, draft question bank; refusals; counts only on stdout; refuses `--out` inside a git repository | 4 |

New log lines: `[Archive] state ...`, `[Archive] preserved ...`. Existing lines unchanged.

## Dot rules
- Green: both tracks have had real sound, the last within 2 min, chunks within 15 s.
- Amber: "no sound ... yet", "no sound ... for over 2 min", or "no audio arriving" (15 s).
- Red: start failed, a track write failed, or prompts are not being saved.

## Deviations
- `NATIVELY_FIRST_TOKEN_TIMEOUT_MS` is NOT recorded: its name holds TOKEN (brief rule).
- buildOlderThanHead compares build time with the last HEAD move, not commits. Uncommitted source changes are not seen; a commit made after building the same code reads as older.
- The default device's name is not available from the native module: "default" plus the list of device names.

## Test order
L9, L8, H4: failing first. L2 archive tests: written with the code, then watched failing against the old file. Dot, wiring and replay tests: written with the code; one replay refusal was broken on purpose and caught.

## Not covered
- Dot not seen on the real overlay (visibility, size, hover tooltip). No tooltip in mouse passthrough.
- A dead capture shows amber, not red. Whether idle Windows loopback sends no chunks (amber "no audio arriving") is unchecked. A mic muted mid-meeting takes 2 min to show.
- A failure while closing the recording, after Stop, does not reach the dot.
- No real sleep; fill time for an hours-long gap not measured (1 h = 115 MB of zeros). On quit mid-fill the waiting speech is kept but sits early on the timeline.
- Log preservation not exercised on a real start; a log rotated twice still loses the oldest part.
- Device listing is a synchronous native call once per run at meeting start; its duration is not measured.
- Replay never run on a real archive. Assumes a final's timestamp is its arrival time. Continuous call noise merges items (count of items over 60 s is printed). Not wired into interview60.run.mjs: no "play this WAV" mode, and the timeline has no startedMs/playedAt/log offsets.

## Merge note
main.ts hunks: imports, archive deps (setup, onStatus), getArchiveStatus + archiveSetup, `_lastRequestedOutputDeviceId`, preserveCrashLogs around the log rename. Also ipcHandlers.ts (one handler), preload.ts, electron.d.ts, TopPill.tsx.

## Review round 1

Full suite 3356 passed, 0 failed, 10 skipped. tsc electron: the 6 known errors. Root: 0. Replaces the "Dot rules" section above.

| Finding | Done |
|---|---|
| M1 | No time warning for a quiet interviewer. Amber until a side is first heard, then green. Mic red after 15 s without chunks (30 s if none ever came) |
| M2 | `captureError` from both capture error handlers (includes recovery given up), both "Default also failed" catches and the pipeline-start catch; red until that track's next chunk. Amber label is "Waiting for sound" |
| M3 | Late start: recording.json / manifest `recordingStartedAtMs`, a `start` entry in failures, "since hh:mm" on the dot |
| M4 | Tests for the 2 s timer, retry sample position, prompt failure, diag offset, two holes, held cap, stale line. 7 mutants applied by script, all killed, files restored |
| M5 | `readBuildInfo` once at construction |
| M6 | Refuses existing outputs and any OneDrive path segment; header says nothing plays the draft |
| L-a, L-b, L-c, L-g | Diamond for amber, "!" for red; dot click runs the logo action; red above 1 MiB queued; `--out --force` is a usage error |
| L-d, L-e, L-f | Requested devices set before the first setup read; no second copy of a kept log; `[Archive] device listing took N ms` |

DOM: `span[data-archive-dot]` (also `role="status"`); state in `data-state` = off | recording | silent | failed; text in `title` and `aria-label`.

Still not covered: loopback that dies silently or follows the wrong output after a device change (green stays); a mic muted after it was heard; wrong mic picking up noise; failed checkpoint or close not on the dot; capture errors are not written to the manifest; main.ts wiring is tested on source text only; dot not seen on a real overlay.
