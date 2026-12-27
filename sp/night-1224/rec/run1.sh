#!/bin/bash
# run1.sh <label> [checker]: wait until Ollama holds no model and nobody uses it (user's own jobs), start the registered test, wait for its end, read it
cd "C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/live4-router/launch"; k=$1; n=0
for i in $(seq 1 480); do if [ "$(curl -s http://127.0.0.1:11434/api/ps)" = '{"models":[]}' ] && ! tasklist | grep -qiE '^(python|ffmpeg)\.exe'; then n=$((n+1)); else n=0; fi; [ $n -ge ${FREE_N:-12} ] && break; sleep 10; done; echo "ollama free $(date +%H:%M:%S) n=$n"; [ $n -ge ${FREE_N:-12} ] || exit 3
rm -f "$TEMP/natively-l4-$k-launcher-error.log"; [ -f out/$k.launcher.log ] && mv out/$k.launcher.log out/$k.launcher.$(date +%H%M%S).log
powershell -NoProfile -Command "Start-ScheduledTask -TaskName 'Natively-l4-$k'"
for i in $(seq 1 1400); do grep -q "=== RUN EXIT" out/$k.launcher.log 2>/dev/null && break; [ -f "$TEMP/natively-l4-$k-launcher-error.log" ] && { cat "$TEMP/natively-l4-$k-launcher-error.log"; break; }; sleep 5; done
grep -E "REC |RUN EXIT|FAIL|READY" out/$k.launcher.log | cut -c1-200
[ -n "$2" ] && { cd ../../night-1224/rec; node $2 $k; }
