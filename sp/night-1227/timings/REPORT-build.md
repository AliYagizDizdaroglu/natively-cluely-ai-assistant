# Per-call timing summary - build report

Branch `feat/call-timings` (from 54f94bdd), worktree `C:\Users\sotka\natively-wt\qwen-early-read`. Not pushed, not merged.

- 6402640c  record rows, write one JSON per meeting (parts 1 and 2, plus the IPC read)
- a9ef5772  show it in the meeting details view (part 3)

## Built
- `electron/services/callTimings.ts` - recorder, summary (nearest-rank p50/p90), atomic write, read, delete, `fanOut` for the lifecycle listener, switch `NATIVELY_CALL_TIMINGS` (unset/1 on, 0 off, anything else refuses start).
- File: `%LOCALAPPDATA%\natively\call-timings\<meetingId>.json` (userData off Windows): `schema, meetingId, startTimeMs, setup (allow-listed switches), summary, rows`. No text.
- `electron/main.ts` - recorder built beside the archive; `noteDecided` at both commits (dispatch and supersede); queue start in `commitDeps.answerDetection`; first word / finished in the arbiter's `send`; `get`/`delete` methods; startup line.
- `electron/LLMHelper.ts` `streamGeminiWithHedge` - asked, backup reason, Qwen reason; `reaskAfterMidAnswerFailure` - `mid-answer`.
- `electron/IntelligenceEngine.ts` (beside `pushUsage`) - writer = `answeredBy`.
- `electron/services/interviewerTurn.ts` - `finalAt()`.
- `electron/MeetingPersistence.ts` - optional `autosaved` listener call (the 60 s moment, and quit).
- `electron/archive/setupInfo.ts` - the env name. `electron/ipcHandlers.ts`, `preload.ts`, `src/types/electron.d.ts` - `get-call-timings`; deleting a meeting deletes its timing file.
- `src/components/CallTimings.tsx`, placed at the bottom of the Summary tab in `MeetingDetails.tsx`. Theme classes only, so light and dark follow.

## Rulings (careful readings)
1. A row exists only for hands-free turn answers (they have an answer id = turn number). Typed, manual and chip answers get none.
2. A replacement (supersede) restarts its row: the times are those of the answer that replaced.
3. Voice stop is taken only from the VAD and only if the voice is off at the decision; otherwise null, and so is the total.
4. Steps: noticing and deciding = voice stop to decision; asking = decision to main model asked (includes queue wait and knowledge lookup); waiting = asked to first word on screen; total = voice stop to first word. "Over 5 s" is on total.
5. Writer is whoever was shown first. A 4 Live answer has no asking/waiting step. A full answer appended after a Live one does not rename it. A Live ear other than gemini-4-live is "other".
6. A negative difference is null, not counted. An unknown writer is null ("unknown" in the summary).
7. First asking, first backup reason, first Qwen reason win; the last final event sets "finished".
8. Rows that never reached the screen stay in the file and in `answers`; "Over 5 s: N of M" uses M = shown.
9. Commit trailer is Claude Sonnet 5.6 (the model that wrote it), not the Opus line in COMMON.md.

## Tests
- New: `services/callTimings.test.ts` (16), `callTimings.hedge.test.ts` (8, real LLMHelper, stubbed SDK/Ollama), `callTimings.wiring.test.ts` (7), `IntelligenceEngine.callTimings.test.ts` (1), `components/CallTimings.test.tsx` (3), one case in `MeetingPersistence.lifecycle.test.ts`. Each seen failing first.
- Affected set (services, engine, manager, persistence, main/ipc wiring, qwen/hedge, archive, components): 113 files passed, 4 skipped.
- `tsc --noEmit` 0 errors; `tsc -p electron/tsconfig.json` 6 (the known ones).

## States and whether a test exercised them
| State | Exercised |
|---|---|
| full row; missing times null; first/last wins; replacement; unknown turn / no meeting | yes |
| writers: 4 Live, other ear, qwen, 3.1, other model, unknown | yes |
| backup: trigger, front-error, front-empty, mid-answer | yes |
| backup: qwen-back-dead | no |
| Qwen: stall, both-failed, breaker | yes |
| autosave, stop, quit, rotate, discard; no rows = no file; write failure logged once; bad id refused | yes |
| switch: unset, 1, 0, typo | parser yes; main.ts with 0 by source text only |
| view: table, slow list, no file, no IPC | yes (jsdom) |
| main.ts hooks and IPC handler | source text only |

## Mutants
26 run on the recorder, hedge hooks, engine, turn, persistence and main.ts: 25 caught at first run; "negative span kept" survived, a test row was added, caught on rerun. No mutants on the view component.

## Opus review fixes (second round)
All seven checked in the code and held.
1. Without an asking time the rest after the decision is one step, "Deciding to first word"; no biggest step is named when the measured steps do not add up to the total.
2. View: "Over 5 s: N of M measured (K not measured)"; answer count per step.
3. "Started but never shown" (rows the queue started, no text, no failure).
4. Slow answers are listed by time into the meeting (mm:ss, at the voice stop).
5. The two placeholder failures (empty answer, all legs failed) are `failed`: not shown, not in writers, no first-word step; counted on their own. Not failed when 4 Live was what the user saw. Other errors (stream throws mid-answer) are not marked.
6. Timing file deleted only after the database delete succeeded; flush-database clears all timing files.
7. Not fixed (limit): with `NATIVELY_TURN_FOLLOW=0`, a supersede whose new answer waits on a screenshot, or old tokens the router still holds, can set the new row's first word. The usual in-place path starts the new generation in the same tick, so no old token can arrive there.

13 more mutants on these fixes: 12 caught at first run; "live show keeps failed" survived, a test case was added, caught on rerun.

## Not covered
- The app was not started: no real meeting, no real file, the view not seen on screen in either theme.
- Times are null for askedAt/backup with `NATIVELY_VERBAL_HEDGE=0`, and on screenshot/coding, Gemma, Ollama and other non-hedge paths.
- The writer is null for answers that were stopped or failed mid-way, and with the hedge off unless a fallback wrote it.
- Answers still streaming at End Meeting have no finished time.
- Harness flights (autostart, archive off) will also write timing files into LOCALAPPDATA.
- No separate Opus review yet.
