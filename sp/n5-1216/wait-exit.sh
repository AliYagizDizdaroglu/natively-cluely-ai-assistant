#!/bin/bash
# usage: wait-exit.sh <kind> (flight | flight-drill): exits when out/<kind>.launcher.log has RUN EXIT, or the launcher error log is written after start
O="/c/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/n5-1216/launch/out/$1.launcher.log"
E="/c/Users/sotka/AppData/Local/Temp/natively-q4-$1-launcher-error.log"
S=$(date +%s)
until grep -q "RUN EXIT" "$O" 2>/dev/null || { [ -f "$E" ] && [ "$(stat -c %Y "$E")" -gt "$S" ]; }; do sleep 30; done
tail -4 "$O" 2>/dev/null | cut -c1-200
[ -f "$E" ] && [ "$(stat -c %Y "$E")" -gt "$S" ] && tail -2 "$E"
exit 0
