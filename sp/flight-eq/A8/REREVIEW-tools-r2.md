# A8 lab tools: scoped re-review r2 of fix round 2 (fresh Opus, read-only), 2026-10-30

**Verdict: READY.** N1–N7 are all closed as asked. Each fix has a mutant that the cals kill, so each test would read differently if its fix were reverted. I found no remaining path from a cal, a mutant or the harness to the network or the real key.
Counts: **in scope 7/7 closed**; new findings **0 BLOCKING, 0 IMPORTANT, 3 MINOR**.

## Re-run by the reviewer (my own preload, a fake key)
- **My preload.** `scratchpad\rnonet.mjs` blocks `fetch` (it returns a 400) and also `net.Socket.connect`, `net.connect`, `tls.connect` and `dns.lookup`, and it logs every hit. I checked it first: a probe fetch and an `https.get` were both blocked and logged.
- **Fake key.** `GEMINI_API_KEY` and `A8_ENV_FILE` held a fake value. `.env` was never read, and `a8-run.mjs` was not run.
- **Implementer's preload.** Before anything else ran, the implementer's preflight passed under my preload, with both preloads stacked as calEnv stacks them.
- **Cals (`cal-mut\run-cals.mjs`):** build 21 / run 63 / decide 81 / blind 23 / slots 32 / falsefail 15 = **235 ok, 0 FAIL**. The implementer's preload counted 17 processes and 0 fetch attempts; my preload had **0 hits**.
- **`a8-mutate.mjs` (663 s):** **67 killed, 1 redundant-by-design, 0 survived, 0 not restored, of 68**. The implementer's preload counted 312 processes and **0 fetch attempts**; my preload had **0 hits**.
- **M4 mutant:** killed by a clean FAIL line now. Its fetchImpl and getKey throw ("CAL MUST NOT …"). This closes the r1 Not-shown item that M4 only crashed.
- **`instruments.sha256.txt`:** **24 lines, 0 sha mismatches, 0 cal-record mismatches**, checked before the cals and again after the mutation run. The only `.mjs` it does not list is `cal-mut\stub-falsefail.mjs`, a stub.
- **`A8\SITTINGS.json`:** not created by any of these runs (N4 holds in practice).
- **All of the implementer's claims are reproduced:** 235 / 68 / 67 / 1 / 0 fetch / 24 lines matching.

## Findings in scope
- **N1 closed.**
  - **The preload.** `nonet.mjs` replaces `globalThis.fetch` with a function that throws, sets `A8_CAL=1`, and points `A8_ENV_FILE` at a file that does not exist.
  - **Who loads it.** `a8-cal-util` imports it first, so a cal run directly is covered; every cal imports a8-cal-util before it imports its tool. `run-cals`, `fail-before` and `a8-mutate` spawn every child through `calEnv` (`NODE_OPTIONS --import`, inherited by grandchildren) after a preflight that throws when the block fails.
  - **Inside a8-run.** It refuses the real key read under `A8_CAL=1` unless a key or getKey is injected. That cal case is killed by mutant N1c.
  - **The M4 cal.** It now injects a throwing getKey and fetchImpl.
  - **No bypass found.**
    - None of the A8 tools imports `http`, `https`, `net`, `tls` or `undici`.
    - The only model client is `followup-turn\R\scripts\gemini.mjs` (the live path, not a stale copy). It takes `fetchImpl = fetch` as a default parameter, evaluated at call time, so it gets the blocked global.
    - `interview60.judge.mjs` loads the Anthropic SDK only inside its own `main()`, under an entry-point guard, and a8-blind only imports its pure exports.
    - `quota-ledger-today.mjs` makes no network calls.
    - My socket-level preload saw 0 hits in all 329 processes, so nothing went out underneath fetch either.
- **N2 closed.**
  - a8-slots stores the chosen attempt's `verdictsSha`. An attempt with no verdicts file is invalid.
  - `loadSitting` refuses a verdicts file whose sha differs from the bound one, or a slot with no bound sha. `checkSlots` names it, and decide refuses.
  - Cal: a swapped file makes blind-02.g1 invalid, and decide refuses. 2 decide mutants and 2 slots mutants are killed.
- **N3 closed.** `crossCheck` runs against `launches.arms.jsonl`.
  - It names: a logged attempt missing from the manifest, a manifest attempt with no launch, a tag that differs across the three tool outputs, a slot tag that does not derive from its file and grader, a gap in attempt numbers, and more than 3 attempts.
  - The CLI refuses without `--launches`.
  - The field names (`slot`, `attempt`) match the launcher's real record (launch-grader-eq-cal check "the launch record: slot pilot, attempt 1").
  - 4 mutants are killed.
- **N4 closed.** The history file is beside `OUT_DIR` only when `--dir` is the real run folder, or when `A8_SITTINGS` is set. Otherwise the CLI prints "SITTINGS: not recorded". The spawned CLI cal and its mutant are killed.
- **N5 closed.** In `--precheck`, any `verdicts.*` in `blind\` counts as an opened verdict, so the reading is PARKED. The spawned CLI cal and its mutant are killed.
- **N6 closed** by the N2 binding: a later invalid attempt's file on disk no longer matches the earlier valid attempt's sha, so it cannot be scored.
- **N7 closed.** SNAPSHOT.txt cites REREVIEW-tools-r1's git check, and it keeps "built from a clean 8e82d225 working tree" as not shown.

## New findings, ranked (all MINOR)
1. **The N4 cal can write test sittings into the REAL history once a real one exists.**
   - The cal removes `A8\SITTINGS.json` only if the file did not exist before the cal ran.
   - After the real precheck has recorded a sitting, a later `a8-mutate` run applies the N4 mutant (`return true ?`). That run upserts the cal's VOID or INCOMPLETE sittings into the real file and leaves them there, so a later real reading could flip from "the ONE re-run" to PARKED.
   - Fix: snapshot the file's bytes before the cal case and restore them after it, or have the cal never resolve to the real path. Do this before any post-sitting mutation run.
2. **The "N2: a slot with no bound sha is accepted" mutant is killed by a crash, not by its assertion.**
   - Under the mutant, the missing sha reaches `sv0.verdictsSha.slice` and throws a TypeError (cal line 217). The tool would fail loudly, so it never accepts the verdicts, and the mutant's name overstates the effect.
   - a8-mutate's crash-line picker printed an `ok` line, because "transientError" matches `/Error/`. That is cosmetic. Fix: match `/^\w*Error:/` instead.
3. **`a8-decide --run` trusts that `slots.json` came from the cross-checking CLI.**
   - The exported `buildSlots` (no cross-check) or a hand-written file with shas would pass.
   - This is operator discipline and is not reachable by accident. Optional fix: have a8-slots write a crossCheck-OK marker plus the launch-log sha into slots.json, and have decide require it.

## Not shown
- No real network path, `.env` read, key read or per-minute limit was exercised, by design.
- The grading seam was not run end to end on real A8 tags (launcher PAIRS → three check tools → a8-slots → `decide --run`). It was checked only with real older outputs and synthetic launch-log lines.
- That the dist JS was built from a clean 8e82d225 tree (unchanged since r1).
- How many 3.5-lite requests the implementer's pre-fix mutation runs spent on quota day 10-29. That day has now reset, so r1's caution (do not start on 10-29) is moot as long as the sitting starts on 10-30 or later with the ledger read clean.
- The cals' cleanup of `cal-tmp-*` folders, and `cal-mut\stub-falsefail.mjs`, which is not hashed.
