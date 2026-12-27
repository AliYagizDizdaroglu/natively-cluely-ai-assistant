# Re-review: task 1 fix round 1 (24d0f756 -> c8cf7c1b)

Reviewer: Opus, 2026-11-03. Scope: the 7 ruled findings plus anything the fix introduced. Read: task1-review.md, the "Fix round 1" section of task1-report.md, review-task1-fix1.diff, and the current electron/llm/haikuShadow.ts in the worktree. I ran no tests (I relied on the report's 41 passing and the tsc numbers).

## Verdict: APPROVE (7/7 resolved, 1 new nit)

| # | Ruling | Status | Evidence |
|---|---|---|---|
| 1 | maxRetries:0, pinned in a test | resolved | haikuShadow.ts constructor passes `maxRetries: 0`. The request-shape test uses an exact `toEqual` on ctorCalls. The report's break-the-code run confirms it fails without the setting. |
| 2 | Screenshot turns skip entirely | resolved | LLMHelper.ts: when `imagePaths?.length` is set, it calls only `noteHaikuShadowSkipped`. No client, no request, no image load. `loadImages`/`ShadowImage` are removed, so nothing is orphaned. The record has exactly `{startedAt, hedgeFront, promptSha, skipped:'images'}` and there is one console line. The test pins the key set, the sha, the log line, zero ctor/stream calls, and `processImageForVision` called once (the front leg only). The skip path does one sha256 plus an async append, so the hedge's synchronous prefix stays negligible. |
| 3 | No code change | resolved | Nothing changed. The scorer dedupes on promptSha. A redirect round on a screenshot turn also gives two skip records with the same sha, which the same dedupe covers. |
| 4 | fs.promises.appendFile(...).catch behind the guard | resolved | `writeRecord` keeps the `process.type !== 'browser'` return first. The outer try also catches a synchronous throw (for example from `process.cwd()`). Tests wrap the real appendFile and await every write before reading the file. |
| 5 | Renderer-guard and timer-cleanup tests | resolved | The renderer test checks that the shadow still ran (1 stream call) and that no file exists. The report shows the test fails when the guard is removed. The timer test checks `vi.getTimerCount() === 0` after settle, then advances 60 s and checks the signal is not aborted. The review's 5th bullet (comparing image bytes) no longer applies, because the image path is gone. |
| 6 | authToken:null pinned | resolved | It is in the constructor and covered by the same exact-args test. |
| 7 | .gitignore | resolved | The root .gitignore has `haiku-shadow.jsonl`. It is unanchored, so it also matches in subfolders, which is harmless. The other item-7 residuals stay registration notes, as ruled. |

## New issues

### N1. nit: mojibake in a comment. electron/llm/haikuShadow.ts:44
- `never aborts it â€” only its own 60 s timer` was an em dash `—` at 24d0f756. The fix round re-encoded it as UTF-8 read as cp1252. This is the known Windows/PowerShell encoding hazard.
- Effect: cosmetic only. It is inside a comment, so it has no runtime or test effect.
- It is a signal worth checking: a whole-file rewrite with a wrong encoding could have touched other non-ASCII characters. In the diff, this is the only changed line with no intended change.
- Fix: restore `—` on line 44 and save as UTF-8 without a BOM.

## Not shown
- I did not rerun the tests or tsc for this pass.
- The async append is not exercised against a real OneDrive or AV lock (the report says so too).
- There is still no live Anthropic call, so wire acceptance remains unproven, as before.
