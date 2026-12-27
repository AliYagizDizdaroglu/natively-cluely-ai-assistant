# q4-1210 night harness: independent Opus review (2026-12-10)

Reviewed against PREREG.md rev2 (sha256 0181d862...592a, re-hashed and matching), BRIEF.md and REPORT-build.md.
Read: env, config, orchestrator, run, cleanup, wow, step1, unit1, verdict1, monitor, memstop, hog, hog-child, ram, sampler,
soak, overlap, ask, gem, runs3, preflight3, export3, tally3, grade/run-graders, lib/app-chain, lib/clients (parts), flags,
heartbeat, logcount, eye, camserver, keepawake, the fake env, and the test names behind the spot checks.

## Verdict: NO-GO until B1-B3 and H1-H5 are fixed and re-tested (each is about a day's-worth of evidence, not cosmetics). After that, GO-with-fixes.

Evidence I ran (read-only, nothing started):
- `node --test test/*.test.mjs`: 175/175 pass, 17 s.
- A probe script (scratchpad, outDir = scratchpad) that imported env.mjs and called the real read-only functions:
  wowNow `{present:false}` 0.6 s; broadcastAlive false; **vramApps `[]`**; pagefile `{allocMB 38697, usedMB 2542}`;
  cFreeGB 60.4; gpuTempC 52.4; portListeners(8091) `[]` 2.2 s; effectState 'off'; procs 420 processes in 0.9 s;
  watched `chrome.exe 13428, claude.exe 26700` (**only because procs() ran first**, see B2); eventsBetween over the
  2026-08-01..03 window = `e2004: 2` (matches the real event 2004 on 08-02); last 30 days = 1001 rows named
  `StoreAgentInstallFailure1 / BlueScreen / LiveKernelEvent`.
- The real 7-counter typeperf output parsed with `parseTypeperfLine`: 2 rows, all 7 fields (commit 57.1 %, limit 71,166 MB).
- `nvidia-smi --query-compute-apps=pid,used_memory`: every row is `<pid>, [N/A]` (WDDM). `--query-gpu=timestamp,memory.used,memory.total,temperature.gpu`
  = `2026/12/10 10:07:29.352, 820, 16384, 52.81` (parseSmiLine4 reads it).
- `process.kill(pid, 0)`: alive for chrome/claude/explorer, EPERM for pid 4.
- The gem body was compared to MAIN interview60.answers.mjs lines 134 and 150-166: same keys in the same order, same URL, same header.
  **Byte-identical: confirmed.** Key read by name, held in a closure, not in any message or URL: confirmed.
- R1 reference (q4-1209 out/s1-R1.json): 20 fw values, p50 1723, p90 2881, and q4-1209 S1_IDS is the same order as STEP1.soakTop20: confirmed.

## Blockers (a false answer tonight)

