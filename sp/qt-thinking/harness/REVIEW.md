# qt-thinking harness: code review against PREREG rev2

Reviewer: Opus (fresh). Date 2026-12-15. Scope: everything under `qt-thinking/harness/` against `../PREREG.md` (rev2, frozen) and the q4-1210 night harness the wiring came from.
Nothing was run against llama-server, the app, Ollama, the GPU or any API: a flight was running on this PC. What was run: `npm test` on the original folder, mutants on a COPY in the scratchpad (the original was never edited), and read-only checks: `checkFrozen()`, prompt-load counts, and the router-log parse on F2 (ids and counts only, no prompt or answer text).

## Verdict: NOT READY

Seven blocking findings. Four stop or corrupt the experiment before it can produce trustworthy data: run-probe crashes at P13, run-full refuses at G8, Phase 0 skips its own hash checks, and stale-server resume is unsafe. The other three cover safety or decision rules that are silently missing: the memory stop never stops the server, cue-wrong (a G/UNSAFE input) reads the wrong field and has no working adapter, and several G1/G4/G5 gates are absent. The pure decision core (tally-core, probe-checks, schedule, gates) is mostly faithful, and its C11 cases pass. The wiring (env.mjs) is a much thinner copy of q4-1210's env than BUILD-REPORT implies.

Evidence:
- `npm test` 123/123 pass (196 s).
- `checkFrozen()` on the real files: `{"ok":false,"bad":[{"file":"cue-grader/rubric.md","why":"sha FCE7AC5B != FCE7AC5B"}]}` (B2).
- F2 prompt load: 44 ids, 23 moved / 21 unchanged / 1 system, RE 20 / RH 18 / EF 6. Rounds are 11/11/11/11, with RH 5/5/4/4 and EF 1/1/2/2. C3 and C6 hold on the real file.
- C8 on the real F2 `verbal-diag.log` + `interview60.timeline.json`: calibration ok (RH05/RH07/RH09), 47 ids attributed (easy 19, hard 20, invalid 8). However, all 49 router lines are flagged `superseded` (S9).

## Blocking

**B1. run-probe crashes at P13.** Location: `probe.mjs:26`, `:44`, `:141` with `env.mjs:42`. The real `loadServer()` returns `undefined`, so `load.loadMs` throws a TypeError right after the model loads. The tests never pass `loadServer`, so this path is untested.
- Fix: in `env.mjs`, time the load, `return { loadMs: Date.now() - t0 }`, and return `{ loadMs: null }` on the early `if (server) return`.
- Add a probe test with `loadServer: async () => ({ loadMs: 1 })` and one with a loader that returns nothing, which must refuse loudly.

**B2. G8 STOPs every full run: the cue rubric hash prefix is mistyped.** Location: `config.mjs:38`. `'FCE7AC5BB1E3286E'` should be `'FCE7AC5BB1E32864'` (PREREG sha `FCE7AC5BB1E3286456D8...`; the file on disk matches the PREREG). `run.mjs:25` would throw `RunStop` at start.
- Fix the constant.
- Also `lib/frozen.mjs:12`: print 16 hex, not 8. The message reads "FCE7AC5B != FCE7AC5B" and hides the cause.

**B3. G8 is not checked at Phase 0 start, and the server binary is never hash-checked.** PREREG section 3 re-hashes at Phase 0 start. `probe.mjs`/`run-probe.mjs` never call `checkFrozen`. `LLAMA_EXE_SHA_PREFIX` (`config.mjs:45`) and the GGUF sizes are defined but never checked.
- Fix: in `run-probe.mjs`, call `w.frozen()` before `runProbe` and refuse on `!ok`.
- Add `[LLAMA_EXE]: LLAMA_EXE_SHA_PREFIX` to `FROZEN`. That is a ~100 MB read, once per check, which is fine.
- Add a GGUF size check against the q4-1210 config values.

