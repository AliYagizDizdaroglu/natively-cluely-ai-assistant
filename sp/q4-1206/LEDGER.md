# q4-1206 LEDGER (Qwen4-35B-A3B UD-IQ2_XS: download + speed/memory spike, MEASURE ONLY)
User choices (5 Dec): IQ2_XS only; no pass bar (user decides from numbers); Ollama upgrade only after the user accepts;
first runs use the model card's recommended non-thinking settings (temp 0.7, top_p 0.80, top_k 20, min_p 0, presence 1.5,
rep 1.0, reasoning off) and must show 0 reasoning tokens. No grading tonight. App, Ollama 0.40.18 and Qwen3.8 untouched.
Quiet machine needed for the spike (no WoW / GPU load).

## Log
- 04:05 UTC user "you are free to start". download.mjs started detached (node pid 13948 -> curl); dest
  C:/Users/sotka/natively-models/dl-1206q4; files: llama-b13016 win-cuda-12.4 zip (375.8 MB) + shards 1/2 (12.95 GB, 11.52 GB);
  SHA256 from GitHub digest / HF lfs oid; status.json here. cudart NOT downloaded: CUDA 12.4 runtime DLLs reused from b12854
  (cudart64_12, cublas64_12, cublasLt64_12). Measured 1.47 MB/s at 04:06 -> ETA ~08:50 UTC.
- 04:07 usage: 5h 10%, WEEKLY 92% (resets Mon 7 Dec 13:00 UTC) -> standing stop rule (>92% weekly). No agents launched;
  download keeps running (no usage cost). Asked the user how to run the spike.
- 04:1x user (sleeping): "proceed, report in the morning" -> lean path: reuse bq-1204 harness as-is (same blocks, prompts,
  rosters, PREREG.frozen), B = Qwen4. No subagents (weekly 92%). harness/ = copy of bq-1204 code + out/calibration.json. Edits:
  env-real LLAMA_EXE b13016 + GGUF shard 1 (GPU check sized to shard 1 = compute part); clients llama body reasoning_effort 'none'
  -> chat_template_kwargs {enable_thinking:false, reasoning_effort:'off'} (card); chain.mjs = night.mjs only, --stop-at Q4_STOP
  (default 17:30 local), no Ollama check, no vision. Tests updated for exactly these 3 changes (chain + clients + 2 pinned bodies);
  each fails on the old code.
- LAUNCH PROCEDURE (after status.json done=OK): unzip llama zip -> natively-models/llama.cpp/b13016 + copy cudart64_12/cublas64_12/
  cublasLt64_12 from b12854; probe: start llama-server with LLAMA_ARGS, read memory breakdown (PLE on host?), GPU rise, one chat
  with thinking off (0 reasoning chars, no <think> in content); stop it; check WoW closed + Broadcast state; dry-run night --dry;
  then detached: cd harness; set Q4_STOP; node chain.mjs. After: tally.mjs speed/memory parts only (quality = graders, Monday).
- 04:3x harness: copied remaining support files (coding/, grade/, tally, sim-gates, ...); one more old chain-order test
  (vision-fix B7 chain part) dropped - covered by the new chain test. SUITE 189/189, dry-run OK (Q/B blocks all n, 0 misses).
  llama zip SHA OK -> installed natively-models/llama.cpp/b13016 (version 1.1.1-dev build 13016 fac2b1567) + cudart/cublas
  from b12854; --list-devices sees CUDA0 RTX 3080 Laptop (15,267 MiB free). Shard 1 downloading. Wake cron 11:57 local.
- Old plan line: build spike harness (Sonnet, test-first, from bq-1204 llama.cpp pattern) + Opus review while downloading;
  run spike after status.json done=OK and a quiet-machine check; REPORT.md numbers-only next to Qwen3.8 on the same harness.