**B1. A memory stop during the model load throws, and the throw is scored as INFRA (rerun), not as the memory stop.**
env.mjs:68-69 (`loadModel` reads `S.proc.exitCode` on each loop) vs env.mjs:76 (`stopLlama` sets `S.proc = null`).
Scenario: U1 loads 16 GB beside WoW -> commit hits 95 % twice -> monitor -> stopEverything -> stopLlama kills llama-server and nulls S.proc
(it polls every 500 ms, faster than loadModel's ~1 s loop) -> loadModel's next `S.proc.exitCode` = TypeError -> unit1 rethrows ->
step1.mjs:49 marks the attempt `INFRA throw` -> **the model is loaded a second time beside WoW** (the harm the stop exists to prevent),
and with WoW absent a memory stop that PREREG 0 calls FAIL ("criteria 3/4 failed by definition") becomes INCONCLUSIVE. The same throw
in runs3.mjs:47 turns a q2g load-time stop into `void-throw`. The load is the most likely moment for the stop.
Fix: `const proc = S.proc` captured once in loadModel, test `proc.exitCode`; return `{ok:false, error:'stopped (memory stop)'}` when the
proc was stopped by us. Test: a real-env-shaped unit test (inject spawn) where stopLlama runs while loadModel polls -> no throw, memStop kept,
disposition `final`, no second load.

**B2. The watched-process list is empty for the first unit, and Natively is never watched at all.**
env.mjs:40 + 86: `watched()` reads `S.procs`, which only `procs()` fills; unit1.mjs:52 calls `env.watched()` BEFORE any procs() call of the night.
With WoW present (U0 skipped, the expected case tonight) U1 is the first unit -> `watched = []` -> no Chrome/Claude exit or crash is ever checked
for the unit that decides the verdict. Separately, the dev build runs as **electron.exe** from MAIN's node_modules (bundle-1 R3-PREP and the
b1 precheck say so), but watched()/appPids() look for `natively.exe` -> the app is never watched, its crash event (named `electron.exe`) never
matches, and the overlap rule's app exclusion is empty. Broadcast (a watched group in PREREG 1.1) is not in the list either.
Criterion 1 ("no watched main pid exited with crash evidence") is therefore silently untested -> a crash of the app during U1 could read PASS.
Fix: `watched()` async, calling `procs()` itself; Natively = the root electron.exe whose ExecutablePath is under `${MAIN}\node_modules\electron`;
add `NVIDIA Broadcast.exe`; claude = the root whose path contains `\WindowsApps\Claude_` (not "first root", which can be a CLI session);
record each watched pid in step1-start.json. Test: fake env where watched() is empty until procs() is called -> U1 still has 4 watched pids;
an `electron.exe` 1000 event + exit -> FAIL.

**B3. A RESULT on an attempt that also has an INFRA reason is thrown away by the rerun.**
verdict1.mjs:37 `disposition` = final only for a memory stop; step1.mjs:55 reruns any attempt with an infra reason; judgeStep1 sees only
the LAST attempt. Scenario: attempt 1 logs a host allocation line (or a watched crash with event 1000) AND eye contact reads 'off' at the end
-> infra -> rerun -> attempt 2 clean -> **PASS**, though PREREG 1.4 says a host allocation line or crash evidence is FAIL "WoW present or not"
and "RESULTS are never retried". Fix: disposition `final` when `hostAlloc > 0` or any exit has crash evidence; or judge FAIL evidence over
all attempts. Test: attempt 1 {hostAlloc:1, eyeEnd:'off'}, attempt 2 clean -> FAIL, one attempt only.

## High

**H1. Step 1 runs without the ffmpeg camera reader.** env.mjs:56 (`cameraStart` is a no-op when camera='page'), orchestrator.mjs:44.
PREREG 0 ("before every model load and every run ... reader alive") and 1.1 (the page is "an ADDITIONAL load beside the ffmpeg reader")
both require it. The builder choice "step 1: page heartbeat = camera alive" was not in the controller's four rulings in LEDGER 07:06 and has
no hashed amendment, so by PREREG's own rule the step is void, and the load is lighter than registered. Fix: start the reader in step 1 too
(camera: 'both': reader alive AND heartbeat fresh), or write a hashed amendment before step 1. Test: step 1 fake run asserts cameraStart called
and the eye check requires both.

**H2. A q2g memory stop with WoW ABSENT is final ('stopped'), PREREG says void + rerun once.** runs3.mjs:71, pinned by runs3.test.mjs:67.
PREREG 0: "WoW absent = ... a q2g run is void (INFRA, rerun once)". Tonight it would drop a q2g repeat (excluded from the export as not
'complete') with no rerun. Fix: `kind: 'void'` for every stop, second stop = INCONCLUSIVE; flip the test.

**H3. No sweep of an orphaned llama-server.** cleanup.mjs:18-22 handles exit/signals/uncaught, but a hard kill of the orchestrator (session restart
killing a background task, taskkill /F, power) leaves llama-server holding ~16 GB of commit beside WoW, and every later unit/run then fails
preflight on "foreign listener on 8091" (INFRA twice = INCONCLUSIVE) while the orphan keeps the memory. Fix: write out/llama.pid.json on spawn;
at entry kill a stale pid whose ExecutablePath equals LLAMA_EXE (ours by path, never another program) and remove the file. Test as killStaleHog.

