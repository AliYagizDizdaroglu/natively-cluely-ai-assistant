#!/bin/bash
cd "$(dirname "$0")"; until grep -q "END" raw/s5-wide3-1.out 2>/dev/null; do sleep 8; done
# 126 items > MAX 99 in easy2 -> two halves
for h in a b; do VAR=wide3 IDS=none EXTRA=judge-J$h.json ONLY_ROUND=1 node ../live4-router/launch/run-with-main-env.mjs easy2.mjs v2 sJ-wide3-1$h 3 > raw/sJ-wide3-1$h.out 2>&1; echo "$(date +%H:%M) half $h $(tail -1 raw/sJ-wide3-1$h.out)"; done
node mkJ.mjs sJ-wide3-1a=wide3=1 sJ-wide3-1b=wide3=1; node grade/run.cjs J1.g1 J2.g1 J3.g1 J4.g1 J1.g2 J2.g2 J3.g2 J4.g2 | grep -v result:; node tally.mjs J | cut -c1-1200
