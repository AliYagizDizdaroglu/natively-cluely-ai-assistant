# Review of T1 fixes, T2, T3 (Opus): 964ea6bd, 3befdbfc + e2d288e7, 6d6288a9

| Part | Verdict |
|---|---|
| (a) router session, 964ea6bd | **FIX FIRST** (one line, before T6 connects the spotter) |
| (b) version switch, 3befdbfc + e2d288e7 | **OK** |
| (c) `markSpotted`, 6d6288a9 | **OK** |

Method: read by commit; tests and probes in a scratch copy of 964ea6bd (fake sockets and clock). No API call, no app.
Tests: 32 files, 686 passed, 66 skipped (existing skips); the two UI files, 27 passed (their first try failed to load: a config file was missing from my copy).

## Must fix
**A1. A `session` listener that throws ends 4 Live for the meeting.** `LiveRouterSession.ts:306` emits without a guard. On a close, `handleClose` runs `setUp(false)` (:604) before `scheduleReconnect` (:615); the throw skips the reconnect.
- Probe: listener throws on `closed`: 1 connection after 2 min. Control: 2 connections after 5 s. `dropSession` (:390-391) has the same order.
- S3 closed this for `spot` and `spotVoid` only. T6 puts the spotter on `session` too, in Version 1 as well (T6 brief: the option is given in both versions).
- Fix: send `session` through the same guarded emit. Test: throwing listener on `closed`, then a reconnect. It needs a bug in the listener to happen; nothing brings 4 Live back if it does.

## (a) Earlier findings
| Finding | State |
|---|---|
| M1 retry of a refresh | Closed: after 5 s or at the end of the back-off; cleared on stop, swap, close, newer refresh |
| S1 split question | Closed for gaps under 5 s, unless the new session has already waited 20 s |
| S3 throwing listener | Closed for `spot`/`spotVoid`; open for `session` (A1) |
| S6 test gaps | Closed (tests read and passing; I did not repeat the breaks) |

**Can the longer quiet rule leave the app without a session?** No: the old one stays open and fed until the swap.
| Case | Result |
|---|---|
| Server ends the live session (age limit) while the new one waits | takes over at once: `up, promoted` |
| Session stuck speaking | replaced at 8 s, also during speech |
| Noise bursts every second, 10 min, `silent` refresh | live session kept; 6 extra connections; two open for 240 of 600 s (40 s open, 60 s closed, repeating) |
| New session cannot be set up | closed after 10 s |

**Should fix (not blocking)**
- **A2. A session that makes no calls waits longest.** For `spoke` and `silent` the 3 s wait for a call (:522) always applies, so after 20 s it needs 3 s of quiet, not the 2 s the comment (:514) states. Swap time after a spoken turn, 3 s of talk between pauses:

  | Pause | Version 2 | Version 1 |
  |---|---|---|
  | 1.5 s | skipped at 40 s | skipped at 20 s |
  | 2.5 s | **skipped at 40 s** | 0.5 s |
  | 3.5 s | 21 s | 0.5 s |
  | 4.5 s | 24 s | 0.5 s |
  | 6 s | 3.5 s | 0.5 s |

  Meanwhile the old session may speak again, and each miss costs a Groq request. Smallest fix: Version 1's 2 s quiet when the reason is `spoke` or `silent`; it has no calls to protect.
- **A3. The retry never slows down** (:242). A new session that keeps failing for a non-quota reason is tried every 5 s: 61 connections in 5 min with a healthy live session. Quota failures do back off. The normal reconnect uses 15 s after 3 tries; do the same.
- During the wait there are three Live sessions on one key (3.1, 4 Live, the new one), now up to 40 s instead of 20 s. The key's limit was not tested.

## (b) Version switch
- **Every combination is right:** environment (unset, empty, 1, 2, junk) x saved (none, 1, 2, "2", junk, null) x reason (none and each). Only the environment can throw. The damaged *file* loads as empty = Version 1, `default`.
- **A saved 2 never stops the app:** right by reading; the reasons do not change during a run, so a click cannot throw either.
- **Back to Version 1:** always one click, also from a fallback (it then clears the note). Exception by design: with `NATIVELY_PIPELINE=2` the row is disabled and says so; the way back is a restart without it.
- **Version 1 unchanged:** nothing acts on the choice yet. New by brief: one start-up line, `pipelineVersion` in the setup info, the Settings row.
- **Fallback, what the user sees:** a plain sentence in Settings, one in the Live tooltip, `fallback=` in the log.

**Small**
- B1. If settings.json cannot be written, `set` still reports success (SettingsManager.ts `saveSettings` only logs): a user who chose Version 1 gets Version 2 after a restart. Older behaviour of all settings, but this is the safety switch. Cheap answer: read the file back, or show a note.
- B2. The tooltip shows the raw code, e.g. "(revive-off)" (LiveModeToggle.tsx, `title`); Settings already has plain sentences.
- B3. For T6: the setup info is written with the version of that moment, and has no fallback reason. After a mid-meeting switch only the log has the truth.

## (c) `markSpotted`
- **Random test:** 20,000 meetings, 22,920 marks. Turns dispatched twice: 0. Marked turns with words never dispatched: 0. Refused calls that changed the turn's snapshot or next timer: 0. 601 marked turns had no words and closed `nothing-heard`, as today. A deliberate break (reopening a dispatched turn) made the test fail.
- Answered, sealed, replaced, closed, closing: nothing changes. A late "no" after a mark is dropped. The rest of the machine is untouched.

**For T6 and T4**
- C1. **After `marked`, tick at once.** A parked turn's next own timer is the 8 s fail-safe (probe: 8000 ms). The T6 brief asks for the tick; pin it with a test.
- C2. A marked turn without words can be replaced by an older declined turn: `rescueLive`/`rescue` look only at finals and live text (:424, :658). Probe: mark on turn 2, a 3.1 report revives turn 1, turn 2's words go out as a correction of turn 1. With or without the mark the result is the same. The words are not lost there, but the mark is. The window is very small (the call must beat the final, and the report must fall between them). The spotter should drop its mark when `turnIs` shows an older id.
- C3. A turn whose only final is blank would be dispatched with empty text (probe). Deepgram and the other speech services read here drop empty text, so it is not reachable today by what I read.

## Not checked
- Real 4 Live, real audio, how many Live sessions one key allows.
- The look of the Settings row in the real window; its height in the popup.
- Rescue and 3.1 reports inside the random test (only the single case in C2).
- Type check (the shared tree has other agents' work); the full suite. main.ts wiring does not exist yet.