**H4. Fail-open safety reads.** (a) WoW: env.mjs:46 and hog.mjs:98 return "absent" when tasklist fails or times out (stdout ''), so the hog can
start/grow with WoW running. (b) hog.mjs:96: `commit`/`avail` keep the LAST typeperf value forever; if the hog's typeperf dies the hog keeps
growing on a frozen 80 % until its 24 GB cap, and Available < 1,024 never frees it. (c) memstop.mjs:13 + ram.mjs:45: a silent sampler breaks the
streak, so a dead typeperf disables the memory stop for the rest of the unit. Fix: tasklist failure = WoW unknown = treat as present (hog
refuses / frees); hog readings timestamped, older than 5 s = hold, older than 10 s = free all; monitor: no commit/avail reading for 10 s inside a
window = stop llama-server (INFRA). Tests for each.

**H5. The overlap rule's 1.5 s CPU threshold was never measured against tonight's real neighbours.** overlap.mjs:37, config.mjs:89. The camera page
runs inside the Claude desktop app (claude.exe renderer/GPU processes, not ours, matched by `claude`), and the controller's heartbeat cron wakes a
claude.exe CLI during windows. I measured 0.17-0.2 s per 10 s for those processes WITHOUT the camera page. If the page or a heartbeat turn pushes one
over 1.5 s, every unit is INFRA -> U1 INCONCLUSIVE twice: a lost night. Fix: before U0, run the probe for 2 min with the page open and the controller
idle, and once across a heartbeat turn; record the max; either exclude the Claude desktop tree (path `\WindowsApps\Claude_`) or move the threshold
by a hashed note. Not a code test: a calibration reading.

## Medium

M1. gem ">10 infra holes" reruns the WHOLE run (126 more calls) and then keeps the second run as 'complete' (runs3.mjs:94, 105). PREREG 3.1: re-run
THOSE ids after 60 min; still > 10 = gem INCONCLUSIVE. Quota risk (the gate allowed 146) and a wrong label. Fix: rerun only the hole ids; > 10 twice =
INCONCLUSIVE; tally excludes it.
M2. The tally misses PREREG 3.3 items (tally3.mjs:66-82): each guard-fired id with its final grade; empty-answer guard fires; q2g mean per 126; W + H;
WoW footnote on every q2g first-word number. Its noise caveat ("about 7 on 126") contradicts the registered one (SD 1.8 / 2.3-2.7 for W, 2 SD = W 5,
A 12-20, "not distinguishable tonight"; within-batch only). Fix before --tally; test the text.
M3. Per-process VRAM is always empty: `--query-compute-apps` returns `[N/A]` on this WDDM machine (env.mjs:48), and the graphics list is never
queried. WoW/llama VRAM in the 60-s record = null. Fix: `\GPU Process Memory(*)\Dedicated Usage` (verified here: pid_1448 823 MB ...).
M4. The memory stop can fire on ONE real sample: the 2-s monitor (monitor.mjs:37) and the 2-s row timer (ram.mjs:113) and typeperf run on three clocks,
and a typeperf value is reused for up to 6 s (ram.mjs:45), so one reading can fill two "consecutive" rows. Fix: feed memstop only rows whose typeperf
timestamp is new. Test with a repeated reading.
M5. The hog's WoW reaction is not "within 2 s": tick = tasklist (0.6 s measured, longer under pressure) + fixed 2 s sleep (hog.mjs:52); and in the U1-P
hold the parent never kills the hog on WoW (unit1.mjs only checks WoW during growth). The free itself (blocks=[] + gc) is never measured; calibration
checks only the commit rise. Fix: parent kills the hog when the monitor sees WoW; sleep = tick - elapsed; calibration also asserts commit falls
>= 1,800 MB within 2 s of a free.
M6. step1-start.json lacks the registered start record (PREREG 1.1): RAM total, pagefile setting, commit limit, top-10 by private bytes, watched pids
(env.mjs:93).
M7. A 1001 event is named by its "Event Name" (APPCRASH, BlueScreen) because the regex alternation takes the first match (env.mjs:82, seen in the real
log), so 1001 never names the process; crash evidence rests on 1000 alone. Fix: prefer `P1` for 1001. Also 2004 is counted from any provider in either
log (no ProviderName filter); low risk.
M8. Step 3 q2g "Broadcast off at the end" is read only from the effect log (runs3.mjs:74); broadcastAlive() is not checked at the end.

