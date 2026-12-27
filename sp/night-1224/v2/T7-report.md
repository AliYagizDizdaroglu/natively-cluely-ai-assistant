# T7 report
- turnFeed.ts CommitDetection.joinsTurn + both live-question payloads (key only when set); answerMessages.ts applyLiveQuestion(..., joinsTurn) and AnswerMessage.joined; NativelyInterface.tsx Message.joined, passes data.joinsTurn, divider row.
Red before code: 12 failed / 97 passed (payload without joinsTurn; rows without joined; no divider). Snapshot of the undivided drawing written on the old code, unchanged after.
Mutants, all caught: joins dropped from fresh (1) / inPlace (1), streaming check off (1), turn check off (1), correction rebuilds row (2), component not passing joinsTurn (3).
After: 109/109 for the three files; 161/162 over all 10 files touching these modules before a test-stub fix to the new test. Root tsc 0, electron 6.
Known case recorded: a late "(full answer)" of turn 1 lands UNDER question 2 (test "known case"); no new code.
Note: a placeholder failure text ("could you repeat that") is a finished what_to_answer row, so the renderer would join to it; only the spotter's "answered turns only" rule prevents that.
Not exercised: real app, looks in light/dark, long wrapped divider text on screen, scrolling, negotiation-coaching row before a joined question (empty text: not joined).

## Review fixes D1, D2 (review-T47.md b)
- answerMessages.ts: never joined to "Could you repeat that?" / "[No answer — "; new 🎙 rows keep joinsTurn (joined or not); addKeyedRow puts a late "(full answer)" after its own turn's last row (token and final paths). This replaces the "lands under question 2" known case and the placeholder note above.
- Red first: 17 failed / 71 passed. Green: 88/88 in the two files. Mutants caught: placeholder list (2), token insert (4), final insert (2), joinsTurn not stored (15).
- Version 1 identical: old vs new module, 700,000 random steps (186,646 append events) without joinsTurn, no difference; calibrated (insert made unconditional = DIFF at run 2).
- Wider run of 6 related files: 117/118; the failure is in spotter.wiring "Version 2 in main order" (T6's untracked work in progress).
- Not touched: the older Version 1 defect (answer 2 doubled when a full answer finishes first).
