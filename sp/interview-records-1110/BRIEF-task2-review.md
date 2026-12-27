# Review of BRIEF-task2-archive.md (independent, read-only)

Reviewer: Opus, 2026-11-10. Read: DESIGN-auto-archive.md, BRIEF-task2-archive.md (incl. Controller rulings), MAIN
`fix/coding-style-suffix-all-gemini` @ 8b0831ce (HEAD ref read from `.git/refs/heads/...` = 8b0831ceca12...).

## Verdict: APPROVE_WITH_FIXES

The design is implemented faithfully in structure (local folder, separate tracks, gz prompts, session log + diag slice,
manifest, harness skip + `NATIVELY_ARCHIVE`, staging + sweep for crash/quit/Ctrl+R, failures contained). Every factual
claim I checked about the code is true (table below). It cannot go to an implementer as is: the binding rulings are only
appended, so the body (D10, R9, R10, test 4, section 7) still specifies the overruled behaviour, the KEEP rule is not
defined in a way that can be computed on the crash path, and the ruled smoke can no longer measure the performance gate
(V14 reads `track closed` lines that a killed meeting never writes).

## Factual claims checked (all TRUE)

| Claim | Evidence |
|---|---|
| 48 kHz capture, 20 ms native chunks | `native-module/src/lib.rs:162-163`; `natively_debug.log.1:283` "Interviewer STT rate locked from first capture chunk: 48000Hz"; Deepgram `sample_rate: this.sampleRate` `DeepgramStreamingSTT.ts:200-202` |
| Silence: one zero keepalive per 100 ms, hangover 600/500 ms | `silence_suppression.rs:78-79, 95-96, 265-273`; zero buffer `lib.rs:200-202` |
| `resampleTo16kMono` = integer decimation, no filter; 44.1 kHz chunk -> exactly 320 samples | `GeminiLiveRouter.ts:181-223` (882 / 2.75625 = 320) |
| Mic routed to no STT; 4 empty mic handlers; `googleSTT_User` never assigned | `main.ts:1467-1469, 1652-1654, 1677-1679, 1868-1870`; declared `main.ts:936`; ME lines typed `ipcHandlers.ts:429-434, 474-479` |
| 3 system taps after `writeInterviewerStt` | `main.ts:1444, 1562, 1605` (tap raw `chunk`, not `earPcm(chunk)`: correct, drill-mute must not reach the archive) |
| Debug log path, rotation at start + 10 MB | `main.ts:27-36, 43, 54-60, 3681-3691` (header written at 3689) |
| AppState built after rotation | `main.ts:3732` (only other `getInstance` is the second-instance handler, `3669`) |
| Startup refusal block, harness gate, recovery call, quit save | `main.ts:3702-3711, 3795, 3924-3926, 3965` |
| Lifecycle hook points | `MeetingPersistence.ts:34-40, 58-60, 90-95, 118-169`; `IntelligenceManager.ts:447-459`; `SessionTracker.reset()` sets `sessionStartTime = Date.now()` (`SessionTracker.ts:531`), so `rotated(..., getSessionStartTime())` is the new segment's start |
| Audio starts 5-7 s after `startAutosave` | `main.ts:2042` vs `2057-2088` -> R4 test 5 (leading pad) is the real case |
| promptCapture: one caller, env-gated | `promptCapture.ts:41-52`; caller `LLMHelper.ts:2743` |
| Script anchors (pad, localStamp, mmss, slug, LABELS, dedup, timeline, header, json) | `scripts/export-interview.mjs:21-22, 52-65, 105, 132-161, 164-191, 234-258` |
| Build transpiles `electron/**/*.ts`, bundle:false, cjs | `scripts/build-electron.js:23, 30, 60, 65` |
| package.json has no `"type"` -> `.ts` with `export` is detected as ESM with MODULE_TYPELESS warning | `package.json` (no `type` field); script test already runs `--no-warnings` (`exportInterview.script.test.ts:48, 153`) |
| Test shim for quick_check | `DatabaseManager.saveMeeting.test.ts:9, 25, 112` |
| Harness passes the parent env through (so `set NATIVELY_ARCHIVE=1` reaches the app) and kills with `/F` | `interview60.run.mjs:292, 207` |

## Blocking

