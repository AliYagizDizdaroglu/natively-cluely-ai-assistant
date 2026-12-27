#!/bin/bash
# flight pair of 26 Dec: w1 (V2) then o1 (V1 + fixes). Stops if a flight leaves no run folder.
N="/c/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/night-1226"; R="/c/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/night-1224/rec"; W="/c/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5"; G="$W/electron/test/golden"
until [ $(date +%H%M) -ge 1101 ]; do sleep 20; done
clean(){ D=$(ls -d "$G/interview60.runs/"*"$1" 2>/dev/null | tail -1); [ -n "$D" ] || { echo "NO RUN FOLDER $1"; exit 1; }; echo "run $D"; cd "$W"; cmp -s "$D/interview60.report.md" "$G/interview60.report.md" && git checkout -- electron/test/golden/interview60.report.md; git status --short | grep -v '^??' | head -5; }
cd "$R"; bash fly.sh w1 "2026-12-26 13:30" 2>&1 | tail -8 | cut -c1-200; clean w1-v2; echo "- $(date +%H:%M) w1 (V2) LANDED" >> "$N/LEDGER.md"
cd "$N"; ./mkfly.sh night/n26-v1 o1 o1-v1 v1 || exit 2
cd "$R"; bash fly.sh o1 "2026-12-26 15:00" 2>&1 | tail -8 | cut -c1-200; clean o1-v1; echo "- $(date +%H:%M) o1 (V1) LANDED" >> "$N/LEDGER.md"; echo PAIR DONE
