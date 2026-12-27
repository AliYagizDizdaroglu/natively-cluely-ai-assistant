# q4-1210 re-check of rev1 (PREREG sha 39BC3A47... verified = LEDGER; DESIGN rev1; PLAN rev1)
Fresh Opus, 2026-12-10 ~04:45 UTC. No dialogue. Read BRIEF, REVIEW-design, LEDGER, the three rev1 docs, cal-guard.cjs, q4-1209 eye.mjs /
config.mjs / out/s1-R1.json (keys + numbers only), MAIN @ 54025643 read only (LLMHelper.ts, WhatToAnswerLLM.ts, IntelligenceEngine.ts,
qwenFallback.ts, vitest.setup.ts, vitest.config.ts, scripts/build-electron.js, test ENV lists). Machine state read (no change): WoW running
(Wow.exe 9,970 MB private + WowVoiceProxy), Available 4,655 MB, commit 54.2 of 74.6 GB (73%), pagefile system-managed 38.7 GB alloc,
C: 71 GB free, VRAM 3,900 / 16,384 MiB used, **NVIDIA Broadcast NOT running** (no process; only "Integrated Camera" in PnP), Ollama
running (nothing checked resident), no `wmic` on this build (26200), `node` on PATH.

## Verdict: GO-with-fixes
- Step 2 build (PLAN Tasks 0-8) may start now; fold N5, N6, N8 into the Sonnet brief (none changes the design's shape).
- Step 1 must NOT run on rev1: N1, N2, N3 need a PREREG rev2, hashed in LEDGER before step 1.
- Step 3 must NOT run on rev1 while WoW is present: N4 (same rev2).
- All 23 first-review findings are in the text, and the ones that can be checked against the code are correct (table). The new problems
  are mostly in how rev1 handles WoW, which the first review could not foresee.

## First-review findings
| # | Status | Checked |
|---|---|---|
| B1 | fixed, but see N1/N4 | WoW regex `/^wow.*\.exe$/i` (also matches WowVoiceProxy.exe: harmless, L-a), U0 skipped, hog never under WoW, 2 s poll, ourPids test, R1 reference: `s1-R1.json` exists (status DONE, L1 flags, n 20, fw = 20 numbers in S1_IDS order, p50 1,723 / p90 2,881 / max 3,665). It holds no ids, so "paired by id" means by position in S1_IDS (L-b). |
| B2 | fixed | U1-P judges load/alloc/24-24/8,333/crash evidence; 2004 recorded only. |
| B3 | fixed, correct vs code | `qwenGate` is the closure at LLMHelper.ts:3633, checked at 3644 (breaker entry) and inside `startQwen` (3716), so stall and both-failed decline too. The only `!` is at 3799; `?? start(BACK)` is safe: `back` is used at 3800/3827/3838/3846 as a normal Leg. Residual nit L-c. |
| H1 | fixed, correct vs code | `onCuesOnce` (WhatToAnswerLLM.ts:456) is called by stripCueBlock before any prose; the engine logs `[Answer] cues:` synchronously inside onCues (IntelligenceEngine.ts:503); the expected-empty marker is inside onCuesOnce, so forwarding on pass keeps the adjacency. `restartable`'s onRestart (`cuesSent=false`, 486) stays compatible with a per-call buffer. |
| H2 | fixed, realistic | vitest.setup.ts already pins `NATIVELY_QWEN_FALLBACK='0'` per file (setupFiles); the test ENV lists (hedgeBaseline, qwenBreaker, qwenDrill.hedge, qwenFallback.hedge, hedgeRedirect, midAnswerRestart, answerCap) delete-and-restore only their listed names, so a setup `NATIVELY_ANSWER_GUARD='0'` survives them. Holds only if the flag is read per call (DESIGN's `xxxEnabled(env=process.env)`), not cached at import: say so in Task 1 (L-d). hedgeBaseline.test.ts untouched + diff check in Task 9: present. |
| H3 | fixed | host vs VRAM grep split; nvidia-smi 2 s + per-process 60 s; headroom reported. |
| H4 | fixed in intent; two defects | N5 (`node` is not on a user's PATH; Electron's execPath is electron.exe) and N6 (command-line lookup: no wmic here; startup cleanup not flag-gated). Watchdog on Windows is feasible (detached child survives a /F kill of the parent). Note: libuv puts non-detached children in a kill-on-close job object, so a non-detached llama-server likely dies with Electron anyway; smoke 8 cannot tell which one killed it, which is fine for the outcome. |
| H5 | fixed | main pids only; crash evidence defined; clean exit = INCONCLUSIVE. |
| H6 | fixed, verified | No `feat/local-llama*` branch, no wt-llama yet; nested wt-d1..d3 exist. Junction not needed: whole-turn\node_modules holds only `.vite`, so Node/vitest resolution walks up to MAIN\node_modules (966 entries). |
| M1-M7 | fixed | M1 as U1-P (see N7), M2 60 ids, M3 local page (see N2), M4 drills at the guard input + meta2/error, M5 Task 3 #8, M6 Task 2 require, M7 smoke WoW/VRAM/first-token + no AUTOSTART in step 1. |
| M8 | handled by ruling | DESIGN "Scope reading" + first morning-report item; LEDGER ruling recorded. |
| L1-L6 | fixed | cal-guard.cjs regexes now equal DESIGN's verbatim; L2 Task 7; L3 medians + one repeat; L4/L5 present; L6 Task 3 parser grep + NOT covered. |

## New findings

### N1 (BLOCKER for step 1): with WoW present, criteria 1 (event 2004) and 5 (latency) still FAIL `-lm none` for WoW's load
- rev1 makes criteria 3/4 INCONCLUSIVE under WoW ("foreign load") but leaves 1 and 5 as FAIL.
- Tonight's numbers: committed 54.2 GB of a 74.6 GB limit with WoW, before the app or the camera page. U1 adds ~16 GB private commit, so
  ~94% before the pagefile grows. Event 2004 (low virtual memory) is likely, and it is WoW plus the model, not the model alone.
- Criterion 5 under WoW compares to R1 (idle, no game). A game rendering on the same GPU can slow first words; that is not `-lm none`.
- **Fix (rev2):** with WoW present, a criterion-1 failure on event 2004 alone, or a criterion-5 failure on median/p90, = INCONCLUSIVE
  ("foreign load"). Real crash evidence (1000/1001 naming a watched process, non-zero exit), a host allocation line, or max > 8,333 ms
  stays FAIL. Say in the report that tonight's realistic best outcome is PASS or INCONCLUSIVE, which ships L0 config with the flag OFF.

### N2 (BLOCKER for step 1): the Broadcast rule and the camera liveness cannot be met by a detached harness as written
- §0 keeps the q4-1209 Broadcast rule (eye.mjs). `ensureEyeContact` and `eyeGuard` require `env.cameraAlive()` and restore through
  `env.cameraStart/Stop()`, which are the ffmpeg reader. §1.1 says that reader "is not started", so every unit fails the eye check, and
  the units end INCONCLUSIVE.
- The camera page's frame counter lives in the Claude browser pane. The orchestrator is a detached node process and cannot read it.
- `requestVideoFrameCallback` stops in a hidden or minimised pane (no rendering), and Chrome cuts hidden-page timers to once a minute after
  5 min. An unattended pane is likely hidden, so "live >= 20 fps" reads false.
- Broadcast is not running right now, and `Camera (NVIDIA Broadcast)` exists only while it runs. The built-in pane's camera permission is
  also unproven.
- **Fix (rev2):**
  - Keep the ffmpeg reader for eye.mjs exactly as q4-1209 did. Broadcast serves several consumers at once.
  - Open the browser page as an ADDITIONAL load. It counts frames in a Worker with `MediaStreamTrackProcessor`, which visibility does not
    throttle, and POSTs `{frames, t}` every 5 s to its own localhost server, which appends to a heartbeat file the harness reads.
  - Live = the heartbeat is < 90 s old and averages >= 20 fps over the unit.
  - Setup gate before U1: Broadcast started (eye.mjs may start it), the page opened, the permission granted, and the heartbeat seen.
  - If the pane cannot open the camera: record "video-call stand-in unavailable" and run with the ffmpeg reader only. That is not
    INCONCLUSIVE; disclose it.

### N3 (HIGH, step 1): U1 under WoW has no stop to protect the game
- The B1 ruling keeps the hog away from WoW because 90-95% commit can fail the game's allocations. U1 itself reaches ~94% with WoW
  present (N1 numbers), and nothing stops it.
- **Fix (rev2):** WoW present during U1 or step 3 q2g: if % committed >= 95 or Available < 1,024 MB for 2 consecutive samples, stop
  llama-server at once. The unit = INCONCLUSIVE ("stopped to protect WoW"). Report the numbers.

### N4 (BLOCKER for step 3 while WoW is present): q2g falls back to L0, the config proven to starve RAM
- §3.1 uses L1 only on a step 1 PASS, else L0. With WoW open, step 1 is likely INCONCLUSIVE (N1), so step 3 would run L0 for two full
  repeats beside a 10 GB game.
- L0 took Available to 208-472 MB on 12-09 WITHOUT WoW. U0 is skipped under WoW for exactly this reason (B1).
- **Fix (rev2):** step 3 always uses L1. It is a lab measurement, not the ship decision: same weights, same speed on 12-09, and `-lm none`
  changes no outputs. Or: L0 only with WoW absent, else q2g is deferred and reported "blocked: WoW". Add N3's stop either way.

### N5 (HIGH, DESIGN H4 / PLAN Task 7): the watchdog runs `node -e`, but Electron's `process.execPath` is electron.exe
- A packaged app, or a user without Node installed, gets ENOENT, so the watchdog silently does not exist. The dev smoke passes because
  node is on this PATH, and it would also pass through the libuv job kill.
- **Fix:**
  - `spawn(process.execPath, ['-e', src, ...], {env: {...env, ELECTRON_RUN_AS_NODE: '1'}, detached: true, windowsHide: true,
    stdio: 'ignore'}).unref()`.
  - Handle the watchdog's own spawn `'error'` (L2 pattern).
  - Before `taskkill`, it re-checks that `<server pid>`'s image is llama-server.exe (pid reuse).
  - Pin all three in Task 7's test.

### N6 (HIGH, DESIGN H4 / PLAN Task 7): stale cleanup is unspecified on this OS and not gated by the flag
- "Its command line contains our exe" needs a process command-line query. `wmic` is absent on build 26200. The implementer must use
  `powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter 'ProcessId=<n>'"` (measured ~0.3 s warm here; a cold
  powershell.exe spawn ~1 s), run async, never on the startup critical path.
- DESIGN runs the cleanup "at app startup" with no flag condition. That spawns netstat and powershell on every launch for every user,
  which contradicts "both flags off = byte-identical" and the main.qwenWiring pin.
- **Fix:**
  - Run the startup cleanup only when the llama flag is ON or `<home>\.natively\llama-server.pid` exists.
  - A failed or timed-out command-line lookup = foreign (UNAVAILABLE), never killed.
  - Test: flag off + no pid file -> no child process spawned at startup.

### N7 (HIGH, sequencing; no doc states it): the step 2 build and the reviews overlap step 1's measurement
- A Sonnet build runs the full vitest suite, two tsc passes and esbuild (several GB RAM, CPU), and Opus graders/reviewers run beside it.
  During a step 1 unit with WoW absent, that load can FAIL criteria 3/4/5 outright (only WoW makes them INCONCLUSIVE).
- **Fix (rev2 + controller ledger):**
  - No build, test, tsc or app smoke while a step 1 unit or a q2g run is in its window. The harness records the top-10 processes per
    60 s; a node/tsc/vitest process from the WT in the window = INFRA (rerun once).
  - Write the night order in LEDGER: build (Tasks 0-8) -> step 1 -> code review + fixes -> smoke -> step 3 -> grading. Or step 1 first.

### N8 (MEDIUM, PLAN Conventions): `npx tsc` in WT will not find TypeScript
- WT has its own package.json, so npm's local prefix is WT, and WT has no node_modules/.bin. `npx tsc` then fetches or offers the
  unrelated registry package `tsc`, which is a stub that fails, or it hangs on a prompt. Either way the gate cannot finish unattended.
- **Fix:** use the precedent form (fix-1130/fix-1202 briefs): `node "<MAIN>\node_modules\typescript\bin\tsc" --noEmit -p .` and
  `... -p electron/tsconfig.json` (6-error baseline).

### N9 (MEDIUM, DESIGN smoke): the smoke can wait forever, and its VRAM gate may be unreachable
- "WoW running = no smoke - the controller waits or asks" has no bound; unattended, nobody answers.
- "free VRAM >= 14,500 MiB" has no provenance. q4-1209's Q2 peak was 14,482 MiB TOTAL used, including Broadcast and the desktop. So the
  model needs about 14,482 minus the pre-load baseline. Requiring 14,500 FREE means <= 1,884 MiB used before load, with Broadcast, eye
  contact, Chrome, Claude and the app's own window. That may never hold.
- **Fix:**
  - Derive the gate as (q4-1209 Q2 delta = peak - its pre-load used) + 512 MiB, with the derivation in a comment.
  - Add a deadline: WoW still present or VRAM still short at <time> -> "smoke not run: <cause>". Step 3 does not depend on the smoke; the
    morning report says the app path is unproven live.

### N10 (MEDIUM, PREREG 1.3/1.4 U1-P): the hog's 95% stop and the model's own +16 GB commit make "pressure created" near-impossible
- The hog holds 90-92%. Spawning L1 then adds ~16 GB commit. % committed crosses 95 before or while the pagefile grows, so the hog
  "frees ALL", and the hold's samples fall below 90%. U1-P ends "untested: safety stop" by construction.
- **Fix (rev2):** define pressure as "commit headroom at spawn < 16,384 MB (the load must force pagefile growth)", judged at spawn.
  - During the load window (spawn -> health 200 + 30 s), the hog's free-all trigger is Available < 1,024 MB or disk floor only, not 95%.
  - The hold requires >= 85% committed in >= 80% of samples.
  - Or state now that U1-P is expected "untested". Moot tonight while WoW is open.

### Low
- L-a: `/^wow.*\.exe$/i` also matches WowVoiceProxy.exe, which may outlive the game. Fine as "present"; log which image matched.
- L-b: R1 has no ids: say "paired by position in S1_IDS (s1.mjs order)".
- L-c: on a late decline at 3799, `backIsQwen` stays true and the 3649 line already said `back=qwen-local`. Set `backIsQwen = false` there
  and make the late line the one that names the real back, so flight parsers that read `back=` are not misled.
- L-d: Task 1: the flags must be read per call (not cached at import), or the setup '0' / guardOn '1' split does not work.
- L-e: a final trip ends in the generic catch (`both the primary model and the X fallback failed: ...`), not the DESIGN wording
  `[No answer — answer guard: <kind> — ask again]`. Add an `AnswerGuardTrip` branch to the catch and pin the exact text in Task 3 #3.
  Also enumerate a trip after ANSWER_RESTART (`shown` = true -> strip; a final there appends NO_ANSWER after a partial answer).
- L-f: meta_subject also matches "The user table needs an index..." (verb list contains `needs`). On Gemini, a false trip costs one retry,
  not damage. Add that near-miss to the Task 1 table as an accepted trip, or require `is`/verb within 2 words.
- L-g: the PLAN Task 9 lab check "cal-guard.cjs against the BUILT patterns" needs a variant that `require`s classifyHead from
  dist-electron. Name it (cal-guard-built.cjs) and calibrate it on one known id first.
- L-h: vitest.setup's real-fetch backstop blocks only :11434. Add :8091/:8092 so a llama test that forgets to stub fetch fails loudly.
- L-i: `LLAMA_LOAD_MODE_NONE` flips after step 1 only through a test-first one-line commit, re-built and covered by the code review.
  State that the order is build -> step 1 -> flip.
- L-j: unattended night: the docs do not mention ACTIVE-WORK.json + the heartbeat cron, or the 85% usage stop before each agent launch
  (BRIEF constraint). Put both in LEDGER's night order (N7).
- L-k: smoke 8 hard-kills the app mid-meeting on the user's real natively.db. WAL is crash-safe and flights kill the app routinely, but
  launch via the key wrapper (real AppData, never the shadow) per project_claude_sandbox_appdata.

## Not covered by this re-check
- I ran no suites, tsc or builds, and no app, model or browser. The camera-in-pane and the libuv job-object claims are unproven here.
- I did not re-run cal-guard.cjs (the author reports 11/11 and 0/6,218 after L1).
- I did not read faultDrill.ts, app-chain.mjs or run-graders.mjs.
- Machine state is a 04:44 UTC snapshot; WoW or Broadcast may change.
