# Deepgram backup (option B): build report

Branch `feat/stt-backup` (from 54f94bdd), worktree `C:\Users\sotka\natively-wt\early-lookup`. Not pushed, not merged.

| Commit | Part |
|---|---|
| c8cfcb48 | A: Deepgram repairs |
| b87e9350 | B: handover |
| 66ccbe6c | C: System Audio line + takeover log |
| 8e90def3 | D: fault drill |

Final run: 45 test files, 740 tests pass (`electron/audio`, `electron/main.*`, `faultDrill*`, `electron/archive`, `src/components/ui`; not the whole repo suite). tsc root 0 errors, electron 6 (the known ones).

**No independent review was done** (COMMON.md: no subagents). The global rule wants a fresh Opus review before this is merged.

## What was built
- A, `electron/audio/DeepgramStreamingSTT.ts`: real error message; 401/402/403 = refused, retry every 60 s; 10 s handshake limit; after 10 tries one "giving up" then a retry every 30 s; a non-1000 close emits `reconnecting`; silence watch (`notifyVoice`, `onSilent`: 3 s after a stop, 4 s in speech, one restart per 30 s). New events: `socket`, `alive`, `silent`, `reconnecting`. Every abandoned socket is made stale first. `main.ts`: refused is fatal at once, `reconnecting` is broadcast (never over `failed`), leaving Auto ends the open voice segment.
- B, `electron/audio/sttBackup.ts` (pure, clock injected): per-utterance decision, merge (`mergeHeard`), held finals. `LiveRouterSession.ts` emits `heard` (tool mode only). `main.ts` `createSTTProvider`: one handler `onTranscript` for Deepgram's finals and the backup's; `onInterviewerAudio` and `restartSystemCapture` feed the voice edges. Off switch `NATIVELY_STT_BACKUP=0` (in `setupInfo.ts`).
- C: `stt-status` carries `note`; `RollingTranscript.tsx` shows it in place of "Reconnecting" / the error title, no click. Log: `[SttBackup] takeover reason=... dg_words=N live_words=N added_words=N`.
- D: `stt-drop`, `stt-mute`, `stt-hang`, `stt-refuse` in `faultDrill.ts`; `DeepgramStreamingSTT.drill()`; `armFaultDrill` in `main.ts`.

## States and whether they were exercised
| State | Unit test | Real SDK, local server, Electron's Node |
|---|---|---|
| Refused 401 | yes (401/402/403) | 401: yes |
| Handshake hangs | yes | yes (10.0 s) |
| Silent after a voice stop | yes | yes (restart, reopened) |
| Silent during speech, rate limit, STT channel off | yes | no |
| Give up, 30 s retries, 60 s refused retry | yes | no (too slow to run) |
| Healthy stops | yes, 20 utterances through the real class + handover: 0 words entered | 3 stops, no restart (no handover) |
| Drill drop / mute / hang / refuse | yes | yes, each |
| Socket down / broke mid-utterance / silent takeover, held finals, 4 Live down, flush, reset | yes | no |
| Status line, both colours, both down | yes (module + React) | no, never seen in the app |
| `main.ts` wiring | pinned on source text only | no |

## Tests first, and mutants
- Seen failing before the code: repairs (17 of 22), B wiring and `heard` (8), UI (2), drill (7).
- NOT seen failing first: the handover module's first 32 tests (written together with the module). Mutants calibrate them.
- Mutants: repairs 18, handover 23 + 3, B wiring/port 6, drill 5. Survivors on first run (repairs 2, handover 3) each got a test or a simplification and were then caught. No mutant was run on the `main.ts` or UI source pins.

