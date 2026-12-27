# Brief G: a turn whose text is the interviewer's own STT final is lost when the Live ear marked it first

Read this first: it is your requirements, with exact values to use verbatim.

## Where you work
- Your own git worktree. First: `git fetch` is not needed; run `git checkout -b fix/b1-1120-frag <BASE>` where BASE is given in your dispatch message (the head of branch `fix/b1-1120`). Commit only on `fix/b1-1120-frag`. Never modify MAIN's checkout (`C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant`); you may READ its untracked run data under `electron/test/golden/interview60.runs/`.
- Scratch scripts: `C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/fix-1120/` (not the repo).

## The defect (root cause, confirmed on run 2026-11-19T11-01-43-b1-smoke, item EF06)
Hands-free (Live Mode `auto`): a detection from either ear only MARKS the open interviewer turn; the turn machine (`electron/services/interviewerTurn.ts`) later decides `dispatch`, and `main.ts` `actOnTurn` -> `dispatchDetection(turnDispatchInput(base, d, turnId))` (`electron/services/turnDispatch.ts:14`). `turnDispatchInput` sets `question = d.text` = the turn's text from `textOf()` (the joined STT finals when any exist, `fromLive: false`; Live text only when there are no finals, `fromLive: true`). `base` is the turn's detection — whichever ear marked first — so `source` is `live` when the Live ear won the race.
`dispatchDetection` (main.ts ~2241) starts with:
```ts
if (d.source === 'live' && !d.followUp && isFragment(d.question)) { ... drop verdict=fragment ...; return; }
```
`isFragment` = fewer than 4 words. Its purpose (R36 round 3): never admit a short LIVE claim (Live text). At a turn dispatch whose text is the interviewer's own STT final, the text is not a Live claim, but the check still drops it because the label says live. The turn machine already set `t.dispatched`, so the turn waits out its continuation window and closes (`continuation-expired`) with nothing answered. Log:
```
10:58:36.214Z dispatch: mark source=live ... verdict=match          (Live ear first)
10:58:37.898Z turn: gate=3708 finals=1 live=1 finished=false        (turn dispatch, text = the 3-word STT final ending in '?')
10:58:37.898Z dispatch: drop source=live ... verdict=fragment       (dropped: question lost)
10:58:38.234Z dispatch: mark source=whisper ... verdict=match       (Groq detect took 3544 ms; too late, turn already "dispatched")
10:58:45.911Z turn: close reason=continuation-expired
```
When the whisper ear marks first (11-10 smoke, same item), `source=whisper` and the same 3-word text IS answered. The rule is asymmetric on a label, not on the text. Across all runs in interview60.runs this happened exactly once (this case).

## The fix (required behaviour)
The Live-fragment drop must not apply to a turn dispatch whose text came from the STT finals. Keep it for everything else (a mark, a hold resolution, and a turn dispatch whose text is Live text: `fromLive: true`).
- Carry the provenance into the dispatch input: `turnDispatchInput` adds `textFromLive: boolean` (dispatch decisions: `d.fromLive`; supersede decisions: add `fromLive` to the supersede decision in interviewerTurn.ts from the same `textOf()` call, and carry it the same way).
- Put the decision in one exported pure predicate in `electron/services/turnDispatch.ts`, e.g. `dropsAsLiveFragment(d: { source; followUp?; question; turnDispatch?; textFromLive? }): boolean` = `source === 'live' && !followUp && isFragment(question) && !(turnDispatch === true && textFromLive === false)`, and use it at main.ts ~2241 (log line unchanged).
- Do not change `isFragment`, `bundle2Replay.ts`, or any other check (smalltalk, dedup, late-final stay as they are).

## Tests (write first, watch them fail, then implement)
- Predicate: live + turnDispatch + textFromLive=false + 3 words ("What's the downside?") -> false (not dropped); same with textFromLive=true -> true; a live mark (no turnDispatch) of 3 words -> true; whisper 3 words -> false; live 4+ words -> false.
- `turnDispatchInput` carries `textFromLive` for a dispatch built from finals (false) and from Live-only text (true); and the supersede decision carries `fromLive`.
- The turn machine: a turn with one 3-word final + a Live mark dispatches with `fromLive: false` (existing test helpers in `electron/services/interviewerTurn*.test.ts`).

## Gates
- New tests red then green; `npx vitest run` full suite (report count; baseline at b164843a 1647 passed / 0 failed, plus whatever E added on fix/b1-1120); `npx tsc --noEmit` (root, baseline 0) and `npx tsc --noEmit -p electron/tsconfig.json` (baseline exactly 6 pre-existing errors; report them unchanged).
- Commit on fix/b1-1120-frag, message ending `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. No push.
- Never print answer texts, questions or anchors from run logs; counts and timestamps only.

## Report
Full report to `C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/fix-1120/REPORT-G.md` (red->green evidence, gates, commit sha, every state of the change and which tests exercise it). Return only: status, commit sha, one-line test summary, concerns. Do not dispatch subagents.
