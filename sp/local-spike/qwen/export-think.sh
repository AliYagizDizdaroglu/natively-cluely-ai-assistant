#!/bin/bash
# Export the two cooled arms for grading (r6 run folder), then swap in the in-app grader questions (-q pairs).
R="C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-11-04T12-59-46-b1-final"
cd "C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/local-spike/qwen" || exit 9
for a in ${ARMS:-q3-off-cool q3-b64-cool}; do
  cp "../answers/interview60.answers.$a.json" "$R/"
  node "C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.judge.mjs" "$R" --answers "$R/interview60.answers.$a.json" --export 2>&1 | head -2 | cut -c1-200
  node fix-arm-q.cjs "$a"
done
