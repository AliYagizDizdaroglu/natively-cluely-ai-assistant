#!/bin/bash
# Download watcher: one line per 10% step (with rate and ETA), a STALL line after 3 silent minutes, curl failures, and the final
# size/sha verdict from pull.log; exits when the verdict is in.
F="/c/Users/sotka/ollama-gguf/qwen3.8-27b-q3kxl/Qwen3.8-27B-UD-Q3_K_XL.gguf"
L="/c/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/local-spike/qwen/pull.log"
W=13146393504
prev=$(stat -c %s "$F" 2>/dev/null || echo 0)
last=$(( prev*10/W )); still=0; fails=0
while true; do
    sleep 60
    s=$(stat -c %s "$F" 2>/dev/null || echo 0)
    rate=$(( (s-prev)/60 )); prev=$s
    if [ "$rate" -le 0 ]; then still=$((still+1)); else still=0; fi
    [ "$still" -eq 3 ] && echo "STALL: no bytes for 3 min at $(( s*100/W ))% ($((s/1000000)) MB)"
    step=$(( s*10/W ))
    if [ "$step" -gt "$last" ]; then
        last=$step
        left=-1; [ "$rate" -gt 0 ] && left=$(( (W-s)/rate/60 ))
        echo "$(date +%H:%M) $(( s*100/W ))% ($((s/1000000)) MB), $((rate/1000)) kB/s, ~${left} min left"
    fi
    n=$(grep -c "curl exit" "$L" 2>/dev/null); n=${n:-0}
    if [ "$n" -gt "$fails" ]; then fails=$n; grep "curl exit" "$L" | tail -1; fi
    if grep -q -E "SHA256|MISMATCH" "$L" 2>/dev/null; then grep -E "size|SHA256|MISMATCH" "$L" | tail -2; exit 0; fi
done