### B1. The KEEP ruling is not in the body, and "30 s of recorded audio" is undefined and not computable on the crash path
- Evidence: Ruling RR4 = KEEP ("transcript lines OR answers OR at least 30 s of recorded audio"). The body still says the
  opposite: D10 ("0 transcript lines and 0 answers = not an interview: staging deleted"), R9 ("content gate, D10"),
  R10 ("row without content -> skipped, deleted"), InterviewArchive test 4 (expects deletion), and the log line
  `skipped ... reason=no content (0 transcript lines, 0 answers)`. A Sonnet implementer working test-first implements test 4.
- "Recorded audio" is ambiguous: the writer PADS the timeline with zeros (R4), so every meeting longer than 30 s has
  wavSec >= 30 on both tracks and the gate would never fire. The meaningful reading is "received non-zero audio"
  (speech + hangover frames), which is what proves capture was alive while STT was dead.
- On the crash/quit path `recording.json.closed` is false and the stats are "lost" (R8 manifest rule), so a stats-based
  count does not exist where the KEEP case matters most.
- Fix: rewrite D10/R9/R10 and the `skipped` line: keep when `transcriptLines > 0 || answers > 0 || nonZeroSec >= 30`
  on either track, where `nonZeroSec` = samples of non-zero chunks written (exclude padding and keepalive zeros).
  Define its source: closed recording -> the writer's new `nonZeroSamples` stat; unclosed -> count by streaming the WAV
  after byte 44 in 640-byte frames (async `createReadStream`, stop at 30 s). Replace test 4 with: (4a) 0/0 + 10 s
  non-zero audio -> skipped+deleted, `reason=no content (0 transcript lines, 0 answers, <n> s audio)`; (4b) 0/0 + 31 s
  non-zero audio -> archived, manifest failure-free, counts 0/0; (4c) same as 4b via the sweep with `closed:false`
  (WAV scan path); (4d) 0/0 + 60 s of padding-only zeros -> skipped (proves padding does not count).

