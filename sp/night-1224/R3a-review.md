# R3a review: fix/record-answers, 16196522..0e2994b6

**Verdict: TEST OK. MERGE after M1 and M2 (a few lines each). No bug found that slows, blocks or breaks a live answer.**

## Must fix before merge
| # | Sev. | Where | Failure | Smallest fix |
|---|---|---|---|---|
| M1 | medium | `IntelligenceEngine.ts:810-868` runClarify | A clarify answer on screen that is superseded or throws is still lost: no `[Answer] partial`. The report's "not covered" list does not mention it. `runFollowUpQuestions` (:874-925) has the same gap | `logPartial(null,'aborted'/'failed',text)` at the abort and catch exits, as in runRecap |
| M2 | medium | `main.ts:2804`, `IntelligenceManager.ts:283` | The turn id is dropped (`_turnId`), so a Live row has no turn in interview.json and cannot be joined to its hidden pipeline row, the prompts or the log. The H1 fix asks for the turn id | Pass the turn. Mark the row `live: true` and make markTurnShown and pushUsage skip such rows, or the turn's "hidden" mark flips the Live row |

## Should fix (not blocking)
| # | Sev. | Where | Finding | Smallest fix |
|---|---|---|---|---|
| S1 | low | `LLMHelper.ts:3743` | Qwen4 prompt capture has no test: disabled, 497 tests still pass. Not in the report | One test asserting a `qwen-llama` line with the moved cue rule |
| S2 | low | `routerArbiter.ts:340` | The append mark (`markShown(true,true)`) has no test: removed, 497 tests pass. Without it, appended answers would read hidden | One append case in routerArbiter.hidden.test |
| S3 | low | `DatabaseManager.ts:1240-1241` | Reading `shown` back has no test: removed, 497 tests pass. It matters after a crash, when recovery re-saves the rows (`MeetingPersistence.ts:442`) | One save, read, save round trip |
| S4 | low | `routerArbiter.ts:340` | Reproduced: an old answer completes, is superseded while the decision is pending, then Live is shown and appended. The never-seen old row flips to "shown". Needs all of this inside ~2 s | Mark only the turn's rows logged since its last supersede |
| S5 | low | `IntelligenceEngine.ts:615` vs `:628` | Reproduced: a tokenless replacement (placeholder "Could you repeat that?") of a shown Live answer is recorded hidden though it is on screen. The row is pushed before the final event that flips the mark | Push the row after the emit, or accept |
| S6 | low | `LLMHelper.ts:1149` + `:2057` | If both run for one request, the same image is copied twice at once. In a synthetic loop 1 of 60 such copies failed. Effect: a false `step=screenshot` failure line; the other copy succeeded | Skip a name already being copied for this recording |
| S7 | low | `IntelligenceEngine.ts:655` | `[Answer] partial` does not say whether the text was visible: a hidden pipeline stream aborted behind a Live answer logs the same line | Join with `[Router] turn= shown=`; correct the "on screen" comment |

## 1. Live path
- Per token: one reference assignment, no copy or flatten. Joins, trims and JSON run only on exit.
- Prompt capture: one JSON.stringify plus an async stream write before each leg. Measured in plain node on 114k chars: 0.9 ms average, 3.6 ms max. It is wrapped in try/catch.
- AsyncLocalStorage: 20,000 async-generator steps took 57 ms instead of 25 ms, about 1.6 microseconds per token.
- `[Answer] partial` and `[RouterHidden]` use the existing synchronous log append, once per event, not per token.
- Routing, hedge, abort and first-token cap code is unchanged. The new arbiter callbacks are not wrapped, but they only touch in-memory rows and the log.
- Images are copied with async fs calls. A missing file gives a log line, not a throw.

## 2. User-visible change: KEEP the Live rows
- Before: the Usage tab showed only the hidden pipeline answer for a Live turn, not the one the user saw. Now both appear with the same question, unlabelled. The meeting PDF does the same.
- The Live text is also an ASSISTANT line in the Transcript tab, as before. interview.md drops that duplicate by exact text.
- Usage rows go only to saving. No reader found in prompts, interview context, summaries or embeddings (`getFullUsage` has no caller).
- Counts that rise: "Answers" in interview.md, `counts.answers` in the manifest, and the answers column of `scripts/export-interview.mjs`.
- Harness parsers in `electron/test/golden/*.mjs`: none reads these rows, and none matches the two new tags.
- Optional, the user's decision: filter `shown === false` in `MeetingDetails.tsx:428` (and :111) and `pdfGenerator.ts:109`, so only seen answers are listed.

