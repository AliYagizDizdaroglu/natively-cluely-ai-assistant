# T1 report: 4 Live session for Version 2

Status: DONE_WITH_CONCERNS. Branch feat/simple-pipeline (C:/Users/sotka/natively-wt/llama-b), from 48dc636c, not pushed.
Commits: 2b327070 (Version 1 snapshot, taken on unchanged code), 4f554274 (Version 2).

## Interface for the lab runner (electron/audio/LiveRouterSession.ts)
- Option: `spot: { logAdvice(a: SpotAdvice): void, enabled?: () => boolean }` (:48, :60), with `model: ROUTER4_MODEL`.
- Method: `refresh('silent' | 'version')` (:210).
- Events:
  - `spot` {gen, id, kind: 'question'|'no', type?, easy?, at}
  - `spotVoid` {gen, id, at} (added beyond the brief: without it a cancelled "no" could not be voided downstream)
  - `session` {gen, at, why: 'up'|'swap'|'promoted'|'closed'}
  - `turn` and `state` as before
- Advice (callback only): {gen, id, status: 'finished'|'unfinished'|'-', relation: 'new'|'continues'|'-', at}
- Audio goes in through `write()` in real time; silence chunks must keep arriving (the detector only sees what is written).

## What changed
- routerInstruction.ts:12 `ROUTER4_V2_INSTRUCTION` = app prompt + lab arm b's two paragraphs + notes paragraph. A script compared it with the expression in e4.mjs: match, one extra paragraph.
- LiveRouterSession.ts: checksum :27 (053cf6a6ba6c), types :40-48, refuse on 3.8 :178, refresh :210, detector :219-234, session events :287, cancelled "no" :397, spot events :425, swap rule :492.

## Tests
- Failing run seen: LiveRouterSession.spot.test.ts before the code, 33 failed, 2 passed.
- After: 6 files, 213 passed (spot 35, v1snapshot 2, existing 79 + 1, routerArbiter 85, bundle1Wiring 11).
- Snapshot file not changed since it was written on 48dc636c.
- Mutations (9) each fail at least one test; control 37 passed. A first mutation run was void (unknown `--ci` flag) and was redone.
- tsc: root 0 errors; electron the 6 known.

## Choices to check
- V2 swap rule applies when either the live or the new session is V2.
- A call counts for an utterance if it came at least 0.8 s after its voice stop.
- A spoken turn still gives the `turn` "hard" but no `spot` event; calls inside it give none.
- The existing 20 s give-up and 60 s back-off stay.
- Trailer is "Claude Sonnet 5.6" (the model that wrote it), not the brief's "Opus 5.6".

## Not exercised
- No API call: that 4 Live accepts the three-tool setup with these enums, and fills the notes, is unproven.
- The detector on real capture audio (tests use synthetic chunks). If capture stops sending mid-speech it stays "speaking" and the refresh is skipped after 20 s.
- A failed or skipped `version` refresh retries only on the next call; a deaf session needs `refresh` asked again.
- No app wiring (main.ts untouched), no full suite, no independent review.

## Review fixes (T1-review.md), commit 964ea6bd
- M1: one retry timer for `silent`/`version` (after 5 s, or when the back-off ends), cleared on stop, swap, close and a newer refresh. A spoken turn no longer overwrites the reason.
- Swap with `spot` on: not speaking, AND 5.0 s of quiet, AND (call for the last utterance or 3 s). Once the new session has been ready 20 s, 2.0 s of quiet is enough. Skipped 40 s after ready (was 20 s): **my choice**, so the 2 s rule gets Version 1's full window. No session-age limit exists in this class; the 8 s spoken limit and takeover are unchanged.
- S3: a throwing `spot`/`spotVoid` listener is logged, the answer event is sent.
- S6: the four breaks now have tests. Not changed: S2, S4, S5 (S2 mostly covered by the 5 s quiet).
- Failing run seen on 4f554274's code: 17 failed, 36 passed (spot file). The `noCalls`, detector-while-down and not-enabled tests passed there by design; each was seen failing under its break.
- After: 5 files, 220 passed (spot 53, snapshot 2, session 79, capture 1, arbiter 85); snapshot unchanged.
- Breaks: 18, run in memory (tree shared), control 135 passed; 17 caught at once, the 18th (retry ignoring the back-off) after one test delay was moved off the 5 s grid.
- tsc: no error in these files. electron = the 6 known plus 2 in services/turnFeed.test.ts; root has src/lib/answerMessages.test.ts errors (both other agents' work in progress at the time).
- Test note: synthetic speech needs short silent frames; a constant tone over 5 s reads as noise to the detector.
- Lab runner: a swap now needs 5 s of quiet, so sessions change later than before. A spoken turn can wait that long too.

## Review round 2 (review-T123.md part a), commit 69311acf
- A1: `session` events go through the guarded emit; a listener throwing on `closed` no longer skips the reconnect.
- A2: a session that spoke or was refreshed as `silent` swaps after 2 s of the detector's quiet (no 3 s call wait) and is never skipped. Ordinary and `version` refreshes keep 5 s and the 40 s skip. A waiting new session can therefore stay open until the server ends it if speech never pauses (then it is retried).
- A3: by-reason retry 5, 10, 20, 40, 60 s; reset when a session comes up. The quota back-off still wins when longer running; Version 1 reconnect untouched.
- Failing run seen: 15 failed, 53 passed (one of the 15 was my own test listing extra calls). After: 5 files, 235 passed; snapshot unchanged. 10 breaks run in memory, all caught; control 68 passed.

## Round 3 (lab run: spoke aloud once), commit 714a789a
- V2 only: the first speech of a spoken turn emits `spot` {kind 'question', id `spoken-<seq>`, easy false, no type}, log `[Router] spot spoken gen= id= at=`; nothing if a question call came since the last voice stop.
- New reason `spoken` (log `rotate reason=spoken`): opens at once, swaps as soon as ready, no quiet wait; also a new session already on its way. 8 s drop unchanged. INTERFACES.md updated.
- My choice: a RETRY of a failed `spoken` refresh after the spoken turn ended waits for 2 s of quiet, since the old session hears again.
- A `spoken` swap drops whatever the old session heard meanwhile and the rest of the utterance heard so far.
- Failing run seen: 13 failed, 65 passed. After: 247 passed; snapshot unchanged; 11 breaks all caught. No API call.
