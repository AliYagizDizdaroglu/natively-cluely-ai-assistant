# R3b review (Opus) - fix/record-robust, 16196522..b3518c3d

**Verdict: TEST OK (rec1/stop1 can run). MERGE NOT YET: M1-M6 first.**
Audio, gap filling and log preservation are sound. The dot is not: it gives false alarms in a normal interview, and it says "Recording" when nothing has arrived.
Checked: code read; built writer/archive driven with synthetic audio; 23 valid mutations, all reverted (tree clean at b3518c3d); 111 affected tests pass. App not started; the full suite was not rerun.
Paths: IA = electron/archive/InterviewArchive.ts, ATW = electron/archive/AudioTrackWriter.ts.

## Must fix before merge

### M1 (high) False alarms in a normal interview - IA:21-22, 256-261
Reproduced: both sides heard, then a 20 s answer with idle loopback -> amber "no audio arriving from the interviewer". User listens 130 s -> amber "no sound from you for over 2 min". An amber that is usually wrong will be ignored.

**The coordinator's measurement, checked against rec0/stop0 log counts:**
- Conclusion right for the INTERVIEWER: chunks stayed at 1348 from the last checkpoint to the close (stop0/rec0 meeting 58d59b), and in 477093 the track was at 163.4 s when the mic was at 180.0 s. `native-module/src/speaker/windows.rs` says the same (no events in silence).
- Padding is NOT evidence of missing chunks: silence sends 20 ms per 100 ms, so 80% of any silence is padding.
- The MIC never goes idle: 2334 chunks in 180 s with 16.9 s real = about 9 zero chunks/s through the silence. So a stalled mic is a reliable signal and should be kept.

**Smallest rule:**
| Track | Green | Amber | Red |
|---|---|---|---|
| Interviewer | once real sound was heard | not heard yet | write failed, or capture error with no chunk since (M2) |
| You (mic) | once real sound was heard | not heard yet | write failed, capture error with no chunk since, or no chunk of any kind for 15 s |

Delete QUIET_MS; apply STALL_MS to `me` only, counted from the start of the recording when no chunk ever came (allow ~30 s there for device init).
**Cannot detect (say it in the tooltip or report):** loopback that dies silently or keeps listening to the wrong output after a device change (L1), since windows.rs logs read errors and continues without telling JS; a mic muted after it was heard; the wrong mic picking up room noise. Optional: add the fact "last heard 6 min ago" to the green tooltip, with no colour change.

### M2 (high) "Recording: ..." while nothing arrives, and known capture errors never reach the dot
- `ArchiveDot.tsx:8` labels amber "Recording". With no chunk at all for 10 min the status is still "Recording: no sound from the interviewer yet; no sound from you yet" (reproduced). No WAV file exists at that point: it is opened by the first chunk.
- main.ts knows about failures but does not tell the archive: capture 'error' (main.ts:1872, 1931), recovery exhausted (3 tries), pipeline start failed (2225, broadcast that nobody listens to).
- **Fix:** `captureError(track, reason)` on InterviewArchive, called from those three places; red until the next chunk of that track. Do not clear it on "restarted successfully": native start is asynchronous, so that line proves nothing. Clear to "restarted, waiting for sound" (amber) at most. Label amber "Waiting for sound" when a track was never heard.

### M3 (medium) A late start is invisible afterwards - IA:321-326, 440
After a failed start + retry, audio and timestamps DO line up (first sound at 64.98 s, expected 64.98). But the minutes before the retry become ordinary zeros, the dot turns green, and the manifest has no failure: later analysis reads lost audio and lost prompts as silence.
**Fix:** on a retry store `recordingStartedAtMs` + the start error in recording.json; add it to manifest `failures`; tooltip "recording since hh:mm".