- supervisor resume 05:28 UTC (08:28 local) 7a1bbae3-7ab6-4559-b1a1-a2875040c8e9: download alive (node 13948 + curl 18720); shard 1 at 7.23/12.95 GB, shard 2 (11.52 GB) not started; ~17.2 GB left at ~1.47 MB/s -> done ~08:45 UTC (11:45 local). Nothing else runnable until status.json done=OK; no agents launched. Flag kept. Next: LAUNCH PROCEDURE above once done=OK (the 11:57 local wake cron may have died with the session; the supervisor will re-fire if the ledger stays quiet).
- supervisor resume 06:28 UTC (09:28 local) headless: download alive (node 13948 + curl 18720); shard 1 at 12.74/12.95 GB (~2 min left), shard 2 (11.52 GB) next -> done ~08:45 UTC (11:45 local). Nothing runnable until status.json done=OK; no agents launched. Flag kept. Next: LAUNCH PROCEDURE once done=OK.
- supervisor resume 07:28 UTC (10:28 local) headless: download alive (node 13948 + curl 1920); shard 1 OK (06:31 UTC), shard 2 at 5.27/11.52 GB, ~6.25 GB left at ~1.47 MB/s -> done ~08:40 UTC (11:40 local). Nothing runnable until status.json done=OK; no agents launched. Flag kept. Next: LAUNCH PROCEDURE once done=OK.
- supervisor resume 08:28 UTC (11:28 local) headless: download alive (node 13948 + curl 1920); shard 2 at 10.80/11.52 GB (~8 min left). Will wait for done=OK, then run LAUNCH PROCEDURE (probe, quiet check, dry-run, detached chain). No agents.
- 08:36 UTC download done=OK (all 3 SHA256 OK). Starting probe.
- 08:39 UTC probe PASS (load 64 s; GPU +12,573 MB vs shard1 12,354 MB -> PLE on host; 57.3 tok/s gen, 30 tok/s prompt on 44 tok; 0 reasoning chars, no <think>; blk.40 = unused MTP tensors, harmless). Quiet check: no WoW, no Broadcast, GPU 608 MB, Ollama empty. Dry-run 14/14 complete. LAUNCHED detached: node chain.mjs (pid 39276), Q4_STOP 17:30 local; launch-cut T=350 E=328 dropped=14 (same as bq-1204). NOTE: harness/run.log has older lines before 08:39:32Z - tally only the run from 08:39:32Z. Next: watch first loads; after chain.done -> tally speed/memory -> REPORT.md.
- 08:57 UTC session wake (11:57 cron): launch already done by the supervisor -> NOT relaunched. pid 39276 alive, block 1 Q_r1
  running, GPU 14,315 MiB, 86.75 C. Hourly heartbeat cron (:07) armed in the session; report when chain.done.
- 08:52 UTC FIX: my 11:38 local 'node night.mjs --dry' wrote its 14 fake block files into harness/out (fake ollama 0.13.0) and virtual-clock lines into run.log. No real block had been written yet (block 1 started 08:40:11Z); moved the fakes to harness/dry-run-1138-misplaced/ (runner only writes out/). run.log: tally only from 08:39:32Z. Real run unaffected, pid 39276 alive, block 1 (Q_r1) running.
- 09:11 UTC: block 1 Q_r1 complete (q=126, errors=0, 27.8 min, bq-1204 was 28.0). Block 2 B_r1 started 09:07:58; Qwen4 load check ok (how=mem, rise 12,573 MB >= need 11,119); llama-1.log 14 calls, gen 54-57 tok/s (one 20.8). Expected end ~13:20 UTC (bq-1204 took 279 min); hard stop 17:30 local. Flag KEPT. Next (supervisor or session): when harness/chain.done exists -> tally.mjs speed/memory parts only (blocks from this run; ignore dry-run-1138-misplaced/) -> REPORT.md numbers-only beside Qwen3.8 + bq-1204 -> then close the flag. Quality grading = Monday after the weekly reset.
- 09:25 UTC heartbeat: pid 39276 alive; blocks 1 Q_r1 (27.8 min) + 2 B_r1 (15.3 min) complete, q=126 each, 0 errors, 0 voids; block 3 B_r2 (ER) running since 09:23:35; GPU 13,281 MiB, 65.5 C. No chain.done yet.
- 10:2x UTC heartbeat: pid 39276 alive; blocks 1-5 complete (3 B_r2 ER 22.7 min q=126, 4 B_speed 10.7 min q=58, 5 Q_speed 15.9 min q=58), 0 errors, 0 voids; block 6 Q_r2 (ER) running since 10:12:52; GPU 14,311 MiB, 77.0 C. No chain.done.
- 11:2x UTC heartbeat: pid 39276 alive; blocks 1-9 complete (7 Q_load 9.6 min q=15, 8 B_load 9.7 min q=15, 9 B_r3 14.1 min q=126), 0 errors, 0 voids; block 10 Q_r3 running since 11:21:56; GPU 14,309 MiB, 82.2 C. No chain.done.
- 12:2x UTC heartbeat: pid 39276 alive; blocks 1-11 complete (10 Q_r3 30.1 min, 11 Q_r4 29.5 min, q=126 each), 0 errors, 0 voids; block 12 B_r4 running since 12:21:29 (last block); GPU 13,281 MiB, 72.3 C. No chain.done.
- 12:5x UTC DONE: chain.done 12:37:13 (night exit 0, 237.7 min, 12/12 blocks, 0 errors, 0 voids; coding skipped as bq-1204). tally.mjs refuses without grades -> speed-tally.mjs (numbers only, this run only; Qwen3.8 cold p90 4,276 vs bq-1204 4,246 = sanity). Qwen4 vs Qwen3.8 first word p50/p90: natural 1,033/2,572 vs 2,761/3,378; cold 2,593/2,809 vs 3,409/4,276; ER 211/221 vs 370/410; LOAD 155/244 vs 319/1,534; tok/s 62.9 vs 24.2; GPU 12,675 vs 13,709 MB; load 41-112 s vs 12-13 s. Qwen4 7 first words > 8,333 ms (5 = first request after load, 2 mid-run prompt reads ~10 s) - not diagnosed. REPORT.md written + sent. Answers kept for Monday grading. Flag deleted, heartbeat deleted. CLOSED (grading = new work).
