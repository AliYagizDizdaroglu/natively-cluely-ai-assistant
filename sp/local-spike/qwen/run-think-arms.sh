#!/bin/bash
# 2026-11-11 thinking-budget arms on r6's 43 captured prompts, Qwen3.8-27B Q3, GPU cooled to <=75 C before each question.
# Bar (frozen before data, AGENDA 2026-11-11 15:40): adopt a thinking arm only if >= +2 acceptable vs off, 0 wrong, TTFT p90 <= 6 s.
cd "C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/local-spike" || exit 9
R=2026-11-04T12-59-46-b1-final; M=qwen3.8-27b:ud-q3_k_xl
node local-spike.mjs $M q3-off-cool --run $R --temp 0.7 --top-p 0.8 --top-k 20 --presence 1.5 --batch 2048 --cool-to 75 > qwen/out-q3-off-cool.txt 2>&1; echo "off exit $?"
node local-spike.mjs $M q3-b64-cool --run $R --temp 1.0 --top-p 0.95 --top-k 20 --batch 2048 --budget 64 --cool-to 75 > qwen/out-q3-b64-cool.txt 2>&1; echo "b64 exit $?"
node local-spike.mjs $M q3-b192-cool --run $R --temp 1.0 --top-p 0.95 --top-k 20 --batch 2048 --budget 192 --cool-to 75 > qwen/out-q3-b192-cool.txt 2>&1; echo "b192 exit $?"
curl -s http://127.0.0.1:11434/api/generate -d '{"model":"qwen3.8-27b:ud-q3_k_xl","keep_alive":0}' > /dev/null; echo "model unloaded"