### M4 (medium) The live update of the dot is not tested - IA:285
Replacing the 2 s timer's callback with a no-op leaves all 50 archive tests green: tests call `refreshStatus()` by hand. Without the timer the dot would keep its first state all meeting.
Also surviving:
| Mutation | Result |
|---|---|
| retry starts at "now" instead of the meeting start (IA:440) | survives: only the length is checked, not where the sound is |
| prompt failure not shown (IA:252) | survives |
| retry loses the diag offset (IA:319) | survives |
| waiting chunks overtake a second long hole (ATW:160) | survives (behaviour itself is right: 25 of 25 chunks correct in my run) |
| no cap on speech waiting behind a silence (ATW:104) | survives |
| replay STALE_SEC limit removed | survives |
| failed colour = recording colour | survives |
**Fix:** a fake-timer test (feed audio, advance 2 s, expect the broadcast), a sample-position assertion in the retry test, a prompt-failure status test, a two-hole test. The rest are optional.

### M5 (medium) `buildOlderThanHead` can be falsely true - main.ts archiveSetup, IA:454, 470
The setup is re-read every 60 s and at close. Other sessions commit in the same checkout, so one commit during the interview marks a fresh build as stale; a rebuild mid-meeting hides a stale one. `appCommit` is from app start, so the two disagree.
**Fix:** compute builtAt, headMovedAt and the flag once, beside `appInfo` at construction.

### M6 (medium) archiveReplay: privacy and lost hand work - archiveReplay.mjs:67, 118-124
- A second run silently overwrites the hand-checked `replay.questions.draft.mjs` (reproduced). **Fix:** refuse if an output file exists.
- Only git repositories are refused. The usual place, `Desktop\natively-lab`, is synced by OneDrive, which the archive avoids on purpose. **Fix:** also refuse a path under OneDrive.

## Lower
- **L-a Colour only (low-medium):** green, amber and red are the same shape; the words exist only as tooltip/aria-label, and the tooltip does not work in mouse passthrough. Put "!" in the red dot, and give amber a different shape.
- **L-b Clicks (low), ArchiveDot.tsx:36:** the 10 px dot lies over the logo button's corner and swallows clicks there. Put the `title` on the button and `pointer-events-none` on the dot, or call onLogoClick.
- **L-c (low):** dot is green on arrival in memory, not on disk: a stalled disk stays green until 8 MiB (~262 s). Red at ~1 MiB queued would be ~30 s. A failed checkpoint and a failed close are not shown either.
- **L-d (low):** `requestedInput/Output` is read at start before `reconfigureAudio` runs, so a crash in the first minute records the previous choice. Later checkpoints correct it.
- **L-e (low):** the second restart copies the same log again as `.log.1` (two identical files). Skip when a kept file already has the wanted header.
- **L-f (low):** device listing is a synchronous native call before the overlay's session reset, once per run. Duration unmeasured: time it in rec1, or defer it to the first checkpoint.
- **L-g (low):** `--out --force` uses "--force" as the folder name.

## By question
1. **Dot states**
| State | Shown | True? |
|---|---|---|
| off / archive disabled | hollow, reason in the text | yes |
| starting | amber "Recording: no sound..." | label wrong (M2) |
| recording | green | yes on arrival (L-c) |
| no sound yet, either side | amber | yes; label (M2) |
| quiet later | amber | false alarm (M1) |
| track dead: write error | red | yes |
| track dead: capture error | amber at best | no (M1, M2) |
| start failed | red | yes |
| retried | amber, then green | yes, but the loss is not said (M3) |
| Transcription switched off | unchanged | yes: capture and archive continue |
| stopped / second meeting | off, then fresh | yes (off is shown while the files are still closing) |
| renderer reload | asks main; a newer broadcast wins | yes |
| Ctrl+R | off then amber in one tick | yes |
   Size: absolute, inside the logo wrapper, so no layout growth by reading the code. Focus: a span, none. Clicks: L-b. Not seen on a real overlay.
