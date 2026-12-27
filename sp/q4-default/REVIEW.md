# REVIEW of q4-default/PLAN.md (2026-12-18, Opus, read-only, code at MAIN fix/coding-style-suffix-all-gemini @ 0f3a9867)

Verdict: **not ready to build as written.** The file:line claims are accurate. Three correctness defects need fixing first. (1) Existing tests pass an explicit env, so after C1 they would run the REAL `startLlama` and could spawn llama-server.exe on this machine. (2) After C6 the gate no longer reads the flag, so the C9 pin no longer protects the hedge tests, and the plan never defines the backend before a meeting. (3) A meeting that ends or quits while 'pending' has no stale-result guard. One behaviour regression: missing files or no NVIDIA now give 'none' where today Ollama runs. The Ollama resource gate and the /api/ps pre-release are extra guards nobody asked for. Cutting both fixes two of the findings below.

## A. File:line claims (all checked against 0f3a9867)
| Plan line | Claim | Code | Note |
|---|---|---|---|
| C1 `llamaServer.ts:54-59` | localLlamaEnabled | matches | -- |
| C2 `:3,1`, `:96-110` | header + describe | header is lines 1-5 (line 3 "default OFF"); describe is 95-112 | nit |
| C3 `qwenFallback.ts:241-246` | qwenMeetingStart | matches | -- |
| C4 `:248-254` | qwenMeetingEnd | matches | -- |
| C5 `:266-269` | qwenQuitRelease | the function is 266-278; the llama early return is line 269 | nit |
| C6 `LLMHelper.ts:3635-3636` | qwenGate | matches | -- |
| C7 `:3723-3725` | leg choice | matches | -- |
| C8 `main.ts:2129/2631/3837-3839/3860-3861/4116` | wiring | all match | see A1 |
| C9 `vitest.setup.ts:12`, `vitest.setup.test.ts:7` | delete / toBeUndefined | match | see B1/B2 |
| C9 "13 test files set FALLBACK='1'" | -- | 13 test files mention the flag (`git grep -l`), not all of them set '1' | nit |
| C10 `qwenShadow.ts:28-31` | shadow only with fallback '0' | matches | -- |
| sec 2 launchers | app-idle:39, smoke-run:100, launch-flight.cmd:231/245, gen-launchers:144/169, arm.cjs:280 | all match | **list is incomplete**: see D1 |
| P0 "used + 16,400 + 2,000" | -- | code gate is `used + 16,400 <= 0.9 * limit` (llamaServer.ts:361); the +2,000 is the lab gate's allowance for the app's own commit (n5 LEDGER "36,333 +18,400") | nit: say so, because P0 runs with the app closed |

A1 (nit). C8 says "no logic change" in main.ts, but behaviour does change. At every app start, `llamaStartupCleanup` (main.ts:3860) now runs `netstat` + a PowerShell CIM lookup (`checkPort = on`, llamaServer.ts:325-328). `describeLocalLlamaAtStartup` now stats files. That breaks the header promise "byte-identical with the flag off". Fine for a personal app. Name it in C8 and edit the comments at llamaServer.ts:3 and :317-320 and main.ts:3859.

## B. Correctness
**B1. Explicit-env tests would run the real llama start (correctness, highest).** `qwenFallbackMeeting.test.ts:37` (`ON = { NATIVELY_QWEN_FALLBACK: '1' }`) and `qwenQuitRelease.test.ts:3` pass their own env object and do **not** mock `./llamaServer`. After C1, `localLlamaEnabled(ON)` returns true, so `qwenMeetingStart(ON)` calls the real `startLlama` with real deps. On this machine the exe and the gguf exist under `~/natively-models`, so the real probe runs (PowerShell + nvidia-smi), then the real `cleanStale` (netstat). If VRAM and commit fit, the real `cp.spawn` of llama-server.exe follows: a 16 GB load inside vitest. The vitest.setup fetch backstop blocks only fetch, not the spawn. Separately, `qwenFallbackMeeting.llama.test.ts:12` (`OLLAMA = { NATIVELY_QWEN_FALLBACK: '1' }`), meant as the Ollama path, silently turns into the llama path. The C9 pin of `process.env` cannot reach any of these.
- Fix: in the plan, list every test env object without `NATIVELY_LOCAL_LLAMA` that means "Ollama path" and give it `'0'`: qwenFallbackMeeting.test.ts ON, qwenQuitRelease.test.ts ON, qwenFallbackMeeting.llama.test.ts OLLAMA and :79. Also list the tests that use `delete` to mean "off": `qwenFallback.hedge.llama.test.ts:110,122`, which now means ON, and `llamaServer.test.ts:20` (`''` -> false, now true) and `:87`. Add one guard test: real `startLlama` deps are never used in a unit test (for example, `vi.mock('child_process')` in the setup throws on spawn), so a regression fails loudly instead of loading a model.

