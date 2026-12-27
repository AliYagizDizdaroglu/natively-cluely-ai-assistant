# T6 report: wiring in main.ts, router-mute drill (commits 62616b9a, 4fc2e13c)
Written after the fact from the commits. The failing runs and mutants of 62616b9a were not recorded.

**Changed in 62616b9a** (854+, 17-)
- `electron/main.ts`: spotter creation and switch `newSpotter` :1088, `applyPipeline` :1106; `watchSpotter` :1148 (2 min down); `onRouterSession` :1167; `onSpotterMarked` :1178; `spotVoice` :1184; `spotTurnIs` :1194; `spotDispatched` :1201; `setPipelineVersion` :2492; `routerPcm` :2761; hooks of the T6 table.
- `services/faultDrill.ts:1-24`: `router-mute` kind.

**Tests in 62616b9a**
- `main.v2Wiring.test.ts`: source-text pins of each hook, switching, 2-min down, drill, review-T47 points.
- `services/spotter.wiring.test.ts` (9): the real chain in main's order.
- `audio/LiveRouterSession.refuse.test.ts`: quota refusal; `spot` given but off equals absent.
- `services/faultDrill.routerMute.test.ts`: parse and refusals (a new file; the brief named `faultDrill.test.ts`).

**Fix 4fc2e13c** (review-final F1)
- Cause: `setLiveMode` leaving `auto` runs `resetTurn()`, which drops the spotter; `applyPipeline()` then saw no change and asked for no refresh.
- `main.ts` `setLiveMode` (:2456): ask `askVersionRefresh()` when a spotter existed before the reset. Mode `off` asks nothing (the session is stopped).
- Way back to `auto`: `applyPipeline()` already asks; now pinned.
- Tests: `main.v2Wiring.test.ts` runs the real `setLiveMode`, `applyPipeline`, `dropSpotter`, `resetTurn`, `askVersionRefresh` on a bare object (3 tests).
- Failing first: `expected [ 'version' ] to deeply equal [ 'version', 'version' ]`.
- Mutant (the `spotted &&` guard removed): `Version 1 never asks` fails.
- After: v2Wiring + spotter.wiring 37 passed; tsc root 0, electron 6 known.

**Not exercised:** live app, real 4 Live, real session swap on a mode change; `resetTurn` callers other than the Live mode (meeting start and end) were not changed.
**Commit trailer:** Sonnet 5.6, not the Opus line in COMMON.md.
