#!/bin/bash
# runs the given registered tests one after another, waits for each end
cd "C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/live4-router/launch"
for k in "$@"; do powershell -NoProfile -Command "Start-ScheduledTask -TaskName 'Natively-l4-$k'"; for i in $(seq 1 160); do grep -q "=== RUN EXIT" out/$k.launcher.log 2>/dev/null && break; if [ -f "$TEMP/natively-l4-$k-launcher-error.log" ]; then cat "$TEMP/natively-l4-$k-launcher-error.log"; break; fi; sleep 5; done; grep -E "REC |RUN EXIT|FAIL" out/$k.launcher.log; powershell -NoProfile -Command "Unregister-ScheduledTask -TaskName 'Natively-l4-$k' -Confirm:\$false"; sleep 5; done
cd ../../night-1224/rec; for k in "$@"; do echo "##### $k"; cat out/$k/facts.json | tr -d '\n ' | cut -c1-1500; echo; node check-rec.mjs $k; done
