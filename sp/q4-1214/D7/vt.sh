#!/bin/bash
# usage: vt.sh <label> [test file filters...]   vitest only
OUT="C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/q4-1214/D7"
L=$1; shift
cd "$OUT"
npx vitest run --config "$OUT/vitest.trial.config.mjs" --root "C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-trial" --reporter=json --outputFile="$OUT/$L.vitest.json" "$@" > "$OUT/$L.vitest.txt" 2>&1
node sum.mjs "$L" | cut -c1-400
