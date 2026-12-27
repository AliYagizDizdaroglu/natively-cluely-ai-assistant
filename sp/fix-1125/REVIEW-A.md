# REVIEW-A: interview60 gate requires 3.5-lite, 3.1-lite only warns

Reviewed: fix/harness-gate-35, commit 21181411 on base f5179279 (diff read from the shared object store; files read from the worktree).
Requirement: probe() and preflight() require gemini-3.5-flash-lite (probe: five consecutive 200s 15 s apart; 429 -> quota stop; other non-200 -> not ready); gemini-3.1-flash-lite only warns (printed, never failing). Everything else unchanged.

## Verdict: READY_WITH_FIXES

The logic meets the request on every branch; nothing downstream parses the changed strings. The fixes are a stale README paragraph and two untested parts of the requirement (the 15 s gap, a 3.1 429).

## Gates run (this review)
- `npx vitest run electron/test/golden/interview60.gate`: 1 file, 9/9 passed.
- `node --check interview60.run.mjs`: exit 0. `node --check interview60.gate.mjs`: exit 0.
- `npx tsc -p electron/tsconfig.json --noEmit`: 6 errors, all the known pre-existing ones (GeminiLiveRouter 1, ipcHandlers 3, KnowledgeOrchestrator 2), none in the new files.
- interview60.run.mjs was NOT run (per instructions); the wiring in probe()/preflight() is checked by reading only.

## Branch table (interview60.gate.mjs + run.mjs wiring)
| Case | Code path | Result | Tested |
|---|---|---|---|
| 3.5 200 x5, 3.1 200 | gate.mjs:10-19 | ready, no WARN | yes |
| 3.5 200 x5, 3.1 503 | gate.mjs:18 | ready + `WARN  gemini-3.1-flash-lite HTTP 503 (not required)` | yes |
| 3.5 200 x5, 3.1 429 | gate.mjs:18 (same `!== 200`) | ready + WARN | NO (finding 3) |
| 3.5 200 x5, 3.1 network error | modelAlive catch (run.mjs:168) returns `ERR <msg>` -> gate.mjs:18 | ready + WARN | yes (string status) |
| 3.5 429 | gate.mjs:13 | not ready, `gemini-3.5-flash-lite quota (429)`; auto retries in 2 min until the deadline, exactly as before | yes |
| 3.5 503 / other / ERR | gate.mjs:14 | not ready, `gemini-3.5-flash-lite HTTP <s>`; 3.1 not called | 503 yes, 500-on-3rd yes (reason not asserted), ERR on 3.5 no (same branch) |
| gap between 3.5 calls | gate.mjs:15, default gapMs 15000, run.mjs:367 passes no gapMs | 4 sleeps of 15 s | NO (finding 2) |
| preflight 3.5 200 / non-200 | run.mjs:389-390 via modelRows | PASS / FAIL row `gemini-3.5-flash-lite answering` | modelRows yes; the ok() wiring by reading only |
| preflight 3.1 non-200 | run.mjs:391 | `  WARN  ...` printed, never pushed to fail[] | modelRows yes; wiring by reading only |

modelAlive cannot throw (run.mjs:161-168 catches and returns `ERR <message>`); that is unchanged, and both the gate and modelRows treat the string as non-200, as before.

## Downstream string consumers
Searched the worktree (all files) and natively-lab\sp (scripts: .mjs/.cjs/.ps1/.cmd/.bat/.py) for `PROBE  gemini`, `flash-lite answering`, `flash-lite fallback`, `flash-lite quota`, `flash-lite HTTP`, `PROBE READY`, `GAVE UP`, `preflight not green`, `AUTO  not ready`.
- No live parser of the changed lines. Hits are only frozen copies of old run.mjs (final-rev, review-5d5ab34, router-default\stage, t11rev\mirror) and prose.
- bundle-1\smoke\guard-b1.mjs, read-smoke-b1.mjs, gen-launchers-b1.mjs, launch-b1-*-dry.cmd: none read probe/preflight output. The launchers check `process.on('exit', appStop)` in run.mjs (untouched) and run `wav:check`/`auto`.
- fix-1121\*.cjs/.mjs: no probe/preflight parsing (gemini-health.mjs is its own probe).
- The unchanged `READY — safe to start the hour` / `NOT READY — ` lines and `PROBE READY` / `PROBE NOT READY — <reason>` keep their shape; only the `<reason>` text changes (`flash-lite ...` -> `gemini-3.5-flash-lite ...`), and nothing matches on it.
- Report generation (report(), interview60.metrics.mjs) does not read probe lines.

## Findings

