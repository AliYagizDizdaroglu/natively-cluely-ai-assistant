# BRIEF: q4-1207 after-load stall probe (step 2) - build AND run it

Symptom (q4-1206, Qwen4-35B-A3B UD-IQ2_XS on llama.cpp b13016): the FIRST request after every model load took 9.8-20.4 s to the first
token (5 of 5 loads), even when the prompt was already cached (promptMs 76-87 ms) - and a "Say OK" warm-up right after load did not
prevent it. Later requests: first token ~1 s. Two mid-run requests also had ~10 s prompt reads (5.4-5.6k tokens, normally ~2.4 s).
Hypotheses (unproven): (a) first touch of the 11 GB per_layer_token_embd table (shard 2, kept in host RAM, memory-mapped) pages it in
from disk lazily; (b) CUDA graph / kernel warm-up for long-prompt shapes ("Say OK" is a tiny shape); (c) something else.

Goal: measure which launch/warm-up variant removes the stall, with evidence for the cause. Numbers only.

Paths: llama-server = C:\Users\sotka\natively-models\llama.cpp\b13016\llama-server.exe ; model = C:\Users\sotka\natively-models\
dl-1206q4\Qwen4-35B-A3B-UD-IQ2_XS-00001-of-00002.gguf (loads shard 2 itself). Base flags EXACTLY as the harness:
q4-1206\harness\lib\env-real.mjs LLAMA_ARGS (-ngl 99 -c 16384 -fa on -b 2048 -ub 1024 -np 1 --cache-ram 24576 --jinja --port ...).
Request body exactly as q4-1206\harness\lib\clients.mjs (llama client: recommended sampler values, chat_template_kwargs thinking off,
stream, cache_prompt true, max_tokens 1024). Real prompts: q4-1206\harness\data\prompts.*.json (the app's captured prompts; never print).
Write everything in C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\q4-1207\stall\ (create it).

Variants (5 cold loads each, fresh llama-server process per load, kill by PID only; never touch Ollama or its runner):
 V0 default (as harness) + "Say OK" warm-up, then 3 real prompts (different items)
 V1 --no-mmap (table read into RAM at load)
 V2 --mlock
 V3 default + warm-up = one FULL real app prompt (a different item, max_tokens 1) instead of "Say OK", then the 3 real prompts
Per request: first-token ms, prompt ms, cached tokens, prompt tokens, tok/s. Per load: load ms (spawn -> /health 200), GPU memory
rise (nvidia-smi), llama-server process working set + page-fault count before/after the first real request (PowerShell
Get-Process WorkingSet64 / Win32_PerfFormattedData_PerfProc_Process PageFaultsPersec or Get-Process ... PagedMemorySize & total
page faults via Get-CimInstance Win32_Process PageFaults), system free RAM. Between loads: kill, wait until GPU memory is back to the
baseline. Also flush the OS file cache is NOT possible - note it: loads 2-5 may read the file from the Windows cache (record load 1
separately).
Preconditions: no Wow.exe running, GPU baseline < 1,500 MB, no other natively-models llama-server. Abort on GPU temp > 90 C.
Steps: write the probe (small, a few unit tests for the pure parts: percentile, parse, variant arg building), run a 1-load smoke of V0
with 1 prompt, then the full run (~20 loads; expect 30-60 min). Leave the GPU empty at the end.
Output: stall\results.json + stall\SUMMARY.md: table per variant: first real request first-token (each load), next requests p50,
load ms, RAM working set, page faults during the first request; and your reading of the cause with what evidence supports it and
what it does NOT prove.
Rules: never print prompt/answer text or keys. No app start. No subagents. Do not modify files outside stall\.
Reply: status, the summary table, which variant (if any) removes the stall, concerns.
