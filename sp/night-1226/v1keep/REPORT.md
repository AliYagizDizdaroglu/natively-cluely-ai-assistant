# Version 1 never replaces a shown answer: build report (26 Dec 2026)
**Built and committed: `8668a699` on `fix/v1-keep-answers` (from 58ac656b). Not pushed, not merged, nothing run live, no Opus review yet.**
`NATIVELY_TURN_FOLLOW`: unset or `1` = on, `0` = today, any other value refuses to start.

## Replay, 9 flights, old vs new (same machine code, split off vs on)
| Run | Sent today / new | Replacements today / new | New rows | Missing, extra, moved | Dropped chips back as marks |
|---|---|---|---|---|---|
| Recorded marks | 862 / 862 | 23 / 0 | 23 | 0 | n/a |
| All detections through the duplicate check | 868 / 868 | 23 / 0 | 23 | 0 | 0 |

- All 23 followers went out on their own words: 0 joined, 0 silent.
- Switch off against the 58ac656b machine source: decisions identical on all 18 runs (temporary test; with the switch on they differ, so the check can see a change).

## Tests and gates
- Each new test was seen failing before the port.
- Affected tests (`electron/services` turn, follower, deduper, queue, turnFeed; `main.`, archive, ipcHandlers; `src/lib/answerMessages`), one worker, node environment:
  - without `NATIVELY_RUNS_DIR`: 813 passed, 85 skipped, 0 failed.
  - with it: 844 passed, 64 skipped, **4 failed** (3 in `reviveReplay`, 1 in `ChipDeduper.paraphraseReplay`). The same 4 fail with the base source; those tests expect another run corpus.
- `tsc --noEmit`: 0 errors. `tsc -p electron/tsconfig.json`: the 6 known ones, none in changed files.
- Mutants: all the design's list caught. `answerDue` left out survived at first; a late-report test with different wording was added and catches it.

## Renderer
- Followers send `replace:false`, so each gets its own question and answer row. No renderer change.
- Covered on the real reducers (`applyLiveQuestion`, `applyAnswerToken`, `applyFinalAnswer`): second waits while first streams; queue off with the first cut mid-stream. The React component itself was not run.

## Where I differ from the design
- "Duplicate check disabled in the full-detection replay" cannot fail if disabled in both arms (no difference between them). Run as disabled in the split arm only, plus "follower not remembered by the deduper": both caught.
- The replay support now applies main's new rule too (a follower of a never-answered turn keeps the duplicate check).
- To replay: `NATIVELY_RUNS_DIR=...\.claude\worktrees\whole-turn\.claude\wt-n5\electron\test\golden\interview60.runs` (under the main repo). With it set, a missing log fails; unset, the run is skipped.

## Concerns, not shown
- **A failed first answer followed by "Okay."**: today the replacement retries it by accident; now nothing is sent. A spoken repeat of the question is still answered.
- A repeat after a failed answer goes out as the question twice in one text (today's replacement sends the same).
- The joined, repeat and empty rules have never run on recorded speech.
- `main.ts` is pinned on source text only; `follower.wiring.test.ts` copies its order by hand.
- Before merge: Opus review, then the design's 13-clip smoke (0 then 1) and flight pair.

## After the review (REVIEW.md), 26 Dec
- Version 1: `0d17b276` on `fix/v1-keep-answers`. Version 2: own commit on `feat/simple-pipeline` (llama-b; `src/` untouched).
- Fixes 1-4 in both. Repeat = own words, pure filler aside, as one unbroken run in the sent text (stricter than "same order": a dropped "not" is answered). Item 5 accepted, no code.
- Switch off = 58ac656b on the 9 flights is now a committed test (hashes of the decisions).
- Replay: Version 1 (9 flights) 23 replacements to 0, nothing missing, extra or moved; Version 2 (its 7 flights) 19 to 0.
- Version 1 tests with the run logs: 871 passed, 4 failed (the base's 4), 64 skipped. Version 2: 876 passed, same 4 (also failing without this change), 64 skipped. `tsc` electron: 6 known in both.
- Added beyond the review, Version 2 only: a retry for a never-answered turn keeps the duplicate check (without it a question dropped as a duplicate was answered twice on "Okay.").
- Not shown: nothing ran live; no re-check by a second reviewer.
