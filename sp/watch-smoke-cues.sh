#!/usr/bin/env bash
# Watches the cue smoke by POLLING its launcher log every 30 s (open, read, close: never a tail that holds the file).
# Emits each new milestone line once, and exits on a terminal state: DONE, "smoke not run", a guard error written
# to the TEMP error log, or the scheduled task no longer Running after it had started. Every exit path prints a line.
#   watch-smoke-cues.sh <earliest UTC start, ISO prefix>     e.g. 2026-09-30T12:55
# The launcher overwrites the log when it starts, so the PREVIOUS run's log (with its own DONE line) is still there
# until then: the log counts only once its second line (the launcher's start time, UTC ISO) is at or after $1.
SINCE="${1:?usage: watch-smoke-cues.sh <UTC ISO prefix, e.g. 2026-09-30T12:55>}"
LOG="/c/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/electron/test/golden/interview60.runs/smoke-cues.launcher.log"
ERR="$TEMP/natively-smoke-cues-launcher-error.log"
PAT='GATE CLOSED|GAVE UP|READY|APP PASS|APP FAIL|playback started|AUTO EXIT|CHECK EXIT|CUE SMOKE (CLEAN|NOT CLEAN)|^DONE|smoke not run|malformed:|block-only answer:|failed answer:|answers [0-9]+ \(real'
seen=0; started=0; polls=0; fresh=0
while true; do
  stamp=$(sed -n '2p' "$LOG" 2>/dev/null | tr -d '\r ')
  if [ "$fresh" -eq 0 ] && [ -n "$stamp" ] && [[ ! "$stamp" < "$SINCE" ]]; then fresh=1; echo "launcher started $stamp"; fi
  if [ "$fresh" -eq 1 ]; then
    cur=$(grep -a -E "$PAT" "$LOG" 2>/dev/null | cut -c1-220)
    total=$(printf '%s\n' "$cur" | grep -c .)
    if [ "$total" -gt "$seen" ]; then printf '%s\n' "$cur" | tail -n +$((seen + 1)); seen=$total; fi
    if printf '%s\n' "$cur" | grep -q -E '^DONE|smoke not run'; then echo "WATCH END: terminal line seen"; exit 0; fi
  fi
  if [ -f "$ERR" ]; then echo "LAUNCHER GUARD ERROR: $(tail -n 1 "$ERR")"; exit 0; fi
  st=$(schtasks //query //tn "Natively-smoke-cues" //fo LIST 2>/dev/null | grep -i "Status" | head -1 | tr -d '\r')
  if printf '%s' "$st" | grep -qi "Running"; then started=1; fi
  polls=$((polls + 1))
  if [ "$started" -eq 1 ] && ! printf '%s' "$st" | grep -qi "Running"; then
    sleep 5
    if [ "$fresh" -eq 1 ] && grep -a -q -E '^DONE|smoke not run' "$LOG" 2>/dev/null; then continue; fi
    echo "WATCH END: task no longer running ($st) without a DONE line"; exit 0
  fi
  if [ "$started" -eq 0 ] && [ "$polls" -gt 20 ]; then echo "WATCH END: task never reached Running in 10 minutes ($st)"; exit 0; fi
  sleep 30
done
