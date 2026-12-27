#!/bin/bash
# usage: watch-log.sh <kind>   (smoke | flight | flight-drill) — emits key lines of out/<kind>.launcher.log, exits on the final line
O="/c/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/n5-1216/launch/out/$1.launcher.log"
until [ -f "$O" ]; do sleep 5; done
echo "log appeared: $1"
tail -n +1 -F "$O" 2>/dev/null | grep --line-buffered -E "READY|CHECK EXIT|SMOKE (PASS|FAIL)|LAUNCHER (DONE|EXIT)|exit code|EXIT [0-9]|FAIL|rror|deadline|flight (done|end)"