1. **Minor**: electron/test/golden/README.md:199-210 still documents the old gate: `modelAlive('gemini-3.1-flash-lite')` and "one `PROBE  gemini-3.1-flash-lite HTTP <status> (<k>/5)` line per attempt". After this change the line is `PROBE  gemini-3.5-flash-lite ...`, followed by a 3.1 WARN. Update the paragraph, which is the documentation of this exact gate.
2. **Minor (test gap)**: interview60.gate.test.ts:20 has `sleep: async () => {}` and every run passes `gapMs: 0`. No test asserts the "15 s apart" part of the requirement. Deleting gate.mjs:15 or changing the 15000 default still passes 9/9. Add one test that records the sleep arguments (expect four calls of 15000 under the default gapMs, none after the fifth).
3. **Minor (test gap)**: the 3.1-lite branches in the request are ok/503/429/throw. A 3.1 **429** has no test, in either probeModels or modelRows. The code handles it through the generic `!== 200`, so the behaviour is right, but a later "429 means quota stop" edit that catches 3.1 too would not be caught. Add a `'gemini-3.1-flash-lite': [429]` -> ready + WARN case.
4. **Nit (test strength)**: interview60.gate.test.ts:42-47 ("fails on the 3rd call") checks `ready === false` and the call count but not the reason (`gemini-3.5-flash-lite HTTP 500`). It also does not assert that 3.1 is never called when 3.5 fails.
5. **Nit (residual, by design)**: the run.mjs wiring (run.mjs:367-368, 387-391) has no test, because run.mjs runs main at import. A mutant such as `ok('...3.1...', s1 === 200)` re-added to preflight() would pass the suite. The report says so itself. The first live probe/preflight should be read for the `PASS  gemini-3.5-flash-lite answering` row and, if 3.1 is down, a `WARN` line with READY still printed.
6. **Info (outside the diff, user decision)**: natively-lab\sp\bundle-1\smoke\guard-b1.mjs:296 (r7) still hard-fails a launch on low **3.1-lite quota headroom** from the ledger. This is a ledger check, not the probe/preflight, so it is outside this task's scope. Under the rule "3.1 only warns", though, it can still block a start on 3.1. Decide whether r7's 3.1 leg should become a warning. Note: the build's answer model is still 3.1-lite LOW (guard-b1.mjs:105), so a dead 3.1 means the hour runs on the 3.5 fallback.
7. **Nit**: interview60.gate.mjs and interview60.gate.test.ts have no trailing newline.
8. **Nit (cosmetic, pre-existing format)**: a network error prints as `HTTP ERR fetch failed` in the WARN and FAIL details (gate.mjs:18, 26). This is harmless and matches the old `HTTP ${s}` format.

## Not shown
- No real network call or live probe/preflight run. The 503/429 behaviour of the real endpoint and the console output of a real preflight are unobserved.
- The search for downstream parsers covered script extensions in natively-lab\sp. The first broad search hit its time limit, so a parser written as a .txt/.md-driven tool, or one in another folder (outside sp\ and the worktree), was not checked.
- The worktree's working-tree state could not be confirmed clean with git (worktree-isolation refusal). Files read match the 21181411 diff line for line.

## Re-review (fix commit f6ebf1c4 on 21181411, 2026-11-25)

### Verdict: READY

Diff `21181411..f6ebf1c4`: README.md (+7/-4), interview60.gate.mjs (trailing newline only), interview60.gate.test.ts (+20/-2). interview60.run.mjs is untouched. The worktree files are byte-identical to f6ebf1c4: the four blob hashes match git hash-object.

| Finding | Status | Evidence |
|---|---|---|
| 1 README stale | FIXED | Now names `modelAlive('gemini-3.5-flash-lite')` and the `PROBE  gemini-3.5-flash-lite HTTP <status> (<k>/5)` line. It adds the 3.1 WARN line, byte-for-byte as gate.mjs:18 prints it, says that line appears in both probe and preflight, and points to interview60.gate.mjs. |
| 2 15 s gap untested | FIXED | A new test calls probeModels with no gapMs (so the 15000 default applies) and records the sleeps: `[15000,15000,15000,15000]`. Read against the code, deleting gate.mjs:15, changing the default, or sleeping after the 5th call or after the 3.1 call would each fail it. |
| 3 3.1 429 untested | FIXED | Added a probe test (3.1 429 -> `{ready:true}` + the WARN line) and a modelRows test (429 -> required row good, warn line). A later edit that turned 3.1's 429 into a quota stop would fail both. |
| 4 3rd-call reason | FIXED | The test now asserts `{ready:false, reason:'gemini-3.5-flash-lite HTTP 500'}` and that 3.1 is never called. |
| 7 trailing newlines | FIXED | Both files now end with a newline. |

Regression: none. The only gate.mjs change is the newline. Every existing test is unchanged except the strengthened 3rd-call test.

Gates run:
- `npx vitest run electron/test/golden/interview60.gate --root <harness-gate-35>`: 1 file, 12/12 passed (was 9; +3 new).
- `node --check interview60.run.mjs` exit 0; `node --check interview60.gate.mjs` exit 0.

Still open (deliberately left, unchanged): 5 (run.mjs wiring untested; read the first live preflight for the `PASS  gemini-3.5-flash-lite answering` row), 6 (guard-b1 r7 3.1 quota hard-fail is a user decision), 8 (cosmetic `HTTP ERR`).

Not shown: I checked mutation-sensitivity by reading the code only; no mutant was run (the review is read-only). There was still no live probe or preflight.
