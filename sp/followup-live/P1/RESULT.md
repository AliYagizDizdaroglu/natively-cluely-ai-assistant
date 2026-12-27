P1 PASS WITH DEVIATIONS

Script: `P1/p1.mjs`; raw output: `P1/p1.out.txt` (0 model/API calls, nothing in MAIN edited). MAIN HEAD = `20e43a8c0eee632f20978ecc29d020db12a7cf4b` (matches the pin). `git status --short` on the four router .ts files: empty (clean).

Deviation: the app's router context (266 chars, sha12 `b2a43a2159a2`) is not the harness's profile capture (3545 chars, sha12 `dd74bbdeaec1`). Per spec, a deviation, not a failure.

## Check 1: l20d/instruction.txt == ROUTER_INSTRUCTION
| item | sha256 | note |
|---|---|---|
| `sp/l20d/instruction.txt` (raw bytes, no CR) | e29bf3810128854c115214a50205ac7aa992e84bfcf35dd13147340a8cd41f3f | |
| `ROUTER_INSTRUCTION` parsed from `electron/audio/routerInstruction.ts` | e29bf3810128854c115214a50205ac7aa992e84bfcf35dd13147340a8cd41f3f | |
| built `dist-electron/electron/audio/routerInstruction.js` constant | e29bf3810128854c115214a50205ac7aa992e84bfcf35dd13147340a8cd41f3f | |
Result: equal byte for byte (raw and after LF normalisation; built == source == file). Calibration: identical -> match, one byte flipped -> mismatch.

## Check 2: OLD system == buildRouterSystem(ctx)
| item | sha256 | chars |
|---|---|---|
| router40 harness `buildRSystem('B')` (instruction + context + BLOCK_B) | 4571f563321f6d9cf738c04b05933016bca9521df5e712142c3472d6009041c5 | 5483 |
| BUILT `dist-electron/electron/audio/LiveRouterSession.js` `buildRouterSystem(ctx)`, same ctx | 4571f563321f6d9cf738c04b05933016bca9521df5e712142c3472d6009041c5 | 5483 |
Result: byte-for-byte equal; equals the registered B system sha (4571f563...). ctx = harness captured profile context (sha256 dd74bbdeaec1...3792, 3545 chars). Built `ROUTER_SHAS_OK` = true. The built module loads from plain node (createRequire, absolute path; `@google/genai` is required lazily inside defaultConnect, so not needed to load). Calibration: identical -> match; built system with one context byte flipped -> mismatch vs the harness system.

## Check 3: built routeReader.js / routerArbiter.js
| file | sha256 | mtime (UTC) |
|---|---|---|
| `electron/services/routeReader.ts` | 6a4641f7b5bc9e0ee100124712f20d90942b4a5c001cf2a2c8d26f0baa6f7c3e | 2026-10-06 21:46:10 |
| `dist-electron/electron/services/routeReader.js` | dd4e279b9d9a557df40d691252b82c59be351c4a86c73a0641fedf4720a94f0d | 2026-10-25 19:55:59 |
| `electron/services/routerArbiter.ts` | 1badfe673e3dab3b72eeb8b92a79e33f463e4f7da631e3f6241746f473805c89 | 2026-10-20 14:29:51 |
| `dist-electron/electron/services/routerArbiter.js` | 91de25eb5e5f34d9c6c5a55a3215546d7cbf0e6ec64004e3bbe3f4acc3dbc13e | 2026-10-25 19:55:59 |
| `electron/audio/LiveRouterSession.ts` | 9c820022caf13a8ef9913b4d0fae31bc20c714e81368e7d62b1bf587f9d898e1 | 2026-10-08 15:50:41 |
| `dist-electron/electron/audio/LiveRouterSession.js` | 90bd896491e79340606e8ce926b687da11489c054a9c6434a26d59104f9f3c47 | 2026-10-25 19:56:00 |
| `electron/audio/routerInstruction.ts` | 8c5c1920ef8a0ffee2a4f16f5a697e01482759469211f1b499f53850be8f90e2 | 2026-10-06 21:09:35 |
| `dist-electron/electron/audio/routerInstruction.js` | 606b13d9b03170fd7da5e2836718e791a7147e675adc37ba5d99f07020e998db | 2026-10-25 19:56:00 |
- All four dist files load with `require` (exports: routeReader 12, routerArbiter 2 = `LIVE_LABEL`, `RouterArbiter`).
- Dist is newer than every source (built 2026-10-25 22:56 +03:00); last commit touching the four .ts = `197f9f5f` 2026-10-20. Not older.
- Provenance: each `.js.map` embeds `sourcesContent`; its sha256 equals the current .ts sha for all four files, so these four were built from this tree's current text. Calibrated (identical -> match, one-byte flip -> mismatch).
- Build marker: the dist files carry none (0 marker strings); the proof is the sourcemap content sha plus the mtime above, not a marker.

## Check 4: context vs the 2026-10-26 smoke connect line
Four connect lines on 2026-10-26 in `verbal-diag.log` (05:01:10Z, 05:11:10Z, 17:10:59Z, 17:21:00Z), all identical: `block_sha12=e11c240063ea instruction_sha12=e29bf3810128 context_sha12=b2a43a2159a2 context_chars=266`.
| item | sha12 | chars |
|---|---|---|
| smoke (app) | b2a43a2159a2 | 266 |
| harness capture (s50k S1Q02 CONTEXT slice) | dd74bbdeaec1 | 3545 |
DEVIATION: different context. The block (e11c240063ea) and instruction (e29bf3810128) sha12 are identical in the app and the harness. Effect: the replay's system prompt is 5483 chars vs the app's ~2204 (instruction + 266 + block, derived not measured), so context-sensitive behaviour is not reproduced exactly; rev8 section 7 already says "Context is the profile-only capture".

## Not checked
- Which of the four 10-26 connect lines is "the" smoke (the 17:10-17:21Z pair is the later one); the 266-char context text itself is not logged, so its content was not compared.
- Whole-tree provenance: only the four router files were compared to their sourcemaps; other dist files (e.g. `unknownMarkerFilter`, `GeminiLiveRouter`, required by routerArbiter / LiveRouterSession) were not compared to their sources.
- Behaviour of the built modules beyond load and `buildRouterSystem` (that is P5/sim-f); `@google/genai` live connect path; no live app, no API call.
