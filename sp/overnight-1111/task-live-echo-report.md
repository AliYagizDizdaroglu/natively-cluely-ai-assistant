# task-live-echo report

Branch `feat/late-echo-paraphrase` (from b763ef77), commit 3db27a44 (one commit). Worktree agent-a24f5a1e2964e3ca1; node_modules is a junction to MAIN's (untracked, git-ignored).

## Files
- electron/services/ChipDeduper.ts: `paraphraseEcho` option, `RingEntry.prevText`, `lastAnsweredText/Id`, `paraphraseEcho()` rule, new reason `late-echo-paraphrase` (+ageMs). Guard per A1: EVERY bracket-only word must prefix-match (both ways) a word of Ta or of the predecessor's text, and NO bracket word may match a later-answered entry.
- electron/services/turnFeed.ts: `switchOn` exported (one word), `LATE_ECHO_PARAPHRASE_ENV`, `lateEchoParaphraseEnabled`, `describeLateEchoParaphraseAtStartup`.
- electron/main.ts: import, `new ChipDeduper({ paraphraseEcho: lateEchoParaphraseEnabled() })`, startup line. Drop line unchanged (prints reason= and age= already).
- electron/services/interviewerTurn.logReplay.ts: reason added to RawDetection + DROP_REASONS. interviewerTurn.bundle2Replay.ts: `paraphraseEcho` ReplayOpts.
- Tests (new files): ChipDeduper.paraphrase.test.ts (T1, T2, T3, T4 N1-N7/K1-K3/A2 x4/L1-later, GIL no-bracket A3 + bracketed, Why?, source/flag, G2/G2b, T7, T9, exact-repeat pin), turnFeed.latEcho.test.ts (T5), ChipDeduper.paraphraseReplay.test.ts (G1), interviewerTurn.paraphraseReplay.test.ts (G2 + T6 rescued unchanged).

## Red -> green
On b763ef77 (rule absent): 6 failed (T1, T2, G2b, T7, T5 + one test I then corrected, "Why?" clock at 40 s hit stale-mark, moved to 90 s); must-answer cases pass trivially on red (expected: they are guards). After: 24 passed (+ later 1 exact-repeat test).

## Calibration (mutants of ChipDeduper.ts, restored after; script in scratchpad calib.cjs)
- no guard: 12 fail (N1-N7, 4 A2 cases, L1-later)
- guard = SOME word (old rule): 4 fail (the 4 A2 cases)
- no bracket stripping: 4 fail (T1, N-group case, G2b, T7)
- no squash: 1 fail (T2)
- no Ta-in-Tf half: 2 fail (GIL no-bracket, G2)
- no later-answer check: initially 0 fail (test gap) -> added L1-later -> 1 fail

## Replay gates (runs read-only from MAIN, NATIVELY_RUNS_DIR)
- G1: 2,499 claims; flag-off agrees with recorded drops 611/615 (since 2026-10-13); only-with-flag = exactly h40c L4295 and 11-11T10 L4321 (EF06). So 0 of the 12 Live-only saves lost.
- G2: D (EF06 smoke): flag off has a fromLive dispatch (turn45 logged/flap, turn49 stuck) that flag on removes, nothing else added/changed, 1 late-echo-paraphrase drop, rescued unchanged, no item loses its dispatch. N/Q1/Q2/R6: decisions identical on vs off, 3 stand-ins.

## Gates
- `tsc -p electron/tsconfig.json`: 6 errors before (GeminiLiveRouter, ipcHandlers x3, KnowledgeOrchestrator x2) and 6 after (I introduced a 7th, `never` in topicWords, and fixed it before committing). Root tsc not run.
- vitest electron/services/: 58 files, 839 tests passed (NATIVELY_RUNS_DIR set).

## Deviation from spec (needs controller ruling)
The existing ChipDeduper.staleMarkLive.test.ts ("a Live re-announcement of an OLDER answered question still marks", exact repeat of "Tell me about yourself.") failed with the rule as written (an exact one-topic-word repeat is a Tc-subset-of-Ta match). I made the rule skip an answered entry whose normalized text EQUALS the claim (exact repeat = deliberate re-ask; lateEcho still owns 4+ word repeats). G1/G2 numbers above are with this exemption; EF06/h40c unaffected.

## Not done / not covered
- T8 (revive: declined turn + N1 claim reaches turn.detected) not written as a test; T6 covered only via `rescued` equality in the D replay; T10 covered by G2/G2b (extend) in unit form.
- No live app run; main.ts wiring (flag reaching the ChipDeduper, startup line) is typechecked only, not exercised.
- A1 "none may match only a later answer" is vacuous given the every-rule, so I implemented the spec's stricter "no bracket word matches a later answer".

## Fix round 1 (review APPROVED WITH FIXES)
- F1 T8 revive test added exactly as the review wrote it: passes first time (the N1 claim revives a declined turn; the EF06 echo returns before turn.detected; with paraphraseEcho off the echo revives, so the test can fail).
- F2/F4 source pins in turnFeed.latEcho.test.ts: ChipDeduper constructor wiring, startup log line, `dup.reason === 'stale-mark' && staleDrop(` (also pins T6 by construction). Pass on first run (pins of existing code, not red-able without a revert).
- F3 unmarkAnswered now resets lastAnsweredText/Id to the last remaining ring entry. Red first: new test failed ("expected { reason, ageMs } to be null"), green after the fix.
- Counts: the two changed files 29 tests pass; electron/services/ 58 files, 842 tests pass (NATIVELY_RUNS_DIR set); tsc electron 6 errors before and after.
- Finding 5 (G1/G2 skip without NATIVELY_RUNS_DIR), 6 (T3 uses a synthetic ring; the 12 real saves are covered by G1 only) and 7 (prefix match "data"~"database", squash substring escape; unmeasured) are notes for the pass record, no code.
