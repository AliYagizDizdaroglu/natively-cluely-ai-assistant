#!/bin/bash
# Copy the four fair arms into the r4 run folder and export each for one pinned Opus grader.
L="C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/local-spike"; R="$L/run/2026-11-02T17-46-22-b1-final"
J="C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.judge.mjs"
for a in qwen38-q3-fair qwen38-q3-fair-restate qwen38-iq4-fair qwen38-iq4-fair-restate; do
  cp "$L/answers/interview60.answers.$a.json" "$R/"
  node "$J" "$R" --answers "$R/interview60.answers.$a.json" --export 2>&1 | head -1
done