2. **Slow or throw:** nothing found that throws into the audio or answer path. Status sends only on change, off the audio path, guarded. The retry is guarded and small. Alignment after a retry is right.
3. **Gap filling: correct.** Chunks fed in real time during the fill:
| Gap | Fill | Wrong samples | File | Event-loop delay max |
|---|---|---|---|---|
| 12 s | 21 ms | 0 | 1 MB | 20.5 ms |
| 1 h | 0.4 s | 0 | 115 MB | 20.0 ms |
| 10 h | 7.9 s | 0 | 1.15 GB per track | 6.6 ms |
   Stop during the fill: correct. Quit during it: speech kept but early on the timeline (as reported). One track only; the app would fill two. A forgotten 10 h sleep costs 2.3 GB: acceptable, but nothing says so. This path also runs after every interviewer silence over 10 s, not only after sleep.
4. **Crash logs: correct.** Three restarts keep the log; an archived meeting is untouched; 20 MB copied in 26 ms (cached). It runs after the single-instance lock.
5. **Manifest setup:** no listed name can hold a secret; NATIVELY_API_URL and the TOKEN-named timeout are left out. NATIVELY_LLAMA_EXE / _MODEL can hold a path with the Windows user name, and device names can hold a person's name. Local folder only: acceptable.
6. **Replay: item fields fit, the file does not work in the readers yet.** Run against the real ones: `interview60.prompts` matches 0 questions, the judge attributes to "?", `computeRun` throws on NaN. All need `playedAt`/`startedMs`. Refusals work (missing/short WAV, unclosed, no lines, git).
   **Still missing for an end-to-end replay:**
   - a "play this WAV" mode in interview60.run.mjs that writes startedAt, startedMs, playedAt, startDebug, startDiag, endedAt;
   - a bypass for `computeOffsets` / `wavMismatch`, which need one 24 kHz clip per question, while this WAV is 16 kHz;
   - a roster.mjs entry; the bank also drops the silence before the first question, so offsets rebuilt from it are wrong;
   - hand-checked texts, small talk marked as not a question, expected answers for grading;
   - screen captures and the user's own speech are not replayed.
   The header comment "the player adds startedMs / playedAt" describes a player that does not exist: say so there.
7. **Tests:** real for gap content, held chunks, quit, close, log preservation, retry happening, refusals (15 of 23 valid mutants killed, 8 survived). Holes in M4. The wiring tests only match source text.

## Not covered
Real overlay, real sleep, real device loss, device-listing time, disk stall, a real archive in archiveReplay.

# Re-check (Opus) - b3518c3d..952273ef

**Verdict: MERGE OK.** M1-M6 are fixed. No new must-fix.
Run by me: 129 affected tests pass; tsc electron 6 known errors, root 0; tree clean at 952273ef. Full suite (3356) is the builder's number, not rerun.

| Item | Result |
|---|---|
| M1 dot rules | As ruled: green once heard; red on a write/capture error or mic stall (15 s, 30 s if it never started). The interviewer has no time rule |
| M2 capture errors | Wired in both error handlers, both default-device failures and the pipeline-start failure; cleared by that track's next chunk or the meeting's end. Amber says "Waiting for sound" |
| M3 late start | In the manifest (`recordingStartedAtMs` + a `start` failure) and on the dot |
| M4 mutants | All 8 former survivors now caught, plus 10 new ones on the new rules: 18 of 18 |
| M5 build info | Read once at construction |
| M6 replay | Refuses existing outputs and OneDrive paths |
| Audio / answer path | Per chunk only one Set size check (and a delete after an error). Status work stays on the 2 s timer or a capture error, guarded |

**Accepted behaviour, worth knowing:**
- After a recovered interviewer capture the dot stays red until the next sound from that side. If the interviewer is silent, that can last a while. It follows the rule (a restart line proves nothing).
- After a sleep the mic can show red for a moment, until its first chunk.
- A failed microphone in the default setup path (main.ts "Failed to setup System Audio Pipeline") sends no capture error; the 30 s mic rule catches it.

**Not covered:** the dot on a real overlay, real device loss, real sleep, device-listing time (now logged: read it in rec1), silently dead or wrong-device loopback (green stays), capture errors not in the manifest. The main.ts wiring tests match source text only.
