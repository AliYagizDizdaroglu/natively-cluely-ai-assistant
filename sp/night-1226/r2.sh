#!/bin/bash
cd "$(dirname "$0")"; export NATIVELY_LIVE4_WIDE=0; until grep -q END raw/sS-wide3-HARD.out 2>/dev/null; do sleep 5; done
for h in a b; do VAR=wide3 IDS=none EXTRA=judge-J$h.json ONLY_ROUND=2 node ../live4-router/launch/run-with-main-env.mjs easy2.mjs v2 sJ-wide3-2$h 3 > raw/sJ-wide3-2$h.out 2>&1; tail -1 raw/sJ-wide3-2$h.out; done; node lat.mjs 'sS|wide3-2'
