#!/bin/sh
# wait-flight.sh <stage> : stage=start -> exits when a *-l4-flight run dir exists; stage=done -> exits when the launcher log
# (rewritten per launch; only trusted when its first line is dated today) shows "=== RUN EXIT", or the run's flight.done.json exists.
# Exits early when today's launcher ended before a run dir appeared. Polls every 60 s, gives up after 420 min. Prints one line.
RUNS="C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5/electron/test/golden/interview60.runs"
LOG="C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/live4-router/launch/out/flight.launcher.log"
TODAY="${TODAY:-2026-12-22}"
i=0
while [ $i -lt 420 ]; do
  d=$(ls -d "$RUNS"/*-l4-flight 2>/dev/null | tail -1)
  fresh=no; head -1 "$LOG" 2>/dev/null | grep -q "$TODAY" && fresh=yes
  ended=no; [ $fresh = yes ] && grep -q "=== RUN EXIT" "$LOG" && ended=yes
  if [ "$1" = start ] && [ -n "$d" ]; then echo "STARTED $(basename "$d") at $(date +%H:%M)"; exit 0; fi
  if [ "$1" = done ] && { [ $ended = yes ] || { [ -n "$d" ] && [ -f "$d/interview60.flight.done.json" ]; }; }; then echo "DONE ${d:+$(basename "$d")} at $(date +%H:%M): $(grep '=== RUN EXIT' "$LOG" | tail -1)"; exit 0; fi
  if [ $ended = yes ] && [ -z "$d" ]; then echo "LAUNCHER_ENDED_EARLY at $(date +%H:%M): $(tail -3 "$LOG" | tr '\n' ' ' | cut -c1-300)"; exit 1; fi
  [ "$ONCE" = 1 ] && { echo "CHECK fresh=$fresh ended=$ended run=${d:+$(basename "$d")}"; exit 3; }
  i=$((i+1)); sleep 60
done
echo "TIMEOUT $1 at $(date +%H:%M)"; exit 2
