#!/bin/bash
# fly.sh <k>: one stress flight end to end: sampler + call page, scheduled task, wait for RUN EXIT, stop the helpers, keep the app log
L="C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp"; k=$1; H=$L/live4-router/launch; C=$L/night-1223/call; W="C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5"
[ "$(curl -s http://127.0.0.1:11434/api/ps)" = '{"models":[]}' ] || { echo "Ollama busy"; exit 3; }
tasklist | grep -qiE '^(wow|electron|ffmpeg)\.exe' && { echo "PC not free"; exit 3; }
echo "Groq before: $(node $H/run-with-main-env.mjs $L/night-1224/rec/groq-limits.mjs | grep -E 'remaining-req|429' | tr -s ' ')"
rm -f "$TEMP/natively-l4-$k-launcher-error.log"; [ -f $H/out/$k.launcher.log ] && mv $H/out/$k.launcher.log $H/out/$k.launcher.$(date +%H%M%S).log
powershell -NoProfile -ExecutionPolicy Bypass -File "$L/night-1223/sampler.ps1" -Out "$L/night-1223/sampler.$k.csv" & SP=$!
(cd $C && exec node server.mjs > server.$k.log 2>&1) & CP=$!
sleep 8; tail -2 $C/server.$k.log | cut -c1-160
cd $H; powershell -NoProfile -ExecutionPolicy Bypass -File ./register-$k.ps1 -T "2026-12-27 23:59" -Deadline "$2" | tail -1; powershell -NoProfile -Command "Start-ScheduledTask -TaskName 'Natively-l4-$k'"; echo "started $(date +%H:%M:%S)"
for i in $(seq 1 1500); do grep -q "=== RUN EXIT" out/$k.launcher.log 2>/dev/null && break; [ -f "$TEMP/natively-l4-$k-launcher-error.log" ] && { cat "$TEMP/natively-l4-$k-launcher-error.log"; break; }; sleep 5; done
grep -E "RUN EXIT|FAIL|READY" out/$k.launcher.log | cut -c1-200; date +%H:%M:%S
powershell -NoProfile -Command "Unregister-ScheduledTask -TaskName 'Natively-l4-$k' -Confirm:\$false"
ch=$(grep -oE "chrome pid [0-9]+" $C/server.$k.log | grep -oE "[0-9]+"); [ -n "$ch" ] && taskkill //PID $ch //T //F > /dev/null 2>&1; kill $CP $SP 2>/dev/null
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { (\$_.Name -eq 'node.exe' -and \$_.CommandLine -match 'server\.mjs') -or (\$_.Name -eq 'powershell.exe' -and \$_.CommandLine -match 'sampler\.$k\.csv' -and \$_.ProcessId -ne \$PID) } | ForEach-Object { Stop-Process -Id \$_.ProcessId -Force }"
cp "$W/natively_debug.log" "$L/night-1224/v2/run/natively_debug.$k.log"; ls -d "$W/electron/test/golden/interview60.runs/"*$k* | tail -2
