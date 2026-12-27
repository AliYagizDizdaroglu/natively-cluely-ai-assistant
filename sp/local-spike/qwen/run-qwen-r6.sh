#!/bin/bash
# 2026-11-08: Qwen3.8-27B Q3 (fair non-thinking settings, the best local arm) on r6's 43 captured app prompts, byte for byte.
# Starts Ollama, runs, then STOPS Ollama (Ollama running at app start silenced the Live ear: memory project_r6_flight).
cd "C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/local-spike" || exit 9
OLL="C:/Users/sotka/AppData/Local/Programs/Ollama/ollama.exe"
"$OLL" serve > qwen/serve-r6.log 2>&1 &
for i in $(seq 1 30); do curl -s http://localhost:11434/api/version > /dev/null && break; sleep 1; done
node local-spike.mjs qwen3.8-27b:ud-q3_k_xl qwen38-q3-fair-r6 --run 2026-11-04T12-59-46-b1-final --temp 0.7 --top-p 0.8 --top-k 20 --presence 1.5 --batch 2048 > qwen/out-qwen38-q3-fair-r6.txt 2>&1
echo "run exit $?"
tail -16 qwen/out-qwen38-q3-fair-r6.txt
"$OLL" stop qwen3.8-27b:ud-q3_k_xl 2>/dev/null
powershell -NoProfile -Command "Stop-Process -Name 'ollama app','ollama' -Force -ErrorAction SilentlyContinue; Start-Sleep 2; 'ollama procs left: ' + (Get-Process ollama* -ErrorAction SilentlyContinue | Measure-Object).Count"
