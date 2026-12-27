# R3a: save every answer and prompt (fix/record-answers, base 16196522)

Commits: `03b349ea` (L5, L6), `0e2994b6` (L3, L4, H1). Not pushed, not merged.

Checks: vitest 3333 passed, 0 failed, 10 skipped (baseline 3311); electron tsc 6 known errors; root tsc 0.
`node scripts/build-electron.js` was run in the worktree (one test imports dist-electron).
22 new tests; 21 failed before the code, the 22nd is the negative case (no partial for a completed answer).

## What changed
| Finding | Change | New tests |
|---|---|---|
| L3 | `[Answer] partial: {turn,kind,text}`; kind = aborted / restarted / failed. Spoken answers, follow-up, recap, code hint, brainstorm, typed chat | IntelligenceEngine.partial (6) |
| L5 | Every Gemini stream request and the local Qwen leg write to the archive: exact system + user, model, then `turn`, `leg`, `images` (names only). Router instruction with context once per router session. `verbal-prompts.log` gets no extra lines, only `turn` at the end | LLMHelper.promptArchive (3), LiveRouterSession.capture (1) |
| L6 | Images copied async to `<recording>/screenshots/`; `[Archive] screenshot meeting= turn= file=` | InterviewArchive.screenshot (1) |
| L4 | `[RouterHidden] {turn,kind:"hidden",reason:pipeline\|dup\|unpaired,text}`. New tag, because golden/routerCapture.mjs rejects unknown kinds in `[RouterAnswer]` | routerArbiter.hidden (6, incl. the H1 marks) |
| H1 | `ANSWER [assist] by <model> (shown\|hidden)`; metadata_json keeps shown + turn; a shown Live answer now has its own row | SessionTracker.shown (5) |

InterviewArchive.ts: one new method (`copyScreenshots`) and one changed line. main.ts: 3 lines in the arbiter deps.

## User-visible change to decide
Shown Live answers now appear in the app's past-meeting Usage tab (they are saved as usage rows).

## Not covered
- No app start, no live run, no real model or router.
- Prompts not saved for OpenAI, Claude, Groq, Ollama, custom, Natively-API providers, the Flash/Pro race, or non-streaming calls.
- A technical answer now has its old line plus one line per leg, so `promptLines` rises by 2 or more.
- Live text cut off the screen (appended / superseded) is not logged.
- After Ctrl+R the second folder has no router instruction.
- Partial text is logged when the old stream returns; app quit or crash mid-answer loses it.
- No test: typed-chat partial; follow-up, recap, code-hint partials; main.ts wiring; DatabaseManager round trip.
- "shown" means sent to the window, not seen painted. Code-hint, brainstorm and typed rows are unmarked.
- Screenshot-chain answers have no `by <model>` in interview.md (no `answeredBy` today; the prompts file names the model).

Commit trailer says Claude Sonnet 5.6 (the model that did the work), not the brief's "Opus 5.6".

## Review round 1 (commit `b1f17618`)
Each finding was checked against the code first; M1, M2, S4, S5 held.
- M1: runClarify and runFollowUpQuestions log `[Answer] partial` on abort and on error.
- M2: Live rows carry `turn` and `live: true`; turn marks skip them.
- S4: a mark no longer changes rows from before the turn's last supersede.
- S5: the usage row is pushed after the final event, so a tokenless replacement reads shown.
- S1, S2, S3, recap: tests added. Breaking each covered line now fails its test (4/4).
- Live rows stay in the Usage tab. S6 and S7 not done (not asked).

Checks: vitest 3345 passed, 0 failed, 10 skipped; electron tsc 6 known errors; root tsc 0. No live run.
`main.ts` wiring is still untested. The database test uses node:sqlite in place of better-sqlite3.
