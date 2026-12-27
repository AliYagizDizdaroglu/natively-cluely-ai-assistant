#!/usr/bin/env bash
# Runs the 13 registered grader launches in two lanes (the launcher's "at most 2 at once"). Logs per tag in grade/runlogs/.
G="C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/router-default/grade"
R="C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-10-07T00-22-47-router-default-r1"
mkdir -p "$G/runlogs"
lane() { for t in "$@"; do node "$G/launch-grader-rd.mjs" "$t" --run-dir "$R" --model-id claude-opus-5-5 > "$G/runlogs/$t.log" 2>&1; echo "$t exit $?" >> "$G/runlogs/summary.txt"; done; }
: > "$G/runlogs/summary.txt"
lane inapp.g1 blind-1.g1 blind-2.g1 blind-3.g1 blind-4.g1 high captured-high &
lane inapp.g2 blind-1.g2 blind-2.g2 blind-3.g2 blind-4.g2 low &
wait
echo ALL DONE >> "$G/runlogs/summary.txt"