**B2. C6 makes the C9 rationale and T11 wrong, and the initial backend is undefined (correctness).** Once `qwenGate` reads `backupBackend()` instead of the flag, the flag pin in vitest.setup no longer decides what the hedge tests see. The module backend does, and only `qwenMeetingStart` sets it. The hedge tests (qwenFallback.hedge*.test.ts, qwenBreaker, qwenDrill.hedge, qwenRunnerOptions, hedgeBaseline*) never start a meeting. With an initial value of 'pending' or 'none', every Qwen leg is skipped and those suites fail or pass for the wrong reason. The plan never names the value before the first meeting, between meetings, or with the flag '0'. Today with the flag '0' the gate passes at any time, because Ollama is used even outside a meeting.
- Fix: define the backend as a function of flag + meeting state. Flag '0' (or llama off) -> always 'ollama', so the gate passes exactly as today. Flag on, no meeting -> `llama-off`, as today with '1'. Add a test hook (`setBackupForTest`) for the hedge tests. Rewrite T11: the setup pins '0', and one hedge test with the flag unset and no meeting asserts `skipped reason=llama-off`. That test would pass even if C1 were missing, so add a second assertion that would fail without C1.

**B3. Ending or quitting while 'pending' needs a meeting token (correctness).** The decision coroutine awaits `startLlama()`. After `stopLlama` or `killLlamaSync`, the state is 'off' (llamaServer.ts:490/493/512), which is neither ready, unavailable nor down. Section 3 step 4 does not say what 'off' means, and a literal "not ready -> run the rule" sends `warmQwen` after the meeting ended or the app quit. A quick end -> start lets the OLD coroutine overwrite the NEW meeting's backend. T10 covers a stop during pending. It does not cover a quit during pending (killLlamaSync) or the rapid end -> start overwrite.
- Fix: capture a meeting generation at `qwenMeetingStart`. After every await, return without setting or warming if the generation changed. Add T10b: quit during pending -> no Ollama request, backend unchanged. Add T10c: end -> start during pending -> the first coroutine's result is dropped.

**B4. "Missing files fall back to Ollama, which is today's behaviour" is false (correctness / regression).** Step 4 runs a fresh `probeResources()` before Ollama, and T7 makes a probe error give 'none'. A machine without nvidia-smi (no NVIDIA GPU), a non-win32 machine (`win32 only`, llamaServer.ts:353), or any machine without the lab files (the public fork) therefore goes from "Ollama Qwen3.8" today to "no backup". The same happens when llama's own probe failed ("resource probe failed"): the second probe usually fails the same way.
- Fix: for `missing exe` / `missing model` / `win32 only`, call `warmQwen` directly, with no probe. That is exactly today's default. Better still, cut the gate (C1 below).

**B5. 'ollama' is declared before Ollama has proved anything (missing).** `warmQwen` swallows every failure (qwenFallback.ts:223-224). If Ollama is absent or the model is not pulled, the meeting line says `local backup: ollama` and every leg then fails per answer. That is a silent no-backup, which the user ruled out.
- Fix: have `warmQwen` return ok/failed, and log the final `local backup:` line after the warm-up: `ollama` or `NONE (llama <why>; ollama warm failed <msg>)`. Add a test. Note that a cold Qwen3.8 load takes up to 228 s, so either the line comes late or a second line follows. Pick one.

**B6. Step 1 contradicts T3 and the existing contract (correctness).** Step 1 sends `GET /api/ps` (and maybe a release) before every llama start. T3 asserts "zero Ollama requests", and `qwenFallbackMeeting.llama.test.ts:1-2` pins "NO Ollama request". One of them must go. See C2: cut step 1.

**B7. VRAM after a kill (missing).** Step 4 probes "fresh" right after `await stopLlama()` / killPid. taskkill returns before the driver frees the model's VRAM. With the gate in place, the probe can read the dying process's memory and pick 'none'. This does not apply if the gate is cut (C1). If it is kept, wait until `tasklist` shows no llama-server.exe, or poll nvidia-smi.

## C. Simplicity (the user dislikes extra guards)
**C1. Cut the Ollama resource gate (simplify, the biggest cut).** The user's ruling is "if Qwen4 can't start, fall back to Qwen3.8 on Ollama". Today's default Ollama path (`warmQwen`, line 245) has no gate, and with the flag '0' the plan still leaves it ungated, so the same load would be gated on one path and not the other. The gate's commit constant is unmeasured (step 4 says so). Its VRAM bar of 13,977 is higher than llama's 13,900, so by the plan's own §9 a VRAM refusal always ends in 'none'. Removing it deletes `OLLAMA_QWEN_*`, T5, T7, B4, B7 and most of 'none'. 'none' then remains only for an Ollama warm-up failure (B5). P5 still measures Ollama's commit delta. Add a gate later only if that number shows a pagefile risk.

**C2. Cut step 1 (/api/ps pre-release) (simplify).** Without the gate it is not needed. A resident Qwen3.8 makes llama refuse on VRAM, then the fallback picks Ollama, which is already loaded and answers at once. Both are never loaded together. This also resolves B6 and deletes T8.