## Rulings (design wrong or silent)
1. **Utterance** = our detector's segments joined over pauses under 800 ms (4 Live's `silenceDurationMs`). Our detector's hang is only 250 ms, so one segment is not one 4 Live text.
2. **Healthy rule** = a Deepgram message after the voice stopped. 4 Live's text waits for it or for the silence rule; with neither it is dropped after 8 s.
3. **Suggest mode** has no detector: socket state alone decides (down now, or down since 4 Live's last text).
4. A **1000 close** reports nothing: it reconnects on the next chunk, and an amber line until the next words would be a false alarm.
5. **Silence counts only if audio was written** to Deepgram since the voice started. Without this, the STT toggle off would restart the socket every 30 s.
6. Audio piled up during a retry wait is dropped when the retry fires, not only when it is scheduled. With 30-60 s waits it would be replayed and doubled.
7. Refusal message starts with the status code, so the existing mapper reads 401/403. 402 has the same line on the card.
8. Merge: longest tail of 3+ Deepgram words, first occurrence in 4 Live's text (a repeat over a loss).
9. **3.8 Live router** (by env) gives no backup: its transcript arrives in pieces and is unmeasured.
10. 4 Live's words are dropped while the interviewer STT toggle is off.
11. Part B's module already holds the status logic; part C wires it.

## Porting to Version 2
- Copy `sttBackup.ts`, `DeepgramStreamingSTT.ts` and their tests as they are.
- **Order:** `heard` is emitted in `LiveRouterSession.handleMessage` before the tool call of the same message. The port's listener must be synchronous and run before the spot event. `main.sttBackupWiring.test.ts` and the `heard` test pin it.
- **That order is not enough in one case:** with the socket open but not yet known to be silent, the words arrive at the silence rule, about 3.25 s after the stop, AFTER the spot event. A port's spotter must accept a spot with no words yet. Words are immediate only when the socket is down or already known silent.
- Held finals are stopped in the transcript handler. Any second V2 listener on `transcript` that feeds text must pass the same `backup.final()` gate, once per final.
- `liveUp` is tied to `ROUTER4_MODEL` in `startRouterSession`; if V2's spotter uses another session, feed `heard` and `liveUp` from that one.
- Voice edges come from the Auto-mode detector.

## NOT covered
- No app start, no real Deepgram, no real 4 Live: its transcript timing and text through this app are untested; the lab probe in DESIGN.md has not been run.
- A takeover followed by Deepgram flushing that audio more than 3 s later (slow handshake) can double words.
- Suggest mode, first utterance after the start-up socket restart: 4 Live's text may be added again if it does not match Deepgram's last 3 words.
- An utterance whose 4 Live text never matches Deepgram's words (numbers written differently) is added whole: a repeat, not a loss.
- With Live mode off (or 3.8), any Deepgram drop shows the red "No transcript" line. Literal reading of "both down"; change if you want the old amber there.
- While the line is amber or red the rolling bar hides the words, as it did before for any non-connected state. 4 Live's words still reach the transcript and answers.
- Deepgram's behaviour when credit ends mid-call is still unknown.
- The old 5 s backoff-reset timer in the Open handler checks `isOpen`, not the socket; left as it was.

## Commit trailer
The commits say `Co-Authored-By: Claude Opus 5.6`, as COMMON.md prescribes; the builder was actually Sonnet 5.6. Amend before merge if that matters.

## Review fixes (second round, after the Opus review and the lab probe)
This section replaces anything above that it contradicts. No re-review has been done.

| Finding | Fix |
|---|---|
| HIGH 1 ordinary connect counted as broken | `socket` closed no longer breaks an utterance. New class event `lost` (socket failed, or audio thrown away) does. A 1000 close counts only with speech or a stop in flight. |
| HIGH 2 a click restarted a healthy socket | One unanswered stop never restarts: it emits `unanswered` (4 Live's text stands in for what had stopped). Restart = two unanswered stops, or one then 4 s of speech with no message. A segment under 500 ms (hang included) is no strike. |
| MED 3 interim counted as an answer | Only a final answers a stop. |
| MED 4 late flush doubled words | For 10 s after a takeover a Deepgram final repeating its words is dropped; audio still waiting for a socket is discarded at the takeover (`dropBacklog`). |
| MED 5 card | Amber while reconnecting; red when refused, or given up with 4 Live expected and down; cleared by the reopen. Live off: amber "Deepgram reconnecting". The transcript bar stays while amber. |
| MED 6 | `NATIVELY_STT_BACKUP=0` also switches the silence watch off. |
| LOW 7 / LOW 8 | A late text after an answered utterance is dropped; held finals are flushed at meeting end. |
| Tail opening its own turn | Small join: a merged tail is marked `continues`, `turn.final` makes a follower that sends head + tail, also on a sealed turn (`interviewerTurn.ts`, `follower.ts`). |

**Known limit:** with `NATIVELY_TURN_FOLLOW=0` and a sealed (complete) head question, the tail is still answered alone: the user sees a second row answering only the last part.

**Other limits from these fixes**
- A mute socket is now replaced at the second unanswered stop, not the first (words still arrive from 4 Live in between). The drill `stt-mute` needs two stops to restart.
- Live probe: with a newly silent socket 4 Live's words come about 2 s after its tool call.
- A late Deepgram copy whose words differ from 4 Live's can still double.
- A one-word late copy is never dropped by the content check.
- While the card is red the transcript bar is still hidden, also when 4 Live supplies the words.

**Tests:** the review's repros became `sttBackup.review.test.ts` and `interviewerTurn.backupTail.test.ts`, seen failing first (62 failing with the changed expectations). Mutants on the fixes: 27 + 8; survivors got a test, or the dead code was removed. The repairs and drill were rerun with the real SDK against the local server.
