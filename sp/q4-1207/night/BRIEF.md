# BRIEF: q4-1207 night chain (Sonnet implementer; Opus reviews after)

Folder for everything you write: C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\q4-1207\night (call it NIGHT).
The lab is NOT a git repo. Work test-first: node:test files in NIGHT\test, each watched failing before its code exists. Run with
`node --test test\`. Report: NIGHT\REPORT-build.md. Final message: status, a one-line test summary, concerns.

## Hard rules
- Do NOT run anything real. No downloads; no GPU or model loads; no llama-server, Ollama or Broadcast; no `Start-ScheduledTask`,
  `Enable-ScheduledTask` or graders. Tests use fakes and injected functions only.
- Do NOT edit files outside NIGHT. The following are read-only:
  - C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\q4-1206\harness (tested modules)
  - ..\fu (run-fu.mjs, export-fu.mjs, tally-fu.mjs, grade\run-graders.mjs, PREREG.md, REVIEW.md)
  - ..\gsq\PREREG-gsq.md (frozen; read it IN FULL, it is the spec)
  - ..\gsq-dl\download.mjs
- Never print answer or prompt text. Never read .env or credential files. Do not dispatch subagents.
- Keep it minimal. Reuse the existing modules by absolute import, and copy only what must differ.

## What exists (read these first)
- fu\run-fu.mjs: the 2-arm follow-up runner, built on q4-1206 lib/env-real.mjs (makeRealEnv) + the replayer.
  - Models: B = Qwen4 unsloth IQ2_XS on llama-server, Q = Qwen3.8 on Ollama.
  - env-real hard-codes LLAMA_EXE, GGUF and LLAMA_ARGS as module constants.
- fu\export-fu.mjs and fu\tally-fu.mjs: the blind export (16 files) and the tally. Primary rule: W4 <= W38 + 4.
- fu\grade\run-graders.mjs: Opus graders, one at a time, over grade\order.json. Root = the folder above grade\.
- q4-1207\grade-kit\export-lean.mjs: exports realJudgeExport.
- q4-1206 harness lib:
  - gates.mjs: buildFile, classOf, ROSTERS. buildFile lists answered ids that have no verdict in `missing`; REFUSE on them, as
    fu\tally-fu.mjs does.
  - plan.mjs: rosterOrder.
  - stats.mjs.
- gsq-dl\download.mjs: run by the DISABLED scheduled task "Natively-gsq-download". It writes gsq-dl\status.json, with
  done='OK' | 'FAILED'.
  - GSQ files land in C:/Users/sotka/natively-models/dl-1207gsq:
    Qwen4-35B-A3B-GSQ-RCO-IQ3_XXS-00001-of-00002.gguf (15,537,914,144 bytes) and -00002-of-00002.gguf (the Q8_0 n-gram table).

## Build
1. **env-g.mjs**: a copy of q4-1206 lib/env-real.mjs. Every relative import becomes an absolute file URL into the q4-1206
   harness lib. GGUF points at the GSQ file 1. LLAMA_EXE, LLAMA_ARGS and the port stay the same (llama.cpp b13016). The
   GPU-load check uses the GSQ file-1 size. Nothing else changes. Add a comment naming every line that differs from
   env-real.mjs.
2. **run-g.mjs**: arm G ('B' slot of env-g) with three modes:
   - `--gate0`, PREREG-gsq "Gate 0":
     - Stop the other models first.
     - Make sure Broadcast is running via env.startBroadcast (it waits 45 s), load G, and warm it up.
     - Run 10 NAT questions: the first 10 b1 ids.
     - Record the peak GPU MiB from the sampler (env.startSampler / env.gpuPeakMB from the load start), the load check
       (onGpu), statuses and first words.
     - Write out\gate0.json with pass = onGpu && peakMiB <= 15360 && all ok. Afterwards stop Broadcast only if this script
       started it.
   - `--fu`: 31 follow-ups x 4 runs (repeats 1-4), each a fresh load, written as out\g-fu<k>.json. Same void/rerun-once
     logic and header as run-fu.mjs.
   - `--full`: all 126 x 2 runs (repeat 1 and 3, the rosterOrder used on 7 Dec), each a fresh load, written as
     out\g-full<k>.json.
   - Each mode is rerun-safe: it skips complete files. It refuses when gate0.json is missing or not passed, except for
     --gate0 itself.
3. **export-g.mjs** and **tally-g.mjs**, adapted from export-fu.mjs and tally-fu.mjs:
   - Export:
     - 8 fu files (4 runs x h40d/s50m) and 6 full files (2 runs x b1/h40d/s50m) into NIGHT\grade\export.
     - KEY goes in NIGHT\blind\KEY.json. One seeded order.json covers all 14 files.
     - Refuses, with the same checks as export-fu, on incomplete runs or wrong id sets.
   - Tally (refuses unless every verdict exists, with no missing ids and the counts complete):
     - Step 5: WG over 124 vs W38. Read W38 by importing or running the fu tally logic on ..\fu (its KEY and verdicts); do not
       duplicate the classification. PASS if WG <= W38 + 4.
     - Step 6, CANDIDATE when ALL of (a)-(d) from PREREG-gsq hold:
       - (a) step 5 PASSes;
       - (b) wrong over 2 runs <= 10;
       - (c) mean acceptable >= 78.0;
       - (d) all requests ok, and first-word p90 over the NAT records <= 8333 ms.
     - Also print the reported-only numbers that PREREG-gsq lists.
   - Output: tally-g.out.txt and tally-g.json.
4. **night.mjs**, the orchestrator. One process, started detached later by the controller; logs one line per step to
   NIGHT\night.log. Steps:
   - S1: `Enable-ScheduledTask` + `Start-ScheduledTask` "Natively-gsq-download", via an injected runner.
   - S2: `node run-fu.mjs` (cwd ..\fu), then `node export-fu.mjs`, then `node grade\run-graders.mjs`, then
     `node tally-fu.mjs > tally-fu.out.txt`.
   - S3: wait for gsq-dl\status.json done='OK'. Poll every 5 min; give up at a deadline (default 12:00 local, `--deadline HH:MM`).
     On FAILED or the deadline: log it and stop the GSQ steps.
   - S4: `node run-g.mjs --gate0`. If it does not pass, stop the GSQ steps.
   - S5: `node run-g.mjs --fu`, then `--full`.
   - S6: `node export-g.mjs`, then the graders on NIGHT (a copy of fu\grade\run-graders.mjs in NIGHT\grade), then
     `node tally-g.mjs`.
   - S7: write NIGHT\DONE.json with every step's status.
   Rules:
   - Steps run strictly in order. Each child runs to exit, and its exit code is recorded.
   - A failed step stops only the steps that depend on it. S2 failing does not stop S3-S5, but the step 5 tally needs W38, so
     tally-g's step 5 then reports INCOMPLETE.
   - Rerun-safe: a step whose output marker exists is skipped.
   - `--dry` swaps every child call for a fake and runs through.
   - Tests cover the order, the dependency skipping, the deadline, the rerun skip and the gate0 stop.

## Not yours
Starting the night, the scheduled task, real runs, grading, the report to the user.
