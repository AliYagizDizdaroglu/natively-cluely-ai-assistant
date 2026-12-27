# qt-thinking harness: build report

Status: built and unit-tested against stubs. NOT exercised against the real server, the app, Ollama or the grader (forbidden by the brief). Opus review (C-table last line) not done.

## Tests
`npm test` (run from `harness/`):

    # tests 123
    # pass 123
    # fail 0
    # cancelled 0
    # skipped 0

Files: body (7), checks (17), clients (13), ask (9), probe-checks (20), probe (12), run (12), tally (21), export (6), router (3), prompts (3). The real chain/guard are loaded from the wt-integrate dist (read-only) in ask/run tests.

Calibration (each check shown to fail on a broken case):
- Tally: every C11 case (a-o') has its written label; each has a paired counter-case (gain rule, leak, S-H2/S-H3, E1/E2, LEAD with two breaks and no repairs, cut60 sensitivity, missing grade refuses). Mutants run on `tally-core.mjs`: Z threshold -> 99 (2 tests failed), null check off (1 failed), CEILING threshold +9 (9 failed); file restored, 21/21 again. One of four mutants did not apply (sed pattern miss), so the CEILING-off mutant is unproven.
- Probe/clients/renderer: the cap-fields-removed mutant, mutant R without effort line, P1 text matchers vs generic bodies, P12 compare (60% prefix clause) are in probe-checks/probe tests.
- Run: rotation 0/3/6/1, 5/5/4/4 round deal, kill-and-resume (no third attempt), void then rerun, second void INCONCLUSIVE, second memory stop STOP, deadline after the round, gate waits, frozen hash change at start and end, hang vs runaway.

## Files (all under `qt-thinking/harness/`)
Config/bodies: `config.mjs`, `lib/body.mjs`, `lib/renderer.mjs`. Client/record: `lib/clients.mjs`, `ask.mjs`, `lib/app-chain.mjs`, `lib/text.mjs`. Probe: `probe.mjs`, `lib/probe-checks.mjs`, `run-probe.mjs`. Run: `run.mjs`, `lib/block.mjs`, `lib/schedule.mjs`, `lib/store.mjs`, `lib/gates.mjs`, `lib/frozen.mjs`, `lib/prompts.mjs`, `env.mjs`, `wire.mjs`, `run-full.mjs`. Grade/tally: `export.mjs`, `lib/tally-core.mjs`, `lib/routing.mjs`, `lib/router-labels.mjs`, `lib/tally-load.mjs`, `tally.mjs`, `grade/run-graders.mjs` (copy). Copies from q4-1210 (unmodified logic): `lib/stats.mjs`, `common.mjs`, `memstop.mjs`, `wow.mjs`, `real-helpers.mjs`. Tests in `test/`.

## Rulings on PREREG ambiguities
1. Record per (arm, id): the last attempt of the block that ended `ok`; a void attempt's records stay on disk as `.a1` but never reach the tally. Inconclusive blocks drop their round for that arm (the comparison then covers the rounds all three arms completed).
2. `fw` is Infinity when the first attempt was not ok or the empty guard fired (as q4-1210); `t_content` is Infinity for a runaway. Both feed S-H1/S-H2 as failures.
3. Hot projection `fw_hot = t_any + 2(fw - t_any)` applied per record, then the same p90/p50 bars.
4. S-H2: an id counts only if X is over 8333 ms (or infinite) AND OFF-a is not.
5. G holes count kinds `empty`, `guard-final`, `cut60`-holes; runaways are left to S-H3/S-H2.
6. Z null check is the one-sided form (OFF-b as X against OFF-a, +1 class / +2 all). The two-sided |W_b - W_a| >= 2 is reported only.
7. Label precedence implemented exactly as the rev2 line; INCONCLUSIVE also covers `roundsComplete < 3`, incomplete g1, and g1/g2 disagreeing in sign.
8. Best cap: largest N passing S-H1..S-H3 on RH from timing, else CAP-64 (`export.mjs bestCap`).
9. Routing: policy records take the switch penalty (from P5) when the previous item on the timeline ran another level; reported with and without it. Pass = not CEILING, gain >= max(|A_a-A_b|, 3) and >= 1 over OFF-b, Z all-44 holds, cooled class speed bars hold.
10. Recommendation text is mechanical (CANDIDATE -> route hard to it, only if routing passes; CEILING -> new harder-roster test; else keep OFF).
11. The seed fallback (P12) is a fresh random 32-bit seed per request recorded per record.

## Not tested (needs the real thing)
- `env.mjs`, `wire.mjs`, `run-probe.mjs`, `run-full.mjs`: nvidia-smi, PowerShell counters, tasklist, llama-server spawn and health, Ollama `/api/ps`, taskkill of our own pid. Syntax-checked only (`node --check`).
- Real llama-server b13016 behaviour: the `reasoning_budget_tokens`/`reasoning_control` fields, template error texts, `timings`, SSE shapes are the stub's reading of the PREREG; P1/P4 exist to prove them live.
- Real F2 prompt counts (23 moved / 21 unchanged / 1 system), checked only on synthetic prompts. `cueRuleToUser` real function is loaded in ask/run tests only if the dist exists.
- Real graders: `grade/run-graders.mjs` is a copy; the per-batch `gradeAll({root})` call and `realJudgeExport` wiring were never executed. Cue grading uses the cue-grader kit's own pairs format: `exportBatch kind:'cues'` writes the blocks and KEY, but the adapter to `sp/cue-grader` scoring is not written; the tally reads cue verdicts through their `.label` only.
- Router log parsing assumes the `[Router] turn=N route=... q_at=T` line shape of the PREREG text, not a real log.
- Memory-stop sampler, VRAM peak (a single nvidia-smi sample, a floor), and the thermal cooling loop timing on real hardware.
- A full tally CLI run on a real out folder (the loader is tested on a hand-made folder only).
- `tally.mjs` entry guard and `prompts-ids.json`/`decisions.json` handoff between run-full and tally are untested.

## Concerns
- No Opus review yet (the PREREG asks for one before Phase 0).
- Rule 8 gap: the CEILING-off mutant was not applied; rerun it before trusting that branch alone.
- Export has no CLI; the g1/g2/cue calls in README step 3 are manual by design (best cap goes to LEDGER.md first).

## Fix round 1 (REVIEW.md: B1-B7, S1-S16, nits, 12 surviving mutants)
Each fix has a test written first. Shown failing before the fix: fix1c, fix1e (run before the code change), and every other fix by mutant (below). New test files: `fix1a`..`fix1f`. Rulings 2, 6, 7, 9, 10 amended and ruling 12 added (below).

### Findings -> fix -> test
| Finding | Fix | Test |
|---|---|---|
| B1 probe never loads the server | `probe.mjs` `loadServer` must return `{loadMs}` or `ProbeAbort` | fix1a (b1-loadms) |
| B2 rubric hash prefix wrong | `config.mjs` prefix `FCE7AC5BB1E32864`; messages print 16 hex | fix1a (b2-rubric) |
| B3 probe skips frozen check | `probe.mjs` takes `frozen`, checked at start; llama-server.exe hash + GGUF sizes in `FROZEN`/`GGUF_FILES` | fix1a (b3-frozen-probe) |
| B4 memory stop does not stop the server | `lib/serverctl.mjs` `makeMemWatch` (stops once; 3 unreadable samples void; an Ollama model reappearing voids) | fix1b (b4-stop, b4-dead) |
| B5 stale server / orphan /health | `ensureCleanStart`, `loadServerChecked` (pid owner of 8091, exit while loading), `watchdogPs` | fix1b (b5-stale, b5-owner, b5-exited) |
| B6 cue grading missing | `lib/cue-score.mjs`, cue kind in `export.mjs` and `run-graders.mjs`, `tally.mjs` requires `--cue-g1`, scored by the kit `derive()` | fix1a, fix1d, router (b6-derive, b6-require) |
| B7 gates reimplemented | `serverctl.mjs` calls the n4 `machine-gate.mjs` and `wait-idle.mjs`; keep-awake from q4-1210; code 26 alone is unloaded once and re-read | fix1b (b7-unload) |
| S1 R in commit gate | the probe's `commitR` reaches `commitCheck` | fix1b (s1-R) |
| S2 GPU peak | max of samples since t0, null if none | fix1b (s2-max) |
| S3 reload after crash/health void | `run.mjs` `needsReload`; `RunStop` only on a second memory stop | fix1c (s3-reload, s3-memstop) |
| S4 deadline from restart | counted from the first ledger `start` | fix1c (s4-start) |
| S5 `error:` SSE event | server error in chat and phase 2 | fix1a (s5-error-event) |
| S6 P1 200 without content | `p1Classify` -> infra | fix1a (p1-200-nocontent) |
| S8 usage gate | `lib/usage-gate.mjs`: fail-closed `{pct, at}` file, ACTIVE-WORK flag, gate loop before each grader spawn | fix1d (s8-gate) |
| S9 `superseded=no` | regex `(?!no\b)` | fix1a (s9-superseded) |
| S10 label (c) | not run (no parser); stated in README | none |
| S11 recommendation | extra disjunct removed; `[label (a) ..., label (b) ...]` | fix1a (s11-disjunct) |
| S12 bestCap | fallback `caps.at(-1)` or null | fix1d (s12-bestcap) |
| S13 tcOf | follows `fwOf` conditions | fix1a (s13-tc-first) |
| S14 partial grading | early INCONCLUSIVE "grading incomplete" | fix1a (s14-partial) |
| S15 metrics | `lib/metrics.mjs` + section in the tally report; VERBAL_CHECKS from the frozen module | fix1f (3 tests; no mutant run) |
| S16 high-effort mutant | the ladder runs a HIGH mutant block when an N is read against HIGH; `p4Method` uses `mutantsHigh` | fix1e (s16-high-mutant) |
| Nit: mutant must fail (i) on every binding prompt | `every` instead of one | fix1e (mutant-strict) |
| Nit: C5 mutant mismatch on all 5 | `mutantMismatch === n` | probe test "A is tried after its renderer is proved" |
| Nit: OFF past 60 s with content | ok (cut60 grades it); no content stays hang | fix1e (off-total) |
| Nit: router.test.mjs:40 self-equal | asserts `'CEILING'`; the loader test now needs the cue g1 and checks derive over the label | router |
| Nits NOT done | `mechanismOk` for C `tResp <= tReasonLast` (records carry only `tReasonFirst`); E_cap before P6 `approx` | none |

12 surviving mutants of S12: each now fails a test (`fail 1`): cue null, Z all-null, Z all-44, H2 unless, g2 gain, cut60 holes, runaway tc, fw first attempt, routing OFF-b, routing Z, routing penalty, plus p1/s5/b1/b2/b3/s9/s12/s11/s13/s14 (21 of 21 in batch 1). Batch 2 (B4, B5, B7, S1-S4, S8, B6, S16, nits): 18 of 18 killed after two corrections. First pass counted s1-R, s2-max and g4-restore as killed only because the fix1b file hung (the wait-idle fixture needed `battery: [2]`; `null` means unreadable) and the s1-R mutant was a syntax error; rerun: all three `fail 1`.

### Rulings (written into the list)
- 2 (amended): `t_content` Infinity on a runaway, a failed first attempt or a fired empty guard, same as `fw` (S13).
- 6 (amended): the class and all-44 nulls each pair only with their own clause; one-sided decides, two-sided reported.
- 7 (amended): "grading incomplete" covers g1 and cue g1.
- 9 (amended): the routing speed bars also apply E2/H2/H3.
- 10 (amended): the recommendation is mechanical, without the extra disjunct, and names its routing source.
- 12 (new): label (a) decides, label (b) is reported beside it and used only when the 3 long-question turns calibrate to RH05/RH07/RH09 (else `b: null` with a note). Label (c) is not run.

### Test totals
`npm test` after the fix round: `# tests 168`, `# pass 168`, `# fail 0`, `# cancelled 0`, `# skipped 0` (was 123/123). One earlier full run showed 166/168: the C2 timing test (`tAny 106`, a flake under load from the running flight, passes alone) and probe test 120 (my C5 edit swallowed a statement into a comment, fixed; passes).

### Not exercised
- `env.mjs`, `wire.mjs`, `run-probe.mjs`, `run-full.mjs` on the real machine (the n4 scripts run only in `--fixture` mode); PowerShell counters, nvidia-smi, Ollama `/api/ps`, taskkill.
- The cue grader launch (`claude -p`) and the real usage-file controller; the frozen `problems.verbal.mjs` is loaded in one test only.
- The metrics section on real data; label (c); the two nits listed above.

## Fix round 2 (REVIEW.md "Re-review fix round 1": R1-R4, two should-fixes, S10)
Tests in `test/fix2.test.mjs` (8 tests), written first (the file failed to import before the code existed), then each fix removed one at a time (mutants) to prove its test fails without it: 8 of 8 KILLED.

| Item | Fix | Test (mutant killed) |
|---|---|---|
| R1 nvidia-smi child outlives the run | `makeGpuSampler` (serverctl) with `start`/`stop`; `env.mjs` `stopServer` calls `gpuSampler.stop()`; `loadServer` calls `start()` | R1 (r1-stop-noop) |
| R2 memory stop masked as connection error | `lib/block.mjs` reads `env.voidReason()` right after the record, before the hang/error branch; twice = `RunStop` through `run.mjs` `isMemStop` | R2 block + R2 full run (r2-after-bad, 2 tests fail) |
| R3 Ollama flag sticky | `watch.clearOllama()`; `env.mjs` calls it after `gates.round` and `gates.block` pass (the gate unloads Ollama) | R3 (r3-clear-noop) |
| R4 G1 foreign work | `foreignWork` (serverctl) reuses `q4-1210/night/overlap.mjs` `makeOverlap` and its `OVERLAP` config (names node/tsc/vitest/esbuild/claude, 1.5 s CPU burst, our descendants excluded; two CIM snapshots 10 s apart); called in `checkAll`. PREREG not amended | R4 (r4-foreign-off, r4-ours-counted) |
| Start gate vs own leftover | `startGateFlow`: clean first, then idle wait, then gates; a failed clean refuses without gating | start gate (start-order) |
| Usage gate open by default | `gradeAll` throws `REFUSED` without a `usageOk` function, before any spawn | usage gate (usage-open) |
| S10 label (c) | `routingCell`: `c=not run (no parser)`; LEDGER.md deviation line (file created) | S10 (label-c) |

### Test totals
`npm test` full run (before the last test-only edits): `# tests 176`, `# pass 175`, `# fail 1`, `# cancelled 0`; the one failure was C2 (iii) in clients.test.mjs, a wall-clock upper bound (`tAny` under 100 ms) that fails under the flight load and passes alone; its two upper bounds were widened by 400 ms (lower bounds and ordering kept) and clients.test.mjs then passes 13/13. fix1d tests now pass an explicit `usageOk` (the gate is closed by default); fix1d + clients: 20/20. No further full run was made (CPU).

### Not exercised
- `env.mjs` wiring of all of the above (nvidia-smi kill, the CIM snapshot, the `clearOllama` calls, the start-gate order) is syntax-checked only; the decisions are tested with fakes. The foreign-work check has not run against the real process list, so its 1.5 s burst threshold on this machine (idle MCP `node` servers) is unmeasured.
- Foreign work is sampled only at gate time (round start), not continuously during a block; the memory-stop path is unchanged otherwise.

## Fix round 3
Tests in `test/fix3.test.mjs` (4 tests), written first (the file failed to import before the code); each fix then removed in turn: 4 of 4 mutants KILLED.
- **Ollama before its flag:** `clearOllamaAfterGate` (serverctl): unload, re-read `/api/ps`, clear only if nothing is loaded (still loaded = flag kept, the block voids). `env.mjs` `gates.block` uses it (`gates.round` is unchanged: machine-gate already unloads a lone code 26 and re-reads).
- **Label (c) cells:** `routingCell` treats `c`, `c.noPenalty` and `c.invalidToX` alike: `not run (no parser)`; label (b) cells keep `unattributable`.
- **`node dry-gates.mjs`** (run from `harness/`, NOT run by me): `lib/drygates.mjs` + `dry-gates.mjs`. Runs the n4 `machine-gate.mjs` (reads only), the llama-leftover check, the G1 foreign-work check (two real process snapshots 10 s apart) and the commit gate. Prints gate names, PASS/FAIL, counts, failing gate codes with their labels and the names of foreign watched processes; never command lines, paths or gate detail text (tested with planted secrets). It accepts only reader functions, so it cannot start, kill, unload or restore (tested: injected kill/unload/start/restore are never called). Exit 0 = all passed.
- **Totals (targeted):** fix3 + fix2 + fix1b: 24 of 24 pass. No full run (a drill flight is running).
- **Not exercised:** `dry-gates.mjs` itself and the `env.mjs` block-gate wiring (syntax-checked only). The dry run does not cover wait-idle (user idle), Broadcast eye contact or the per-block gates; it treats any llama-server or 8091/8092 listener as foreign (no pid file).