### B2. Section 7 contradicts the smoke ruling, and the ruled smoke cannot measure the performance gate
- Evidence: Ruling: no user step; smoke = (a) harness + `NATIVELY_ARCHIVE=1`, killed; (b) one scheduled-task start that
  recovers and archives it. Section 7 still has launch C (user-driven, Ctrl+R) and launch B, and V1/V2/V5/V6/V8(C2)/V13/V14
  depend on C. V14 (design point 5 "measure"; D7's gate) reads `syncMsTotal/syncMsMax` from C2's `track closed` lines;
  the only meeting left (A) is killed with `taskkill /F` (`interview60.run.mjs:207`), so it never writes `track closed`,
  and its manifest stats are null by R8. The ruled smoke therefore reports no main-thread cost at all.
- Fix: (1) Rewrite section 7 to exactly A (harness, forced on, killed) + R (scheduled-task follow-up start, e.g. modelled on
  `recovery-start.cmd`, harness env so `mode=off reason=harness`, killed after recovery + sweep finish), and re-derive
  V1-V17 for A only (V5/V6 dropped, V8 A only, V2 = 1 final folder by=sweep, `.staging` empty except R's own nothing).
  (2) Make the cost observable on a killed meeting: the writer logs a periodic line every 3000 chunks (~60 s)
  `[Archive] track stats meeting=<id> track=<t> wavSec=... chunks=... syncMsTotal=... syncMsMax=... backlogMaxKB=...`
  (one console.log per minute per track; add to the exact-lines block and to R4 test 10). V14 then reads the last
  such line per track of A. (3) Add to section 8: Ctrl+R live path, Stop path, graceful-quit path and `reason=default`
  are unit-tested only (see I7).

## Important

### I1. R9 step order renders interview.md before the logs it reports, and does expensive work before the content gate
- Evidence: R9 order = wav -> gzip -> readMeeting/gate -> md/json (with `logs` = "what this job copied") -> copy debug
  log -> diag slice. The md header prints `Logs copied`, `Logs missing`, `verbal-diag.meeting.log: N line(s)`
  (`export-interview.mjs:248-250`), which are not known yet. The value of `logs` for the archive is also unspecified
  (the script's `copied` names are `LOG_FILES` entries; the archive copies only `natively_debug.log` and never the whole
  `verbal-diag.log`).
- Fix: order = fixWavHeader both -> readMeeting + content gate (B1) -> gzip -> copy debug log -> diag slice -> md/json ->
  manifest -> rename. State `logs = { copied: ['natively_debug.log'] or [], missing: [] or ['natively_debug.log'],
  sliceLines: <n> or null when verbal-diag.log is absent }`, and pin it in test 1 and test 6 (md header lines asserted).

### I2. Zero-padding is unbounded: one huge Buffer on the main thread, then the backlog cap kills the track
- Evidence: R4 writes `deficit` zero samples in one go, and `close()` pads "up to round(durationMs*16)". Real cases: the
  mic dies for good after `_micRecoveryAttempts` (`main.ts:1833`) at minute 10 of a 60-min meeting -> close pads 50 min
  = 96 MB allocated and written in one call at Stop; a laptop sleep / NTP step forward of > 262 s mid-meeting -> one
  pad > 8 MiB -> `writableLength` over `BACKLOG_MAX_BYTES` -> track FAILED for the rest of the meeting although the disk is
  fine. `atMs = Date.now()` (R8), so clock steps are not handled (backward steps are harmless: zero chunks are dropped,
  non-zero are kept).
- Fix: pad from one shared 1 s zero Buffer in slices; in `write()`, count padding against the cap only if it is not
  pure padding OR cap a single gap (e.g. > 10 min -> pad 10 min max and record `clockJumpSec` in stats + one log line);
  in `close()`, await `'drain'` between slices (close is off the audio path). Add tests: (11) close(3_600_000) after
  10 s of audio -> no FAILED, wavSec 3600 +- 0.02, peak `writableLength` <= 8 MiB, no single write > 32 000 bytes;
  (12) a chunk with `atMs` +20 min after the previous one -> track not failed, documented clamp applied. Add the clock-jump
  behaviour to section 8.

### I3. A re-run of a half-finished archive job (quit or kill during archiving) is not specified to be idempotent
- Evidence: R9 gzips `prompts.jsonl` then deletes it; md/json/manifest are written into staging; rename is last. A quit
  in the middle leaves: partial `.gz` + raw (re-gzip must overwrite, not append), or `.gz` complete + raw deleted (the
  sweep must not record `prompts: missing`), or `logs/` half copied. Test 12 covers only a failed rename.
- Fix: state per step "re-run safe": gzip writes `prompts.jsonl.gz.tmp` then renames over `.gz`, and the raw file is
  deleted only after that rename; if raw is absent and `.gz` exists, the step is a no-op; md/json/manifest/log copies
  overwrite. Test 13: staging with a truncated `.gz` + raw -> sweep -> gz valid with all lines; test 14: staging with
  `.gz` only -> sweep -> no `prompts` failure.

### I4. Lifecycle events for an id without an open recording are unspecified
- Evidence: `stopMeeting` uses `this.activeMeetingId ?? crypto.randomUUID()` (`MeetingPersistence.ts:122`); a second Stop
  (double click / duplicate `end-meeting` IPC, `ipcHandlers.ts:2317`) produces `stopped(<random>)` or `discarded(<random>)`
  and then `saved(<random>)`. R8 would log `skipped ... shorter than 1 s` for a meeting that never existed and enqueue
  `archive(<random>,'stop')` with no closing promise and no staging folder.
- Fix: R8: `stopped/discarded/saved/rotated/quitting` for an id that is not the open recording (and, for `saved`, has no
  closing promise) are ignored silently. Test: stopped+saved for an unknown id -> no folder, no log line, no throw, and
  the real open recording (if any) untouched.

### I5. Two meetings in one session / a new meeting while an archive job runs: no test
- Evidence: the reviewer prompt's states; R8 keeps a single "open recording" slot and a module-global prompt sink
  (`setPromptArchiveSink`), the job queue runs gzip/copy asynchronously while `started(B)` can already have fired.
- Fix: test 15: started(A) -> audio -> stopped(A) -> started(B) -> saved(A) (job runs) -> B audio + a prompt during A's
  job -> stopped(B) -> saved(B) -> two final folders, A's prompts and WAV contain nothing from B, `ownedThisProcess`
  = {A, B}, `whenIdle()` resolves once.

### I6. The diag slice reads the whole, ever-growing verbal-diag.log and splits it on the main thread
- Evidence: F5 says append-only, 4.4 MB now; nothing rotates it (`WhatToAnswerLLM.ts:14`, `routerDiag.ts:4`,
  `verbalStreamFilter.ts:15`). R9: `fs.promises.readFile` then `sliceDiagLines(lines)` -> the read is async but the
  `split` + regex over the whole file is one synchronous slice that grows with every hour ever logged, right when the
  user may be starting the next meeting. V14's `archived syncMs <= 500` will eventually fail.
- Fix: stream the file with `readline` over `createReadStream` and apply the same window/continuation rule line by line
  (keep `sliceDiagLines` pure for the shared format; add a tiny streaming wrapper), or record `fs.stat(diag).size` at
  `started` minus a 64 KB pre-roll and read from there. Either way state the bound.

### I7. Under the smoke ruling, several new paths get no live exercise; the brief must say so (rule 7)
- Evidence: the ruled smoke kills with `/F`, so it exercises only record + crash + sweep with `reason=NATIVELY_ARCHIVE=1`.
  Not exercised live: Stop path (`saved` -> `by=stop`, `track closed`, `fixWavHeader` at close), graceful quit
  (`quitting` -> `abandon()`), Ctrl+R split, `mode=on reason=default`, the mic tap on a reconfigured/recovered capture.
- Fix: list each in section 8 as a residual risk. Cheap, no-user option for the quit path: end launch A with `taskkill`
  WITHOUT `/F` (window close -> `window-all-closed` -> `app.quit()` -> `before-quit` -> `saveActiveMeetingOnQuit`,
  `main.ts:3952-3968`) if the controller wants it; the Stop path stays unit-only unless the controller accepts a
  dev-only stop trigger (not proposed here: new code beyond the design).

## Minor

- M1. Say the WAV 4 GiB ceiling: 32 000 B/s -> 4 GiB at 37.3 h; unreachable for an interview. Also the 10 MB debug-log
  size rotation is ~17 h at 0.57 MB/h (RR5 already).
- M2. Windows `rename` of a directory fails with EPERM/EBUSY when AV or the search indexer holds a just-closed file;
  the sweep retries next start, but V16 ("0 FAILED") can fail spuriously. Either 3 retries x 200 ms in the rename step
  or accept and say so in V16.
- M3. The stop-path `logs/natively_debug.log` is a snapshot up to archive time, not "the full debug log of the session"
  (design 3); the session continues. Add to RR6.
- M4. `getMeetingExportRows` returns null for "DB not open", "no row" and "TEXT start_time"; the `no-db-row` failure
  reason should say which (the corrupt-DB history makes "DB not open" plausible). Return a reason or log it.
- M5. YAGNI: `pid` in `recording.json` is never read (ownership is `ownedThisProcess`); drop it. `readAppCommit` returns
  "unknown" when launched from a git worktree (`.git` is a file); fine, but say it (V13 assumes MAIN).
- M6. RR2 should name the second distortion: a main-thread stall > 2 s during speech inserts a fake >= 2 s gap inside the
  speech (burst after a non-zero chunk exceeds `GAP_ALWAYS_PAD_MS`), realigned at the next silence.
- M7. If `processAndSaveMeeting` fails, the row keeps the placeholder title "Processing..." (`MeetingPersistence.ts:103`)
  and `saved` still fires (the method never rejects), so the folder is `..._processing`; mention or slug it as untitled.
- M8. The startup sweep's gzip/copy share libuv's 4-thread pool with the audio write streams and `dns.lookup` of the
  answer path; small per-task, but a new meeting started during a big sweep is the case V15 would not see. Note it.
- M9. R8 test 1 asserts `interview.md === renderInterviewMarkdown(...)` with the same function: tautological unless the
  `logs` argument is pinned (I1); R1(c) carries the real identity proof.

## Answers to the reviewer checklist
- Faithful to design + rulings: yes in architecture; NO in text for the two rulings (B1, B2).
- Facts: all checked claims true (table).
- Testability: strong for R1, R3, R4, R5, R6; missing states listed in B1, I2-I5. Tests would fail without the feature
  (R1(c) identity, R4 1-9 numeric, R6 events, R8/R10 folder contents).
- Hot path: per-chunk work is bounded (resample 960 samples, zero scan, one stream.write, try/catch, early return
  without a recording). Risks: I2 (single huge pad), I6 (diag split), sync `mkdirSync`/`writeFileSync` in `started()`
  on the meeting-start IPC path (a few ms, acceptable; keep `rotated`/`stopped` rewrites async).
- Over-engineering: small (M5). Staging + one sweep is the simplest correct crash design; keep it.
- Sonnet-executable: yes after B1/B2/I1-I4 are written into the body; today test 4 and section 7 would send it the
  wrong way.
