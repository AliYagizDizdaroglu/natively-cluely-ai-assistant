# T1: make the Qwen4 local backup memory-safe (feat/local-llama-answer-guard)

The worktree is `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\.claude\worktrees\whole-turn\.claude\wt-llama`, on branch `feat/local-llama-answer-guard` at HEAD f9491121. Work and commit only there.

The file is `electron/llm/llamaServer.ts`; its tests are `electron/llm/llamaServer.test.ts`. Read both first. The module spawns llama-server for the local backup when `NATIVELY_LOCAL_LLAMA=1`.

## Why (measured 2026-12-11, q4-1210)

- **Default load mode, beside the app + Chrome camera page + Broadcast:** Available RAM fell to **510 MB**.
- **`-lm none`:** 60/60 answers with Available min **9,870 MB**. llama-server private commit was **16,377 MB**, and the GPU peaked at **14,311 of 16,384 MiB** from a ~919 MiB baseline.
- **`-lm none` with another app already holding commit at 93.5%:** the load drove commit to **99.3%**, and Windows grew the pagefile by **10.8 GB**.

## Requirements

1. **Flip `LLAMA_LOAD_MODE_NONE` to `true`.**
   - Rewrite its comment with the provenance above. Keep it short and drop the "must not ship / Task 10" text.
   - Test first: a test pins that `llamaArgs(cfg)` with the default contains `-lm none`. Watch it fail, then flip.
2. **Add a resource check in `runStart`.** It runs after the exe/model existence checks and before `cleanStale`/spawn. It is injected through `LlamaDeps` as one async probe (e.g. `resources(): Promise<{ commitUsedMB: number; commitLimitMB: number; vramFreeMB: number }>`). The probe rejects on any failure.
   - **Commit rule:** refuse when `commitUsedMB + LLAMA_COMMIT_MB > LLAMA_COMMIT_CEILING * commitLimitMB`.
     - `LLAMA_COMMIT_MB = 16_400` (measured 16,377, q4-1210 U1).
     - `LLAMA_COMMIT_CEILING = 0.90`.
     - Provenance: the 93.5% case reached 99.3%; normal use reached 81% max.
   - **VRAM rule:** refuse when `vramFreeMB < LLAMA_VRAM_MB`.
     - `LLAMA_VRAM_MB = 13_900` = the measured load of 14,311 − 919 = 13,392, plus a 500 MiB margin.
   - **Probe failure:** refuse too. An unknown memory state is not a fit.
   - **Refusal:** goes through the existing `unavailable(why)` path (state 'unavailable', log `UNAVAILABLE <why>`). `why` names the rule and the numbers, e.g. `commit 38,100+16,400 > 90% of 60,700 MB`, `vram free 9,800 < 13,900 MiB`, or `resource probe failed <msg>`. Never throw out of `startLlama`; Gemini keeps answering.
3. **Implement the real probe** with ASYNC child processes only. A synchronous spawn froze a harness for 10 s last night.
   - Use `child_process.execFile` with `windowsHide: true` and a 5,000 ms timeout.
   - **Commit:** run `powershell -NoProfile -Command "(Get-CimInstance Win32_PerfRawData_PerfOS_Memory | Select-Object CommittedBytes,CommitLimit | ConvertTo-Json -Compress)"` and convert bytes to MB.
   - **VRAM:** run `nvidia-smi --query-gpu=memory.free --format=csv,noheader,nounits` and take the first line as MiB.
   - Parse strictly. A non-number, an empty output, or limit <= 0 rejects with a message naming what was wrong.
4. **Tests (vitest, injected deps; nothing real spawns in unit tests):**
   - pass;
   - commit refuses at the boundary (one MB over) and passes one MB under;
   - VRAM refuses one MiB under and passes at exactly 13,900;
   - probe rejects → unavailable, no spawn;
   - the refusal log text;
   - the parsers' accept and refuse cases.
   - Add ONE live, read-only test that calls the real probe on this machine, skipped unless `process.platform === 'win32'` and `NATIVELY_LIVE_PROBE=1`. It asserts sane ranges: limit > 8,000 MB, 0 < used < limit, 0 <= vramFree <= 24,576. Run it once with the env set and quote its numbers in your report.
   - Break the rule (e.g. flip `>` to `>=`, or skip the check) and watch a test fail. Say which tests caught it.

## Rules

- **Test-first:** watch each new test fail before the code makes it pass.
- **Run the electron tests with:** `npx vitest run electron/llm/llamaServer.test.ts`, then the full suite `npx vitest run` from the worktree. The baseline is 2,741 passing; report the new count.
- **Type-check:** `npx tsc -p electron/tsconfig.json --noEmit`. The 6 errors listed in the repo are pre-existing; add no new ones.
- **Do not touch:**
  - `natively_debug.log.1`;
  - `electron/services/faultDrill.ts` (its working-tree mark is not yours).
- **Repository hygiene:** do not run npm install, do not stash, and do not `add -A`. Stage only the files you changed, by name.
- **Never:**
  - read or print `.env` or credential files;
  - spawn subagents;
  - start the app.
- **Commit:** one or two commits, with messages ending in `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Report:** write the full report to `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\q4-1212\T1-report.md`, covering what changed, the test counts, the live probe numbers, the mutation results, and any concerns. Return only the status, commit SHAs, a one-line test summary, and concerns.
