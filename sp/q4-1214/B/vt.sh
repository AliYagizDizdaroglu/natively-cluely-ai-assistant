#!/bin/bash
OUT="C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/q4-1214/B"
WT="C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-llama"
L=$1; shift
cd "$OUT"
npx vitest run --config "$OUT/vitest.b.config.mjs" --root "$WT" --reporter=json --outputFile="$OUT/$L.json" "$@" > "$OUT/$L.txt" 2>&1
node -e "const j=require('$OUT/$L.json');console.log('$L','pass',j.numPassedTests,'fail',j.numFailedTests,'todo/skip',j.numPendingTests+j.numTodoTests,'total',j.numTotalTests,'failedSuites',j.numFailedTestSuites)"