## 3. Route coverage
| Route | Prompt | Partial text |
|---|---|---|
| Technical, behavioural, answer-now, hedge legs, redirect, mid-answer re-ask | yes, at the shared Gemini request | yes |
| Screenshot / coding | yes, with image names | yes |
| Typed | yes on Gemini streaming, turn null | yes (untested) |
| Qwen4 | yes, exact moved strings (untested) | yes |
| Clarify | yes on Gemini streaming | **no (M1)** |
| Groq, OpenAI, Claude, Natively API, Flash/Pro race, non-streaming | no (reported) | by route |

- Router: late, dup, unpaired, long-question, hard and router-down texts are all logged once, when the router turn ends.
- Marks are right for Live shown, pipeline shown, appended, and replaced later, except S4 and S5.
- Not logged (reported): Live text after the cut in an appended or superseded turn.
- After Ctrl+R the second folder has no router instruction (reported). It is in the first folder, linked by `splitFrom`. Acceptable.
- Router instruction timing is safe: recording starts synchronously before the router session (`main.ts:2153` then `:2194`).

## 4. Duplicate prompt lines
- `verbal-prompts.log` keeps one line per technical answer, so `interview60.prompts.mjs` pairing is unaffected.
- `prompts.jsonl.gz` gets one more line per leg. The raw backlog limit is 8 MiB of unwritten data, not file size, so this is harmless.
- `counts.promptLines` is no longer a count of answers. A future archive-to-harness tool should use lines without `leg` for technical answers, or the first line per turn: the same question asked twice within 30 s could otherwise take a spare leg line.

## 5. Secrets, images, closed recording
- Captured: model, system text, user text, turn, leg, image base names. No key, headers or image bytes.
- No recording open: both sinks are null, nothing is written.
- An image used after the recording closes is not copied. A copy started just before is not awaited by the close, but the archive job starts only after the summary is saved. Low risk.

## 6. Tests
- The 6 new test files plus the archive and arbiter suites: 200 passed. I did not repeat the full suite or tsc.
- 18 mutations: 14 killed, 4 survived: Qwen capture (S1), append mark (S2), DB read-back (S3), recap partial (reported untested). The first three survived 497 tests, the recap one the 22 new tests.
- Killed: aborted partial, clear on completion, restart partial, turn id, Gemini capture, image note, router capture, router once, hidden (both sites), Live mark, Live row, image copy, DB write.
- All mutations and one temporary test were reverted; the worktree is clean at 0e2994b6.

## Not checked
No app start, real model, router or audio. `main.ts` wiring was read, not run. The live test should cover: one easy question (one shown and one hidden row), one interrupted answer, one behavioural question, one screenshot.

# Re-check: 0e2994b6..b1f17618

**Verdict: MERGE OK.** Nothing remains open that blocks the merge.

| Item | Result | Breaking it |
|---|---|---|
| M1 clarify, follow-up questions partials | fixed, on abort and on error | clarify abort, clarify error, follow-up abort: each fails a test |
| M2 turn on Live rows | fixed; turn marks skip rows with `live` | turn dropped, push guard, mark guard: each fails a test |
| S4 old row flipped by the append mark | fixed: rows before the last supersede are settled | fails a test |
| S5 tokenless replacement read hidden | fixed: the row is pushed after the final event | old order restored: fails a test |
| S1 Qwen capture, S2 append mark, S3 DB read-back | tests are real | each fails a test |
| Recap partial | test is real | abort and error: each fails a test |

13 of 13 mutations killed; baseline of the 5 affected files 49/49. All reverted, worktree clean at b1f17618.

**Live answer path:** one ordering change. The final event now goes out just before the usage row is stored instead of just after. Its only app listener is `main.ts:2815` (router wiring). The history write still comes first, and `suggested_answer_end`, which releases the answer queue, still comes last. If that listener ever threw, the usage row would be missing, but the text would still be logged as `[Answer] partial`. No new wait, file access or per-token work on the spoken answer; clarify and follow-up questions gain one reference assignment per token.

**Not checked:** full suite and tsc (builder reports 3345 passed, 6 known errors, 0), the app, real models. `main.ts` wiring was read, not run. The follow-up-questions error log was not mutated; its test exists. S6 and S7 stay open (low). The database test uses node:sqlite, not better-sqlite3.
