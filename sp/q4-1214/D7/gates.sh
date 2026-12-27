#!/bin/bash
# usage: gates.sh <label>   (tsc x2 + vitest against the wt-trial worktree)
WT="C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-trial"
OUT="C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/q4-1214/D7"
L=$1
cd "$WT"
npx tsc --noEmit -p electron/tsconfig.json > "$OUT/$L.tsc-electron.txt" 2>&1
npx tsc --noEmit > "$OUT/$L.tsc-root.txt" 2>&1
echo "electron tsc errors: $(grep -c 'error TS' $OUT/$L.tsc-electron.txt)"
echo "root tsc errors: $(grep -c 'error TS' $OUT/$L.tsc-root.txt)"
bash "$OUT/vt.sh" "$L"