**B4. The G3 memory stop does not stop llama-server.** Location: `env.mjs:47`, `lib/block.mjs:92`. The sampler only feeds the state machine. `voidReason()` is read after each record, so at >= 95 % commit a request can keep running for up to 90 s, plus retries. PREREG G3: "llama-server stopped at once". q4-1210 did this (`monitor.mjs` `onMemStop`, mutant `u-memstop-stop`).
- Fix: in the sampler callback, `if (mem.feed(c) && !handled) { handled = true; await stopServer(); }`. The in-flight fetch then fails with a connection error, and the block voids as now.
- Also, `counters()` failing returns NaN, which `breached` treats as calm. Record it as a sampler gap and void the block if the sampler is dead (q4-1210 "RAM sampler dead").

**B5. Resume and crash safety: a stale server of ours is never killed, and there is no watchdog or exit handler.** Location: `env.mjs:36` and `:42-49`.
- `classifyLlamaLeftovers` returns `kill-stale`, but env treats it as ok and kills nothing.
- After a hard node exit, the orphan keeps port 8091 and about 16 GB of RAM and VRAM. Then `loadServer` spawns a second server that cannot bind, and the health loop reaches the OLD server and passes. The run continues on an orphan that `stopServer` and the memory stop cannot reach.
- Fix: port q4-1210 `killStaleLlama` (pid file + our exe path + `Get-NetTCPConnection` owner of 8091; signal only our pids) at every entry, and the `watchdog.mjs` + `installExitHandlers` pair.
- After spawn, require the 8091 listener's owning pid to equal `server.pid` before accepting `/health`. If the spawned process exits during the health loop, throw.