**C3. Keep the gate reasons on llamaState; drop 'pending' as a new state (simplify).** 'pending' is llama's own 'loading'/'warming', so `llama-loading`/`llama-warming` already fall out of `llamaState()`. The backend can be `'llama' | 'ollama' | 'none'`, decided per meeting. The gate becomes: backend 'ollama' -> pass; 'none' -> `backup-none`; otherwise today's `llama-${llamaState()}`. That is less new code and fewer new reason strings (T9 shrinks).

**C4. T12 (simplify, minor).** qwenShadow.test.ts already pins "shadow off unless fallback '0'". With C1 making llama off under fallback '0', one assertion added to the T1 block is enough. A new test is not needed.

## D. Missing
**D1. Launcher list is incomplete (missing).** These also clear or set the flag in n5-1216/launch and were not listed:
- `launch-flight-drill.cmd:231/245`
- `launch-smoke.cmd:203/213`
- `launch-step1-app.cmd:147` (`set NATIVELY_LOCAL_LLAMA=`)

In cmd, `set X=` unsets the variable, so after the flip that launcher loads llama. Decide which ones should stay Ollama and set `'0'` in them. §9's last bullet admits the gap without closing it. Fix: `grep -rn NATIVELY_LOCAL_LLAMA natively-lab/sp/*/launch` once and classify every hit.

**D2. States named vs tested.** Each state, whether it is named, whether a test covers it, and whether it is safe:
- llama ready: named; T3; safe.
- Unavailable for missing exe/model or win32: named; T4; **regression B4**.
- Unavailable for commit or VRAM: named; T5; safe; cut if the gate goes.
- Port in use (foreign listener): **not named**. Untested. With the gate it probably ends in 'none'; without it, Ollama.
- Resource probe failed: named; T7; B4.
- Down (load timeout / exit / warm-up): named; T6; B7 applies.
- Mid-meeting crash: named; covered by today's tests; acceptable, user decision 1.
- Quit during start: **partly named**; no test; B3.
- Fast end -> start: **not named**; no test; B3.
- Flag '0': named; existing tests; **B2**: the backend must make the gate pass.
- Fallback '0': named; T1/T2; safe.
- Ollama absent: **not named** (only T8's /api/ps fetch error); no test; **B5**, a silent no-backup.
- Both refused: named; T5; safe.
- Before the first meeting: **not named**; no test; B2.

**D3. The P5 forced fallback does not test the likely real case.** P5 forces `missing model`. The real case in an interview is a commit refusal (§1, §9). Without the gate (C1) that difference does not matter. With it, the "if P0 fails" extra meeting is the only live exercise of the gate, so make it mandatory and not conditional.

## E. Pass bars
**E1. Flight bar `in-app good >= 43` sits inside normal noise (correctness of the bar).** n6 REPORT: "usual range 40-46 good". Earlier flights gave 41/6/0 and 43/4/0 with no change to the code. A bar of 43 would fail a normal flight about a third of the time. Fix: good >= 40 (the floor of the usual range), plus a per-question compare in which every new non-good answer gets a named cause. A wrong answer from a Qwen leg still fails the flight.

**E2. "0 wrong beyond n6's 1" is ambiguous (nit).** Write it as "wrong <= 1 per grader, and none from a Qwen leg".

**E3. "TTFT within noise of n6" is not measurable (missing).** n6 REPORT gives a load-dependent range of 3.8-14.9 s for p90. Either make it a bar, p90 <= 14.9 s with Gemini load noted, or drop it as a pass criterion and only report it.

**E4. "0 legs = INCONCLUSIVE for the backup" is too strict (simplify).** On a healthy Gemini day Qwen joins a few answers in a hundred, so 0 legs is the likely outcome. The flight's job, per §9, is to prove that the default reaches the process. The startup line `on (default)`, `local backup: llama`, and `tasklist` showing llama-server.exe during the meeting prove that on their own. Make legs a bonus. P3 (the drill) is where the leg itself is shown.

**E5. P2 `Ready <= 60 s` (fine).** Provenance: load 15-23 s plus a first request of 17-20 s (q4-1209). Cite it. **P3** n=10: the p90 is the 9th value, so state that it is weak (§9 does). P3 needs `NATIVELY_AUTOSTART_MEETING=1` for the drill (main.ts:2131-2132), so P3 runs under the harness and not under a plain user launch. Say so.

**E6. Quota (fine).** Probe P3 uses about 10 drill answers. Because the drill fails Gemini on purpose, these may not cost any Gemini quota. Either way it is one flight with a retry reserve, which fits within 3 flights a day.

## F. Nits
- C8 / §3.5: the `[Main] local backup:` line would be written from qwenFallback, not main.ts. Use the `[LLMHelper] local backup:` prefix, or log it from main.ts using the resolved promise.
- C2 needs an implementation note: `describe` must check the raw flag for an explicit '1' with fallback '0' BEFORE calling `localLlamaEnabled`, because C1 makes that return false in this case. T2 covers it.
- `qwenMeetingStart` now resolves only after the whole llama start (up to 240 s + warm-up). main.ts uses `void`, so that is fine. Tests that `await qwenMeetingStart(...)` with a real or slow start would hang. That is one more reason for B1's mocks.
