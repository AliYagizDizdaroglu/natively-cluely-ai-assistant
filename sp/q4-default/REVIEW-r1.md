# REVIEW-r1 of q4-default/PLAN.md r1 (2026-12-19, Opus, read-only; code at fix/coding-style-suffix-all-gemini)

Verdict: the round-1 findings are applied or properly justified. r1 has three new correctness defects: the C9 spawn guard breaks 6 existing test files; the backend is never reset, so a stale 'ollama' can load Ollama next to llama; and C11 makes "failed" leak a loaded Qwen3.8. Each fix is a line or two. For P0: option (a), a bigger pagefile, is the safest and simplest. It needs no gate or code change, only a plan step to re-run P0 after it.

## 1. Round-1 findings: applied?
| R1 | Status | Note |
|---|---|---|
| A, A1, A-nits (lines, the "13 files" count, the +2,000 note) | applied | C2/C5 line ranges, C8 behaviour note and the C10 grep instruction all match the code |
| B1 explicit-env tests | applied (C10), **but the guard is wrong**: N1 below |
| B2 backend before the first meeting | mostly applied (§3.7, `setBackupForTest`, T9). **A reset is missing**: N2 |
| B3 generation token | applied (§3.1-2, T8b/T8c). Naming nit N7 |
| B4, B6, B7 | closed by cutting the gate and step 1. A side effect of B7 remains: N6 |
| B5 warmQwen ok/failed | applied (C11, §3.4-5, T6). **New leak**: N3 |
| C1-C4 | applied (T1 carries the shadow assertion) |
| D1 launchers | applied (§2 list + grep) |
| D2 states | applied (port in use in §10, Ollama absent = T6, before first meeting = §3.7) |
| D3 | not applied, justified (line 17). With the gate cut, I agree |
| E1-E6 | applied (lines 103-104, 95-96) |
| F (prefix, the C2 raw-flag note, mocks for awaited starts) | applied (lines 49, 30, 65) |

## 2. New findings

**N1. C9 (line 37): a global `vi.mock('child_process')` that throws on `spawn`/`execFile` breaks tests that legitimately spawn. Severity: correctness.**
These tests on the branch use real child processes:
- `llamaServer.test.ts:830-833`: the REAL watchdog tests, which use `cp.spawn(process.execPath)`;
- `earlierQuestion.parity.test.ts:26` (`execFileSync`);
- `archive/interviewFormat.test.ts:95`, `exportInterview.script.test.ts:48,153` (`spawnSync`);
- `test/golden/live40.test.ts:29`, `smalltalk25.test.ts:25` (`spawnSync` from `node:child_process`).

A factory that returns only `spawn`/`execFile` makes the sync functions undefined. A spawn that always throws kills the watchdog tests. The spawn is not the only hazard either. With real deps, `cleanStale` runs real `netstat`/`taskkill` against the real `~/.natively/llama-server.pid`. A unit run during a live flight would kill the flight's llama-server, because `isOurs` matches it.
- Fix: make it a partial mock. Use `vi.mock('child_process', async (orig) => ({ ...await orig(), spawn, execFile, spawnSync }))`, where each wrapper throws only when the basename of `file` is one of `llama-server.exe`, `taskkill`, `netstat`, `nvidia-smi` or `powershell`, and otherwise calls the original. No existing test calls those binaries. Calibrate it once: T10 must show that the mock reaches `llamaServer.ts`'s own `import * as cp` (a source module, not only the test file), and that `node:child_process` is covered too. That vitest normalises the `node:` prefix for `vi.mock` is an assumption to prove, not to trust.

**N2. C3/C4 (lines 32-33, §3): the module backend is never reset, so a stale 'ollama' carries into the next meeting. Severity: correctness.**
Meeting A falls back and sets 'ollama'. At meeting B's start, llama starts loading while the backend still reads 'ollama'. C6 then passes the gate, a leg loads Qwen3.8 on Ollama, and both models are loaded, which is USER-GOALS 5's "never both". Between meetings the gate would also pass, against §3.7's `llama-off`.
- Fix: one sentence in C3 and C4. With the flag on, the backend is 'llama' at meeting start (before the first await) and at meeting end and quit. Only the coroutine sets 'ollama'/'none'. Add T7b: meeting A ends with 'ollama', then meeting B starts, then a hedge leg runs during B's loading -> `skipped reason=llama-loading`. It fails without the reset.
- Note: legs then skip during the Ollama warm-up (up to 228 s, because 'ollama' is set after the warm). Name that in §3.4. It is safer than today's race against a cold load.

**N3. C11 (line 39) + C4/C5 (lines 32-33): "failed" can describe a model that IS loaded, and it is then never released. Severity: correctness.**
`warmQwen` (qwenFallback.ts:218-224) runs `/api/generate` with `keep_alive: -1`, then `/api/ps`, inside one try. An `/api/ps` error after a good load therefore returns failed, the backend becomes 'none', and C4/C5 release only when the backend was 'ollama'. Qwen3.8 stays held in VRAM indefinitely. The same holds when the meeting ends while `/api/ps` is in flight: the backend is still 'llama', so no release is sent.
- Fix: `ok` is decided by `/api/generate` alone, and an `/api/ps` failure gives `vram=unknown`, as the code already does for a missing entry. Release whenever `warmQwen` was STARTED this meeting, whatever its result (`releaseQwen` is idempotent and cheap). Add one T6 case: generate ok, `/api/ps` throws -> 'ollama'. Make T8 assert the release after a failed warm.

**N4. T10 (line 63): watching it fail must not spawn anything real. Severity: missing.**
Without the guard, the red step would run the real binary. Use a harmless call for the red step, for example `cp.execFile('nvidia-smi', ['--help'])` expected to throw, plus one call through llamaServer's default deps (`probeResources()` with no argument) expected to reject with the guard's message.