## Low

L1. pidAlive treats EPERM as dead (env.mjs:87; EPERM measured on pid 4): an elevated watched process would read as "exited" -> INFRA.
L2. `ours()` includes process.pid (env.mjs:28), so the signaler would allow the harness to taskkill /T itself.
L3. loadModel can wait ~900 s, not 300 (2 s fetch timeout + 1 s sleep per iteration).
L4. Latency falls back to R1 when U0 RAN but was invalid (verdict1.mjs:106-107); PREREG allows R1 only when U0 was skipped for WoW.
L5. killStaleHogReal matches the command line against a path containing "Masaüstü" read through PowerShell's OEM output: it will not match, so a stale
hog is never killed by it (it still dies on its parent check and 20-min lifetime). Fail-safe, but the code does nothing.
L6. checkGuard verifies HEAD and records the dist sha, not that the dist was built from HEAD (compare dist mtime to the commit time).
L7. countLog's host vs VRAM split is unverified against real llama.cpp failure text (no such line exists in the q4-1209 logs); a pinned-memory failure
names `ggml_cuda_host_malloc` and would be classed VRAM (INFRA), not host.

## Checked and correct
- WoW pattern (/^wow.*\.exe$/i incl. WowVoiceProxy), wowRecord fields, "WoW present" from any probe; hog never grows with WoW (child checks first tick).
- Signaler refuses foreign pids; every kill path goes to our own pids (llama, hog, typeperf, ffmpeg, nvidia-smi, graders' own child). Broadcast is
  started if absent and never stopped.
- Decision rule 1.4 in verdict1 (except B3): WoW-present INCONCLUSIVE paths (N1), 2004 alone, c3/c4/c5 thresholds, 8,333 ms max, U1-P pressure (N10),
  PASS (commit pressure untested) label.
- Soak list: 20 S1 ids then 40 of the other 106 shuffled with seed 12103; 20-s starts with delay recorded.
- Prompts byte-compared to the run folders before any request; quota gate 354; gem body byte-identical; key never printed.
- Blind export: 10 files of <= 40, no duplicate id in a file, KEY outside grade/, seeds 12101/12102, 6-hex tags.
- Graders: claude-opus-5-5 pinned, one at a time, --setting-sources project,local, --strict-mcp-config, keys-equal-ids and model check, regrade once,
  usage waits 15/30/60 to 6 h, auth loss = stop.
- Spot-checked mutations by reasoning: (1) memstop `consecutive: 1` is killed by "one sample does not" (wow-memstop-overlap.test:55); (2) making 2004-alone
  FAIL under WoW is killed by verdict1.test:38; (3) dropping `!files[i].ids.has(it.id)` in export3 is killed by s4.test:21 (3 copies per id over 10 files).
  None of the 175 tests touches env.mjs, which is where B1, B2 and H4 live: the fake env cannot show them.

## Not shown
No real llama load, hog, camera page, Broadcast, Gemini call or grader was run (forbidden). B1's race is from reading the code, not observed.
H5's numbers are without the camera page. The App-side (step 2) code was not reviewed here.

## Re-check (fix round 1)

Scoped re-check, Opus, 2026-12-10 (fresh reviewer; read env, load, watch, stale, watchdog, step1, unit1 (load + monitor wiring), verdict1 disposition,
runs3 stop paths, monitor, memstop, ram makeRow/sampler, hog real deps, wow parseTasklist, eye, orchestrator entry, overlap calibration).

### Verdict: FIXES NEEDED (one High, a few lines). B1-B3, H1-H3, H4a, H4b, H5 verified in the code. H4c (and M4) are NOT effective on the real machine.

**R1 (High): the dead-sampler stop (H4c) and the one-reading-one-sample rule (M4) never engage in the real env.**
monitor.mjs:31 keys a sample on `row.availT`, falling back to `row.t`. Only the fake env (fake-env.mjs:11) and two hand-made rows (fix-flow.test:85, :90)
carry `availT`; the real `makeRow` (ram.mjs:44-51) never sets it. Real rows therefore key on `t` = the 2-s row timer, which is new on every tick:
- a dead typeperf gives rows with `availMB/commitPct = null` but a fresh `t` -> `lastNewAt` keeps moving -> `samplerDead` never fires, and each null row
  resets the memstop streak -> the memory stop is silently off for the rest of the unit/run (exactly the original H4c).
- a typeperf value reused by makeRow for up to 6 s (STALE_MS) is fed as two "consecutive" samples -> M4 is unchanged.
Fix: in makeRow add `availT: a ? avail.t : null` (null when stale -> key null -> the dead branch counts). Test: ram.test asserts makeRow carries the
typeperf timestamp and gives `availT: null` past STALE_MS; plus a monitor test fed by real `makeRow` rows (not hand-written rows) with a frozen `avail`.
The 205 tests and 123/123 mutations miss it because every monitor test injects `availT` itself.

### Item by item
- B1 OK: load.mjs `waitHealthy` holds its own `proc`, checks `isCurrent()` (S.proc === proc) first; a stop mid-load returns `{ok:false, stopped}` (or
  "exited with code" if the kill lands first; either way `memStop` makes the disposition final). runs3:47 skips void-load when `mon.halted`; :70 = void-memstop.
- B2 OK in code: `watched()` calls procList itself; pickWatched takes ROOTS of electron (app mark), NVIDIA Broadcast, chrome, claude (`/windowsapps/claude_`);
  step 1 refuses without the app; start record carries `watched`. App-mark match against a real running dev app NOT shown (app not running now).
- B3 OK: verdict1:39 disposition final on memStop, hostAlloc > 0, or an exit with crash evidence, before the infra check.
- H1 OK: orchestrator:44 camera 'both'; cameraAlive = reader alive AND fresh heartbeat; ensureEyeContact (unit preflight) starts the reader on attempt 2.
- H2 OK: runs3:70 every stop = void, rerun once, WoW or not.
- H3 OK: llama.pid.json on spawn, killStaleLlama at both entries (our gguf in the command line, on the port or in the pid file), detached watchdog
  (image-checked kill). Low: the watchdog checks the image only, not the gguf; a recycled pid that is another llama-server.exe would be killed.
- H4a OK: parseTasklist fail/empty = present (unknown), used by env.wowNow and the hog child. H4b OK: hog readAt per real line, 5 s hold / 10 s free.
  H4c: see R1.
- H5 OK in code: 60-s calibration refuses without a fresh heartbeat, threshold max(1.5, 3 x p95), refuse p95 > 5 s, recorded in step1-overlapcal.json
  and each unit file. Not measured tonight (needs the page open).

### Mutation spot checks (by reasoning)
1. Drop `f.hostAlloc > 0` from `disposition` -> fix-flow:64 attempt 1 is infra (eye off) -> rerun -> `attempts === 1` fails. KILLED.
2. Drop the `isCurrent()` line from waitHealthy -> fix-pure:16 (proc never exits, health 503) polls to maxMs and returns 'health timeout', not stopped. KILLED.
3. Delete `availT` handling / make makeRow omit it (the real state today) -> no test fails. SURVIVES: that is R1.

### Evidence run (read-only; nothing started)
- `node --test test/*.test.mjs`: 205/205 pass, 29.8 s.
- Probe (scratchpad, outDir = scratchpad) importing env.mjs `makeRealEnv` (camera 'both'), calling only read functions:
  - `watched()` 1.26 s -> NVIDIA Broadcast.exe 7284, chrome.exe 10436, claude.exe 12992 (root, `...\WindowsApps\Claude_18.35363.2.0_x64...\Claude.exe`).
    No electron root: the dev app is not running now, so step 1 would refuse (correct). 385 processes via CIM.
  - WoW detector: `wowNow()` 0.88 s -> `{present:true, names:[Wow.exe, WowVoiceProxy.exe], unknown:false}`; CIM wowProcs gives the same two names.
  - GPU memory: `vramApps()` 1.68 s -> 42 pids; Wow.exe pid 6336 = 2,985 MB (largest), next 381 MB. Raw typeperf: 2 quoted lines, 64 cells,
    instance names `pid_N_luid_..._phys_0`: parseGpuProcMem reads them (M3 now works on the real machine).

### Not shown
The app-mark match against the real electron.exe command line (app not running; the tail is ASCII, so PowerShell's mangling of Masaüstü should not matter);
the watchdog process; a real dead typeperf; the 1001 P1 regex on a real event; H5's calibration with the page open.

## Review (live fixes 2026-12-11)

Verdict: GO. No blocking finding. Suite 209/209 pass (68 s).

1. watch.mjs:63-68 `pickWatched` - correct. Only an electron.exe ROOT is a candidate; it matches on its own line or a direct electron.exe child's line carrying WATCH.appMark (ASCII tail, so it survives the OEM-codepage mangling). MAIN's own app (children with another --app-path) is not picked; no marked child = no app (refuse). Both are pinned by the B2 live-shape test.
2. monitor.mjs:25 heartbeat - correct. tc is taken after readHeartbeats(), so every beat in the text has rx <= tc (rx is camserver's Date.now, camserver.mjs:19, same machine clock) and the age is never negative. Taking the time later can only make the age LARGER, so a genuinely stale page cannot read as fresh: the fix errs in the conservative direction.
3. env.mjs:26-31 `runAsync` - correct, exercised read-only against the real tools with a verbatim replica:
   - CIM process list 2.3 s / 191 KB, pagefile 1.6 s, tasklist 2.0 s, typeperf 1.9 s; all status 0. No maxBuffer cap (spawnSync had a 1 MB default), so large CIM output is safe.
   - stdin is left as an open pipe; PowerShell -Command did NOT hang on it.
   - Timeout: `c.kill()` acts on our own child handle only; the timed-out powershell pid was gone 1.5 s later. Get-CimInstance runs in-process: no grandchild to leak.
   - Missing exe: resolves {error: ENOENT} in 11 ms; `done` guards the error+close double fire.
   - Encoding: setEncoding('utf8') handles multi-byte splits across chunks, but PowerShell writes the OEM codepage ("Masaüstü" arrives as "Masa?st?"). This was the same under spawnSync, which is why the WATCH marks and the GGUF name are ASCII. No regression.
   - parseTasklist (wow.mjs:34): a timeout or spawn error sets `error`, so WoW reads unknown = present even when partial stdout came back. It fails closed.
4. Awaits: every non-test call site of wowNow / procs / vramApps / pagefile / portListeners / eventsBetween / startRecord / watched / killStaleLlama (step1, unit1, runs3, monitor, orchestrator, env.startRecord) awaits. None is missing.
5. Remaining synchronous work in a unit window, in the harness process: monitor minute() -> env.effectState() reads only the newest Broadcast log (the largest on disk is 1.8 MB: ms). The heartbeat and hog-status files are small. broadcastAlive and gpuTempC/smi run before or after the window (unit1:98 runs after mon.stop()); taskkill runs only on a stop. hog.mjs:100 spawnSync tasklist runs in the hog CHILD, not the harness. hog.mjs:69 cmdlineOf runs at entry, and watchdog.mjs is a separate process. Nothing found over ~2 s.

Non-blocking notes (pre-existing, unchanged by these fixes):
- env.mjs:32 `ps1` drops `error`. A timed-out eventsBetween (90 s) therefore returns partial rows as if complete (a crash-event undercount), and a timed-out portListeners returns [] = "no foreign listener". Both fail open, the same as under spawnSync. If wanted, ps1 could throw on error for those two callers.
- monitor.mjs:38 detaches minute() every 60 s. A procList that reaches its 60 s timeout could overlap the next minute(), which is harmless now that it is async.
