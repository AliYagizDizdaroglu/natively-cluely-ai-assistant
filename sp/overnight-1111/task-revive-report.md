# task-revive report
Branch feat/turn-revive-default-on, commit 3a800be5, base b763ef77 (verified).

Files:
- electron/services/interviewerTurn.ts: turnReviveEnabled now calls switchOn; doc comment updated
- electron/services/turnFeed.ts: switchOn exported (one word); turnFeed imports only types from interviewerTurn, so no runtime cycle
- electron/services/interviewerTurn.revive.test.ts: flag tests rewritten

Callers:
- main.ts calls turnReviveEnabled(); unchanged, picks up the default.
- main.answerQueueWiring.test.ts only source-pins the call; unchanged.
- Golden records flight-eq-AMENDMENT-A8.rev3/rev4 state unset=off: historical, untouched.
- No bundle2Replay/logReplay harness references the flag.
- Startup line format unchanged.

Red: new test on old code -> 2 failed (unset expected on got off; startup line off vs on). Green after the change.
Cases: unset, '', '1' on; '0' off; 'yes' and '2' throw.

Gates:
- tsc -p electron/tsconfig.json: 6 errors before, 6 after.
- vitest revive + wiring tests: 36/36 pass.
- vitest electron/services/: 53 files passed, 1 skipped; 727 passed, 53 skipped, 0 failed.

Not shown: no live run; main.ts wiring only source-pinned.