**N5. T11 (line 64) / C8 (line 36): the resources line sits in main.ts, which no unit test imports. Severity: missing.**
- Fix: put a small exported `meetingResourcesLine(probe)` in llamaServer.ts that returns the line or `probe failed <msg>`. T11 tests that function. main.ts only calls it with `void` and logs the result.

**N6. §10 (line 131): after a `down` from a failed warm-up, Ollama loads while llama's ~14 GB VRAM is still being freed. Severity: nit.**
`taskkill` returns before the driver frees VRAM. Ollama then schedules a partial CPU offload, which means a slow backup but not 'none'. Add one risk line, no code.

**N7. Line 9 vs lines 61, 56-62. Severity: nit.**
Line 9 says "T10b/T10c added" but the tests are T8b/T8c. Line 6 says "T5, T7, T8 are gone", yet r1 reuses those numbers for new tests. Renumber, or say "renumbered".

**N8. §3.7 / §3.5 (lines 49-51): with the flag '0', a failed warm leaves 'ollama' and writes no `local backup:` line. Severity: nit.**
That is today's behaviour, and the user opted out, so it is acceptable. Say so in one clause.

The rest of §3 holds against the code:
- `startLlama` resolves only after the run unwinds. A stop leaves 'off' (llamaServer.ts:490/493).
- `await stopLlama()` with no session returns at once. After a `down`, it re-kills a dead pid harmlessly and unlinks the pid file.
- The meeting generation covers end, quit and end -> start.
- T1-T9 each fail without their change, provided T3 and T4 run with the flag UNSET, not '1'. Today '1' already gives zero Ollama requests. Say so in T3.

## 3. P0 options (LEDGER "P0 result: FAIL")
The facts: the limit is 60,117 MB, P0 measured 36,901 MB used, and the gate fails by 1,196 MB. That uses the borrowed +2,000 for the app, which is larger than the miss itself. The code gate alone, without the +2,000, passes by 804 MB. VRAM is fine (1,908 MiB free at peak).

| Option | Safety | Simplicity | Verdict |
|---|---|---|---|
| (a) Bigger pagefile minimum (custom: initial ~38 GB, max ~64 GB or more) | Highest. The gate keeps its meaning. The pages are a reservation, so the disk cost involves no I/O. Limit ~70 GB -> peak ~55.7/70 = ~80% | No code. One user setting + a reboot | **Pick this** |
| (b) Re-base the gate on auto-grow | Lower. It counts on the very growth (93.5 -> 99.3%, +10.8 GB) that the ceiling exists to avoid, and adds Win32_PageFileSetting + disk-free reads (new failure modes) | Code + tests + review | No |
| (c) Requantize the 20.7 GB PLE tensor | Quality unknown, needs a batch subset | Days | Not now. Revisit only if (a) is refused |
| (d) Fewer Chrome tabs | Brittle: a 1.2 GB margin depends on the tab count on the day, which fails USER-GOALS 2's "ordinary day" | Free, but not a fix | Advice only |

Caveats for (a):
- A custom size turns off system management. Set max > initial, so growth stays possible, rather than max = initial.
- Check C:'s free space first. Max growth is roughly +36 GB over today's allocation.
- It is a system setting, so the user does it (§9.3 already says so).

Plan changes for (a). Small; no constant or C8 change:
- §8 adds step 0c: the user sets the pagefile and reboots, then P0 is re-run with the app RUNNING (and no meeting). That replaces the borrowed +2,000 with a measured number. Then the §5 exit (3 of 3 loads in the real setup) runs with today's args.
- §6 P0 bar (line 93): write it as a formula of the measured limit, not the fixed "<= 35,705" from the 12-14 limit.
- Gate constants: keep them. Tonight's V0 delta was +16,444 vs the constant 16,400, a gap of 44 MB, which is inside the V0-V1 spread of 362 MB. With (a)'s 6-8 GB headroom, a re-measured constant changes nothing. Cite 12-19 V0 in the comment if anyone touches it.
- C8: no change. The line logs used/limit, so any pagefile growth shows as a changed limit.
- `--cache-ram 0` (V4: -0.3 to -0.7 GB, same first token) is not needed with (a). Leave it out (simplicity).

Is 90% still the right bar? Keep it for now.
- Why keep it: the commit limit counts reserved pages whether or not they are touched. Windows does not overcommit, so an untouched 16.4 GB still exhausts the limit exactly like a touched one. "Mostly untouched" argues that RAM pressure is low (Avail stayed at 7.2 GB or more with `-lm none`). It does not argue that the limit has headroom.
- Why it is conservative: the system-managed pagefile grows at the limit instead of failing.
- What would settle it:
  - (1) The Windows event log around the 93.5% -> 99.3% event: Resource-Exhaustion-Detector 2004, application crashes, or "out of virtual memory". No failure there would argue for a higher ceiling.
  - (2) A controlled push. With app + llama loaded, push commit to about 95-98% with a test allocator. Then record: allocation failures, how long the pagefile growth takes, Broadcast fps, and first word during the growth.
  - (3) C:'s free space against the maximum growth.
- With (a) in place, the question is moot for the flip. Answer it only if the user rejects (a).

## 4. Not shown
- Vitest's mock reach (setup-file mock -> source module, `node:` prefix) comes from knowledge of vitest, not from a run. N1's calibration settles it.
- The pagefile limits and growth behaviour of (a) are Windows defaults from memory, not measured on this machine.
- Whether the real app's commit is about +2,000 MB is unmeasured tonight. That is the step-0c re-run.

BUILDABLE: yes, after N1-N3 are written into the plan. They are small text edits with no redesign. The flip still waits on (a) + the P0 re-run + the §5 exit.
