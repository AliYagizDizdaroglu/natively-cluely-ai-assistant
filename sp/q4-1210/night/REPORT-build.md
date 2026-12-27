# q4-1210 night harness: build report (saved by the controller from the builder's return; the builder's own Write was refused)

- Tests: `node --test test/*.test.mjs` -> 175/175 pass (~15 s, fake clock/env).
- Mutation check (`node mutcheck.mjs`): 81 one-place breaks of decision rules, all killed (first run left 11 survivors -> tests strengthened, survivors re-run only; an infinite-loop mutant counts killed after a 4-min timeout).
- Guard calibration: BUILT guard -> 11 hits on q4-1209 out (1128 answers), 0 on MAIN golden (6218); real prompts byte-identical to the run folders.
- Entry points: `node run.mjs --step 1`, `--step 3 --calls-used N --guard-sha SHA [--only ids]`, `--grade`, `--tally`. Markers out/marker-*.json, events out/events.jsonl. Step 3 refuses on guard/quota/prompts/key problems before any env exists. The controller starts `camserver.mjs` and opens the camera page for step 1.

## Not exercised
- env.mjs (tasklist, CIM, nvidia-smi, typeperf, event-log query, llama + ffmpeg spawn, Broadcast): import-checked only.
- Hog commit-without-touch on this machine: decided by its calibration; U1-P = NOT-RUN if it fails.
- Camera page in a browser, real graders, live Gemini, a real llama load.
- Exit codes of non-child processes unreadable -> crash evidence from Application events 1000/1001 only.

## Builder choices (controller rulings 2026-12-10, see LEDGER)
- Memory stop with WoW present: rerun once (PREREG 3.1), a second stop = INCONCLUSIVE (`Q2G_STOP_WOW_RERUN = true`); WoW absent = final.
- gem: >10 infra holes -> rerun after 60 min, second attempt kept; ">2 hang/error" void rule = q2g only.
- Step 3 refuses outright if the gem quota check fails, unless `--only` excludes gem.
- Overlap rule (CPU burst >= 1.5 s per 10 s probe, or a new tool naming the app worktree) and gem/llama timeouts = BUILDER constants in config.mjs.
- Step 1: page heartbeat = camera alive; step 3: the ffmpeg reader.

## Fix round 1 (REVIEW-harness.md)

205 tests pass (175 + 30 new). Mutation check 123/123 killed (81 + 42 new; 2 stale finds re-pointed).
Fixed: B1 (load.mjs waitHealthy: our own stop is a stop result), B2 (watch.mjs pickWatched; env.watched reads procs itself; app = electron.exe of wt-llama; step 1 refuses without the app), B3 (disposition final on hostAlloc / crash-evidence exit), H1 (camera both), H2 (q2g stop = void + rerun once), H3 (stale.mjs sweep at entry, llama.pid.json, detached watchdog.mjs), H4 (tasklist fail = WoW present; hog readings 5 s hold / 10 s free; dead sampler halts, INFRA), H5 (60 s overlap calibration, threshold max(1.5, 3 x p95), refuse p95 > 5 s, recorded in the unit file), M1 label (>10 holes twice = INCONCLUSIVE), M2 caveat text, M3 (GPU Process Memory), M4, M6 partial (RAM total, top-10, watched), M7, M8, L1, L2, L3, L4, L5.
Not fixed: M1 hole-only rerun (quota path, >10 lines), M2 other tally items, M5 hog WoW kill in hold and free measurement, L6, L7.
Never exercised: env.mjs against the real machine (source pins only), the watchdog process, typeperf GPU parser on real output, the 1001 P1 regex, the Claude desktop path mark.

Re-check R1: makeRow now sets availT (ram.mjs); new test feeds the monitor from the REAL makeRow (dead typeperf fires samplerDead, reused reading counts once); mutation fx-r1-availT killed. Watchdog also requires our gguf in the pid command line (fx-h3-wd-gguf killed). Suite 206/206; mutation list now 125 (changed entries re-run: all killed).
