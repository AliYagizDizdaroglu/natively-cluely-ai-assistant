# Deepgram backup: lab probe of 8e90def3 (26 Dec 2026)

Real Deepgram nova-3 (through a local TCP relay) and real 4 Live (`gemini-4-live`, tool mode), the app's own `DeepgramStreamingSTT`, `LiveRouterSession`, `SttBackup`, `energyVad`, bundled from a frozen `git archive` of 8e90def3 (`src-8e90def3/`), run under Electron's Node. No app window, no sound. The `main.ts` wiring is re-created in `probe.cjs`; the native silence suppressor is ported to JS; audio is stress60.wav clips at 48 kHz (linear upsample).

The calibration run used a bundle built from the worktree; it differs from the frozen bundle only in export variable names.

## Go marks
| Mark | Result | Numbers |
|---|---|---|
| >= 95% of longer words (4+ letters) kept in broken utterances | **GO** | 82/82 (100%) over the 9 broken clips |
| No sentence doubled | **GO** | 0 doubled; 0 repeated 3-word runs; delivered word count = script count on every fault-run clip |
| Words within 1.5 s of the voice stop (3.5 s first silent) | **NO-GO (by 22 ms, 1 of 12)** | 11/12 pass; one at 1.522 s (hang, B08) |
| 0 false alarms | **GO** | 0 takeovers, silent events or restarts in the healthy run, the noise run and the healthy clips of the fault run |

Root cause of the miss: **the service**. With the socket known down, 4 Live's words are delivered in the same millisecond they arrive (with its tool call), so the delay is 4 Live's own latency after the voice stop: 1.16-1.52 s over 10 such deliveries. The design measured 1.1 s typical, 1.2 s slow end. No app or probe delay found.

## Calibration (healthy, 138 s, 13 clips)
- 0 takeovers, 0 restarts, 1 socket. Deepgram final words 163 = delivered 163, 0 from 4 Live.
- Longer words 85/87 (97.7%): Deepgram's own healthy error rate.
- Checker on the same data: clean 0 doubled / 0 lost; a clip doubled on purpose -> doubled=1, repeats=14; a clip removed on purpose -> lost=1, kept 0/10.

## Faults (390 s)
"Back" = fault to socket open. "Words after stop" = last backup words minus the voice stop of that utterance. "vs call" = words minus 4 Live's tool call.

| Fault (clip) | Voice on at fault | Noticed | Back | Longer words kept | Words after stop | vs call | Takeover reason |
|---|---|---|---|---|---|---|---|
| cut (B05) | no (pause) | at once | 1.8 s | 8/8 | 1.35 s | same message, words first | socket-down |
| mute (B06) | no (pause) | 6.7 s (3 s after the next stop) | 8.4 s | 11/11 | 3.28 s (first silent) | **2.0 s after** | silent |
| cut (C05, constant noise) | yes | at once | 1.7 s | 16/16 | 1.30 s | same message | socket-broke |
| mute (C13, constant noise) | no (pause) | 4.0 s | 4.8 s | 12/12 | 3.0 s (first silent), then 1.26 s | **about 2.0 s after**, then same message | silent x2 |
| hang (B08; B09 during it) | no (pause) | 11 s (10 s handshake limit) | 13.7 s | 7/7, 7/7 | **1.52 s**, 1.22 s | same message | socket-down |
| refuse 401 (B12; B13, B14 during it) | no (pause) | at once | 61.8 s (60 s retry) | 6/6, 6/6, 9/9 | 1.16-1.22 s | same message | socket-down |

- Status line: amber "reconnecting" on cut/mute/hang, red "refused" on the 401; cleared at Deepgram's first words (module output; the UI was not seen).
- The first utterance after each recovery was Deepgram's again (0 takeovers on B03, B04, C07, C10, B10, B15, B16).
- 4 Live spoke aloud in tool mode 3 times (none in calibration), one `spoken-stuck` reconnect (0.8 s down) and one skipped rotation. No words were lost by it here. During a spoken turn its tool calls are ignored by the app.

## (a) Does real Deepgram answer a Finalize after a short sound? (384 s)
Yes, every time. All replies carried `from_finalize=true`. Reply = any message within 3 s of the Finalize.

| Sound | Lengths | Seen by app VAD | Answered | Slowest |
|---|---|---|---|---|
| click (flat burst) | 60/100/150/200/300 ms, 4 each | 20/20 | 20/20 | 299 ms |
| cough-like (low-passed noise) | same | 20/20 | 20/20 | 303 ms |
| music chords | 150/300/1000 ms, 3 each | 9/9 | 9/9 | 260 ms |
| music, continuous | 24 s | 1/1 | 1/1 | 68 ms |
| loud hiss | 1 s and 3 s, 2 each | 4/4 | 4/4 | 242 ms |
| steady noise -40 dBFS | 20 s | 1/1 | 1/1 | 249 ms |
| quiet, noise -55 dBFS | 20 s each | not speech | no Finalize | - |

0 silent events, 0 restarts, 0 delivered words, 4 Live heard nothing. The known defect "an unanswered click restarts a healthy socket" did **not** occur: no Finalize went unanswered. The sounds are synthetic.

## (b) Ordinary connect with buffered audio (stop + start, as a sample-rate change does; 10 trials)
- Deepgram heard the first utterance whole in all 10: 83/83 longer words in its own finals.
- Only 5 trials had speech actually buffered (connect at clip start: B01, D07, B06, C07, B03; handshake 0.56-1.88 s). In the other 5 the socket opened before the voice.
- **Known defect (ordinary connect counts as broken), seen in 3 of those 5:** B01 all 18 words from 4 Live (Deepgram's finals held and discarded), B06 6 of 18, C07 all 13. D07 and B03 stayed with Deepgram.
- Doubles: 0. Late flushed finals doubling and "any interim counts as replied": not observed (not forced either).

## Not covered
- Silence DURING speech (the 4 s rule): both mutes landed in a pause and were caught by the after-stop rule. Only the C05 cut hit while the voice was on.
- A click or cough on a socket that is really silent; credit ending mid-call; a real network drop without a close; 402/403; the 30 s give-up retries.
- Human voices and accents, real coughs, the real loopback capture and native suppressor, the app UI, turn machine, recording and `main.ts` itself. Version 2.
- One pass per fault; 12 timed deliveries. 1.5 s versus 4 Live's latency is not a stable pass or fail at this sample size.
- A late Deepgram flush more than 3 s after a takeover (slow handshake).
- Usage: about 19 minutes of Deepgram and 4 Live (more than planned, for questions a and b). One probe at a time; tool mode's rotation briefly opens a second 4 Live session, as the app does.

## Rerun on a fixed commit
    sh build.sh <commit>
    sh run.sh <commit> calib|faults|noise|connect      # one at a time
    COMMIT=<commit> node check.cjs calib|faults        # also: noise, connect, doctored calib
    COMMIT=<commit> node detail.cjs faults|connect     # per delivery timing
`detail.cjs` measures from the latest voice stop and nearest tool call; for an utterance followed at once by another (C13) read the event times. If the fix changes the class surface the wiring in `probe.cjs` must follow. Outputs: `out-<commit>/` (ids, counts, times, word hashes; no text, no keys).