**B6. Cue-wrong, a deciding G input, reads the wrong field, and its grading path does not exist.** Location: `tally.mjs:18-20`, `export.mjs:36`, `lib/tally-core.mjs:86,92`.
- The cue kit's verdict that counts is computed by `cue-grader/lib.mjs derive(v)` from the per-line scores. The rubric says the grader's `label` "is recorded only as a check". The tally reads `.label`.
- The cue export item `{id, q, model, cues}` is not the kit's pairs shape `{key, question, cues, answer}`: no `answer` (the rubric's D score and "at odds with its answer" need it), and there is no `key`. `judgeExport` (an answers exporter) would be applied to cue files if it is passed.
- No launcher exists (the kit's `launch-grader-cue.mjs` refuses unknown tags and has a 26-launch cap).
- If `--cue-g1` is omitted, `data.cue` still exists with `ids: []`, so cue-wrong is 0 for every arm. G-cue silently passes and nothing goes INCONCLUSIVE.
- Fix:
  - Write the adapter: export the kit's pairs shape with the spoken answer, and keep the KEY outside `pairs`.
  - Launch through a qt launcher using the frozen rubric and the dispatch text, Opus pinned, one at a time, `--setting-sources project,local`.
  - Score with `derive()`.
  - In `buildData`, require `--cue-g1` (or `--allow-partial`, which marks INCONCLUSIVE "cue grading incomplete").
  - In `gRule`, treat a missing cue grading as incomplete, not zero.

**B7. Gates G1 (audio quiet, foreign work), G4 (Broadcast + eye contact), G5 (unload) and G6 (listeners) are missing or wrong in the real env.** Location: `env.mjs:32-41`.
- G1: WoW only. There is no audio gate (n4 gates 20/25) and no OVERLAP rule (foreign node/tsc/vitest/esbuild work). Note: tonight's own `npm test` would be exactly the kind of work q4-1210 voided on.
- G4: absent. `lib/real-helpers.mjs` has `effectStateFromLog`/`newestLog`, but they are unused. There is no restore-once.
- G5: a resident Ollama model makes the gate wait 10 min x 6 and then STOP. PREREG says unload it (`keep_alive 0`) and record it. Reappearance during a block (a block-void rule) is never checked; `voidReason` covers memory only.
- G6: `listeners: []` is hard-coded, so the 8091/8092 listener rule (C12's tested case) is dead in real use.
- Also: a failed CIM call returns `[]`, which reads as "WoW absent". q4-1210's rule is unknown = present.
- G7: the VRAM baseline before the load is not recorded.
- No keep-awake: an unattended night can sleep the PC mid-run (q4-1210 `keepawake.mjs`).
- Fix: port these from q4-1210 `env.mjs`/`overlap.mjs`/`runs3.mjs` `ensureEyeContact`, and wire Ollama reappearance into `voidReason`.

## Should-fix

**S1. The P11 replacement R is never used.** `decisions.commitR` is written (`probe.mjs:146`), but `env.gates.block`/`round` call `commitCheck` without `R` (`env.mjs:38,40`), so the per-block G2 always uses 18,400. Fix: `makeRealEnv({ R })` from `decisions.commitR`, passed into `commitCheck`.

**S2. VRAM "peak" is one nvidia-smi sample** (`env.mjs:27`), taken after the block. The 2-s sampler of section 7 ("a 2-s sampler logs the same through the night") does not exist. Fix: an `nvidia-smi -l 2` sampler (q4-1210 `makeGpuSampler`) that writes a log and returns the max since `t0`. Otherwise P11/G7 can pass on an idle reading.

**S3. Block voids that need a reload get none, and health loss is treated as a memory stop.** Location: `run.mjs:42,55,59`.
- A `connection-class error` void (a crashed server) triggers no reload, so every later block also voids and the round's blocks end INCONCLUSIVE.
- A second health loss throws `RunStop`. PREREG makes only a second memory stop a STOP; crash or health loss twice means block INCONCLUSIVE.
- Fix: reload on any void whose reason is crash, health or connection. Keep `RunStop` for `memory stop` only.

**S4. The deadline resets on every resume** (`run.mjs:18`, `startAt = now()`). Fix: take `startAt` from the first `start` event in the ledger, or a `deadlineAt` persisted in it.

**S5. Streamed `error:` SSE events are ignored** (`lib/clients.mjs:58,90`). As I read the llama.cpp server source, a streamed error is sent as an `error: {...}` event, not `data:` (unverified on b13016; the stub sends `data: {error}`). A mid-stream server error then becomes `ok` with truncated content, so infra is scored as a result.
- Fix: treat `line.startsWith('error:')` like `j.error`.
- Add a stub case.

**S6. The P1 STOP fires on any 200, not on "200 with content".** Location: `lib/probe-checks.mjs:28,37`. PREREG: "any V returns 200 **with content** (no error text) = STOP". A 200 with an empty body (for example an ignored `error:` event, S5) stops the run wrongly. The mutant `p1-200-nocontent` SURVIVED: no test separates the two.
- Fix: classify `200` only when `hasContent200(r)`. Classify a content-less 200 as `infra`, which goes to rerun.
- Add the test.

**S7. The answer grader reads MAIN's prompt file, not the frozen and hashed wt-integrate file** (`grade/run-graders.mjs:18`). Today both hash `DFED74D4...`, but G8 checks only the wt-integrate copy. Fix: `GP = GRADER_PROMPT` from config (and `WRAP = CLAUDE_GRADER`).

**S8. There is no usage check before each grader launch.** PREREG section 9: "before each launch, read the 5-hour usage; above 85 % launch nothing". `gradeAll` only reacts to limit errors, and the README checks once per batch. Fix: an injected `usageOk()` called before every spawn, with the same wait ladder. Write `ACTIVE-WORK.json` while grading is open.

**S9. Router-label (b) is not calibrated, and the real files do not load.**
- `tally.mjs:40` never calls `calibrateAttribution`. PREREG section 8: (b) is used only if the 3 long-question turns map to RH05/RH07/RH09, else it is "unattributable".
- `--timeline` expects an array, but F2's `interview60.timeline.json` is `{items:[...]}`, so `timeline.slice` throws.
- `lib/router-labels.mjs:7` `/superseded/` matches the real field `superseded=no` on all 49 lines. F2's answer is unaffected because none is superseded, but any real `superseded=yes` would be mis-handled.
- Fix:
  - Accept `tl.items ?? tl`.
  - Use `/superseded=(?!no\b)\S+/`.
  - Run `calibrateAttribution` and set `labelsR.b = null` with a printed "unattributable" when it fails.
  - Fix the C8 test strings to the real `superseded=no|yes` shape.

**S10. Label source (c) has no parser** (`decisions.routerC` is never produced). Fix: parse the `[QD-timing] difficulty=hard` lines of F2's `natively_debug.log` with the same attribution, or state in the report that (c) is not run.

**S11. Unregistered rulings in the recommendation.**
- `lib/tally-core.mjs:140` reads only routing source (a), which is the class rule again. PREREG section 8 names (b) as the realistic reading. List this as ruling 12, or require (a) and report (b).
- `:146` adds an unregistered disjunct: "every arm's RH is ceiling and not UNSAFE/INCONCLUSIVE/WORSE", which fires "live40 cannot show" even when no arm held the cooled RH speed bar. Delete the disjunct.

**S12. Gaps in the tests (Rule 8). These mutants SURVIVED:**

| Mutant | What it shows |
|---|---|
| `cue-null-off` | no test where the cue null fails |
| `z-all-null-off`, `z-all44-off` | the all-44 Z clause and its null are never exercised |
| `h2-unless-off` | S-H2's "unless OFF-a did too" clause is untested |
| `g2-gain-off` | the g2 gain clause of Q is untested |
| `holes-cut60-off` | an empty-cut60 hole is never counted in G |
| `tc-runaway-off` | runaway counting as no content in S-H2 is untested |
| `fw-first-off` | fw = Infinity after a failed first attempt is untested in 42 ask/run/tally tests |
| `route-offb-off`, `route-z-off`, `route-penalty-off` | the routing beats-OFF-b clause, routing Z and the switch penalty are all untested |
| `p1-200-nocontent` | see S6 |

- Fix: one known-answer case for each, each shown to fail under its mutant.
- `test/router.test.mjs:40` asserts a value equals itself (vacuous). Assert `'CEILING'`.

**S13. tcOf ignores a failed first attempt and a fired empty-answer guard** (`lib/tally-core.mjs:46`). A record whose first attempt hung for 30 s shows a good t_content from the retry, although the app's 8,333 ms deadline would have fired. That is inconsistent with ruling 2. Fix: apply fwOf's two conditions to tcOf.

**S14. `--allow-partial` crashes instead of giving INCONCLUSIVE.** `counts()` throws on the first missing grade (`lib/tally-core.mjs:36`) before `classLabel` can set INCONCLUSIVE. Fix: under `allowPartial`, return INCONCLUSIVE before counting, or count missing grades as `?`.

**S15. Section 12 metrics are not computed or reported.** Missing:
- VERBAL_CHECKS: never loaded.
- Offers block before the answer.
- Second `__CUES__`.
- Mean correctness and delivery with the OFF-a vs OFF-b difference (section 6 "also reported").
- Thinking-token, tok/s, prompt-cache hit share, spoken words p50/p90, overruns at 8.3/20/30 s.
- Heat carryover (OFF-a vs OFF-b fw p50, first-request temperature), per-arm private-MB growth.
- Routing overall fw p50/p90.

Most raw fields exist on the records, but `tally.mjs report()` prints only labels and counts. Fix: a metrics section in the report. VERBAL_CHECKS must be run from the frozen `problems.verbal.mjs`.

**S16. With method A, mutant calibration under the high re-read compares low-effort mutants with HIGH references** (`probe.mjs:77,92`; `lib/probe-checks.mjs:86`). When (ii) is rescued at high, the low mutant may not overrun N, so the method is marked uncalibrated and fails. Fix: when an N is read against HIGH, use a high-effort mutant block for that N (or the HIGH records with max_tokens N+1088).

## Nits

- `lib/probe-checks.mjs:54`, C mechanism: PREREG says the control `success` came "before the last reasoning delta". The code compares the control-response time with t_content. Use `c.tResp <= rec.tReasonLast`.
- `lib/probe-checks.mjs:75`: the mutant must fail (i) "on the prompts where (ii) binds". The code accepts failing on one of them. `probe.mjs:108` C5 accepts `mutantMismatch >= 1`; use all 5.
- `probe.mjs:71`: E_cap is chosen before P6 decides `approx`, so it always uses predicted_n. Decide P6 on LOW first, or recompute.
- P1 "harness fix, then one rerun" is an immediate rerun (`probe.mjs:61`). A deterministic refusal will give the same answer; document that the rerun is manual after a fix.
- OFF arms past 60 s total become `hang`, which is retried as infra (`lib/clients.mjs:46-49`). The PREREG's cut60 then never applies to OFF arms. This is unlikely at about 3 s answers; map OFF total-timeout-with-content to `ok` + cut60.
- `export.mjs:62` falls back to CAP-64 even if CAP-64 was dropped. Fall back to the smallest kept CAP, or to none.
- README step 3 gives no `orderSeed` for g2 or cue g2 (`rng(undefined)`). Pin one (the PREREG lists one seed per g2 batch; use it for both).
- The KEY is at `<OUT>/g1/blind/`, while the PREREG says `qt-thinking/blind/`. Both are outside `grade/`; note the deviation.
- `wire.mjs`: the `replacement` prompts file is never passed from the CLI (n4 capture rule). Add `--replacement <file> <sha>`, or state that F2 is final.

## The 11 rulings

| # | Ruling | Judgement |
|---|---|---|
| 1 | Last ok attempt; void attempts kept on disk; inconclusive blocks drop that round for the arm | Accept. It matches "voided twice = INCONCLUSIVE" and n_c = completed ids |
| 2 | fw = Infinity on a failed first attempt or a fired empty guard; t_content Infinity on runaway | Accept for fw (q4-1210 `fwOf` is identical). Extend it to t_content (S13). The fw rule is untested (`fw-first-off` survived) |
| 3 | Hot projection per record, same bars | Accept: the PREREG text exactly; the `hot-off` mutant is killed |
| 4 | S-H2 counts an id only if X is over (or infinite) and OFF-a is not | Accept: the PREREG text. Untested (`h2-unless-off` survived) |
| 5 | G holes = empty, guard-final, cut60 holes | Accept: the PREREG wording. The cut60 kind is untested |
| 6 | One-sided Z null, two-sided reported | Accept. Unlisted sub-ruling: the class and all-44 nulls each pair only with their own clause; say so in the list |
| 7 | Precedence as rev2 | Accept, but "grading incomplete" must include cue g1 (B6) |
| 8 | Best cap from timing | Accept; fallback nit above |
| 9 | Routing pass, penalties with and without | Accept. The routing speed bars also apply E2/H2/H3; state it. The penalty, OFF-b and Z clauses are untested (S12) |
| 10 | Mechanical recommendation | Accept after S11 (remove the extra disjunct; name the routing source) |
| 11 | Seed fallback, a random 32-bit seed per request, recorded | Accept |

## Calibration (Rule 8) run in this review

35 mutants were defined and applied one at a time to a copy (`scratchpad/hcopy`), with the relevant test files run each time.
- **KILLED (23):**
  - Tally and routing: `ceiling-off` (3 tests fail: (b), (h), (m); the CEILING branch is now proven), `route-ceiling-off`, `lead-reach-off`, `holes-null-off`, `z-null-off`, `rounds-off`, `hot-off`, `q-offb-off`, `g2z-ignored`, `sign-off`, `worse-below-tooslow`, `ef-min-off`.
  - Checks and gates: `headspan-user-off`, `commit-block-R`, `thermal-regex`, `deal-dup`.
  - Probe, ask and run: `p12-prefix-off`, `p4-mutant-off`, `p4-ii-off`, `cut60-off`, `rotate-step`, `p8-off-reasoning`, `ecap-flip`.
- **SURVIVED (12):** the S12 list.
- The original folder was never modified, and 123/123 passed before the mutants ran.

## Wiring vs q4-1210 (env.mjs, wire.mjs, run-probe.mjs, run-full.mjs)

The q4-1210 env (122 lines) has these; qt's (53 lines) drops them:

| q4-1210 env has | qt env |
|---|---|
| a signaler that kills only our pids | missing |
| watchdog + exit handlers | missing (B5) |
| `killStaleLlama` | missing (B5) |
| `portListeners` | missing (B7) |
| Broadcast alive/start and eye-contact state | missing (B7) |
| overlap rule | missing (B7) |
| keep-awake | missing (B7) |
| GPU 2-s sampler | missing (S2) |
| memory-stop action | missing (B4) |
| `wowNow` (unknown = present) | missing (B7) |
| `stopLlama` that waits for exit | missing |
| async probes (q4-1210 learned that spawnSync starves the samplers) | not ported |

`run-probe.mjs` also crashes (B1). `run-full.mjs` cannot pass the probe's R (S1) and refuses at G8 (B2). wire.mjs itself is fine (F2 chosen by hash, cueRuleToUser from the dist, prompts-ids.json written).

## Not checked

- Anything that needs the real server or machine: b13016 field names, error shapes (S5 is from my reading of llama.cpp, not run), `/props`, `/tokenize`, the control endpoint, nvidia-smi and counter parsing on this PC.
- The answer judge `export-lean` against the qt answers-file shape (`{id,q,model,spoken}` with `questions` supplied by hand).
- `run.test.mjs`'s run-level mutants beyond `rotate-step` (to keep CPU light during the flight).
- Whether `META_KINDS` covers every reasoning-head kind in future guard builds (today `meta_subject` and `meta_thinking` match answerGuard.js).

## Re-review fix round 1 (2026-12-15)

Scope: BUILD-REPORT "Fix round 1" against B1-B7, S1-S16 and the nits; a fresh mutant run on a COPY; anything new the fixes introduced. Light only (a flight is running): no full-suite rerun by me, no GPU, llama, app or API.

### Verdict: READY AFTER FIXES (4 small blocking fixes remain, R1-R4)

The fixes themselves:
- Done and verified by reading: B1, B2, B3, B4, B5, B6, S1-S9, S11-S16 and the taken nits.
- S7 is missing from the BUILD-REPORT table, but it is fixed: `grade/run-graders.mjs:20-21` use `GRADER_PROMPT` and `CLAUDE_GRADER` from config.
- Live read-only checks:
  - `checkFrozen()` gives `{"ok":true,"checked":10}`, now including llama-server.exe.
  - `checkSizes(GGUF_FILES)` gives ok.
  - `routerLabels` on the real F2 log and timeline: calibration passes (no note), 47 ids, easy 19 / hard 20 / invalid 8, 0 flagged superseded (was 49).

Mutants, on a fresh copy (`scratchpad/hcopy2`, the original untouched), running tally, router, fix1a, fix1d and fix1e (probe-checks and fix1a for P1):
- **15 of 15 KILLED:** the 12 earlier survivors, plus `tc-first-off` (S13), `cue-incomplete-off` and `cue-label-not-derive` (B6).
- Each one makes exactly 1 named test fail.

### Remaining blocking

**R1. run-probe and run-full never exit, and leave nvidia-smi running.** Location: `env.mjs:62` with `:35`.
- The GPU sampler `spawn('nvidia-smi', [... '-l', '2'])` has a piped stdout with a data listener and is never killed. `stopServer` only clears the memory timer, kills llama-server and the pid file.
- The node event loop stays alive after the `finally`, so a chained `run-probe && run-full` stalls forever.
- Fix: in `stopServer` (or in a `shutdown` that wire's `stopServer` calls), `if (gpuProc) { gpuProc.kill(); gpuProc = null; }`. Add a fake-machine test asserting that the sampler child is killed on stop.

**R2. A real memory stop is logged as a connection error, so "second memory stop = STOP" can never fire.** Location: `lib/block.mjs:26-27`. The sequence:
1. `makeMemWatch` kills the server.
2. The in-flight request errors and is retried once against the dead server.
3. The record's `errClass` is a connection error.
4. `CONN_ERR` voids the block as `connection-class error` before `env.voidReason()` is read at line 27.

`run.mjs` `isMemStop` never sees "memory stop". A machine that hits 95 % commit twice is just reloaded again: memory stop, reload, rerun, block INCONCLUSIVE, next block, and so on. The fix1c test drives `voidReason` directly, so it cannot see this.
- Fix: read `const v = env.voidReason?.()` first, right after the record (before the `bad` branch), and void with it when set.
- Optionally skip the transport retry when `voidReason()` is set.
- Add a test: a memory-watch fake that kills the stub server mid-request must give `void: memory stop ...`, and twice must give `RunStop`.

**R3. An Ollama reappearance voids the rest of the night.** Location: `lib/serverctl.mjs:54,59` with `run.mjs:44`.
- `ollamaSeen` is sticky for the life of the watch, and `needsReload` does not match "ollama", so the watch is never recreated.
- Every later block voids, its rerun voids, and everything ends INCONCLUSIVE.
- PREREG G5: the block in which it reappeared is void (rerun once); the gate unloads it.
- Fix: make the reason per block. Expose `watch.clearOllama()`, called after `gates.round` and `gates.block` succeed (the n4 gate has unloaded it by then), or have `runBlock` record the voidReason at block start and void only on a change.
- Add a test: reappear once, then the next block is not void.

**R4. The G1 "no foreign node/tsc/vitest/esbuild work in the window" clause is still absent.**
- B7 listed it. The n4 `machine-gate.mjs` (codes 20-27) and `wait-idle.mjs` (user idle, WoW, audio, AC) do not cover it, and BUILD-REPORT does not mention it.
- Either fix is acceptable:
  - (a) Port a gate-time check: two CIM snapshots of node/tsc/vitest/esbuild CPU seconds 10 s apart, excluding our own and the app's descendants, failing when one exceeds the q4-1210 burst threshold. Wire it into `checkAll`.
  - (b) Hash an amendment before Phase 0 that drops the clause and names wait-idle's idle + audio as the G1 reading.
- (b) is the cheaper path. It is a frozen-PREREG change, so it needs the amendment, not a code comment.

### Should-fix (not blocking)

- **Stale-server kill is unreachable from the start gate** (`env.mjs:54` vs `:60`). `gates.start` runs machine-gate first, and code 24 (any llama-server.exe or a listener on 8091) FAILs on our own stale orphan. The gate then waits 6 x 10 min and STOPs before `loadServer`'s `ensureCleanStart` can kill it. The watchdog makes such orphans rare.
  - Fix: call `ensureCleanStart` at the top of `gates.start`, or pass `--skip 24` there and rely on `classifyLlamaLeftovers` with real listeners, which `checkAll` already does.
- **The usage gate is open by default** (`grade/run-graders.mjs:107`, `usageOk = async () => ({ ok: true })`). Only the README call passes the gate. Make `usageOk` required, and refuse when it is absent.
- **The report prints `c=unattributable` for label (c).** It should print `c=not run (no parser)`. Today it reads like a failed calibration.
- **Code 21 (any electron or natively process) fails the round gate and waits 6 tries.** PREREG G6 gives a foreign app server 3 tries. That is stricter, not looser, so a nit.

### Judgements asked for

- **S10 (label (c) documented, not built): acceptable.** PREREG section 8 marks (c) "exploratory". No decision or label reads it, and the outage reading still has (a) and (a'). Conditions:
  - Write it into LEDGER.md as a deviation before Phase 0, with the section 13 "not shown" line extended accordingly.
  - Have the report say "not run" (above).
- **Nits not done** (C mechanism compares with `tContent`, not `tReasonLast`; E_cap is decided before P6 `approx`): acceptable as documented. Recording `tReasonLast` is a one-field change in `ask.mjs`, if wanted; it already has `tReasonFirst`.
- **Rulings 2, 6, 7, 9, 10 (amended) and 12 (new): accept.** Ruling 12, with (a) deciding and a calibrated (b) reported, is consistent with section 8 and with S10.

### Not checked in this re-review

- The full `npm test` (168/168 is the builder's figure; my mutant runs used 51 tests of 5 files, all passing unmutated).
- n4 `machine-gate`/`wait-idle` on the real machine.
- The cue grader launch end to end.
- Metrics on real data.
- `fix1b` (process and gate fakes) was not rerun by me.

## Re-review fix round 2 (2026-12-15)

Scope: R1-R4, the two should-fixes (start gate vs leftover server, usage gate open by default) and S10, per the BUILD-REPORT "Fix round 2" table. A drill flight is running, so the only thing run was `node --test test/fix2.test.mjs` on its own: **8/8 pass**. Everything else was read.

### Verdict: READY

No blocking item remains. The three should-fixes below are worth doing before arming; none of them can produce a wrong label silently.

| Item | Status | Evidence |
|---|---|---|
| R1 nvidia-smi outlives the run | FIXED | `env.mjs:37`: `stopServer` calls `gpuSampler.stop()`. `makeGpuSampler.stop` kills the child and is idempotent. `reloadServer` stops and then starts it again. No other live handle remains (the watchdog and keep-awake are unref'd, the memory timer is cleared). fix2 test 1 |
| R2 memory stop masked as a connection error | FIXED | `lib/block.mjs`: `env.voidReason()` is read right after the record, before the hang/error branch. By the time the retried request fails (after the 10-s retry wait), the memory watch has fired, so the void says "memory stop" and the second one reaches `RunStop`. fix2 tests 2-3. Side effect: a block now voids on a memory stop even when that record was ok. That is intended (PREREG G3) |
| R3 Ollama flag sticky | FIXED, with a gap (S-a below) | `watch.clearOllama()` after the `round` and `block` gates pass. fix2 test 4 |
| R4 G1 foreign work | FIXED (gate-time) | `foreignWork` reuses q4-1210 `makeOverlap` + `OVERLAP` (1.5 s CPU burst in 10 s; our descendants excluded), wired into `checkAll`. fix2 test 5. Sampled at round start only, not during a block. That fits "gates before every round" and is stated in BUILD-REPORT |
| Start gate vs our leftover server | FIXED | `env.mjs:59` `startGateFlow`: `cleanStart` (`ensureCleanStart` with real procs and listeners), then wait-idle, then the gates. fix2 test 6 |
| Usage gate open by default | FIXED | `grade/run-graders.mjs:108` throws REFUSED without a `usageOk` function, before any spawn. The README call passes `usageGate`. fix2 test 7 |
| S10 label (c) | FIXED / acceptable | `routingCell` prints `c=not run (no parser)`. `../LEDGER.md` has the deviation line (plus the per-batch KEY location). fix2 test 8 |

### Should-fix (not blocking)

- **S-a. The block gate clears the Ollama flag without unloading anything** (`env.mjs:61`). Only `checkAll` (the round gate) runs machine-gate, and machine-gate is what unloads.
  - When Ollama reappears mid-round, the next block's commit-only gate clears the flag while the model is still resident. That block runs with Ollama loaded until the watch sees it again (it is read every 15 ticks, about 30 s), and then it voids too.
  - The damage is confined to the rest of that round: its blocks void and their reruns may void, giving INCONCLUSIVE blocks. G5's "unload and record" happens only at the next round.
  - Fix: in `gates.block`, `const m = await unloadOllama(); if (m.length) log/record it;`, then clear. Or keep the flag set until a round gate passes.
- **S-b. The foreign-work threshold is uncalibrated on this machine.** `OVERLAP.names` includes `claude`. A controller Claude session that launched run-full is an ANCESTOR, not a descendant, so it counts as foreign if it bursts 1.5 s of CPU or more in the 10-s window. So do MCP `node` servers that are busy at that moment.
  - The failure mode is loud (the gate waits 10 min x 6, then STOPs), not wrong data.
  - q4-1210 calibrated this per night with `overlapCalibration` (threshold = max(1.5 s, 3 x p95)). Do one read-only dry call of `foreignWork` with the real `procSnap` while idle before Phase 0, or port `overlapCalibration`.
- **S-c. `routingCell` only rewrites the bare key `c`.** `c.noPenalty` and `c.invalidToX` still print `unattributable`. Use `k.startsWith('c')` (`lib/tally-core.mjs:45`).

### Not checked

- The full suite (the builder's last full run was 175/176; the one failure was a wall-clock bound under flight load, widened afterwards, then 13/13 alone). Not re-run by me.
- Any env.mjs wiring on the real machine: the nvidia-smi kill, the CIM snapshots, wait-idle and machine-gate order.
- That LEDGER.md also gets the PREREG sha256 before Phase 0 (its job per PREREG line 6).
