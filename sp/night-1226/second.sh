#!/bin/bash
N="/c/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/night-1226"; R="/c/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/night-1224/rec"; W="/c/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5"; G="$W/electron/test/golden"
cd "$N"; ./mkfly.sh 473b9202 o1 o1-v1 v1 || exit 2; grep -c "NATIVELY_PIPELINE=2" ../live4-router/launch/launch-o1.cmd
cd "$R"; bash fly.sh o1 "2026-12-26 15:00" 2>&1 | tail -8 | cut -c1-200
D=$(ls -d "$G/interview60.runs/"*o1-v1 | tail -1); echo "run $D"; cd "$W"; cmp -s "$D/interview60.report.md" "$G/interview60.report.md" && git checkout -- electron/test/golden/interview60.report.md; git status --short | grep -v '^??'; echo "- $(date +%H:%M) o1 (V1) LANDED" >> "$N/LEDGER.md"; echo PAIR DONE
