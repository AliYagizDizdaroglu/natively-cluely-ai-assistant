#!/bin/bash
cd "$(dirname "$0")"; until grep -q "END" raw/s4-wide2-2.out 2>/dev/null; do sleep 8; done
VAR=wide3 IDS=none EXTRA=fresh-I.json ONLY_ROUND=1 node ../live4-router/launch/run-with-main-env.mjs easy2.mjs v2 s5-wide3-1 3 > raw/s5-wide3-1.out 2>&1; node bylevel.mjs s4-wide2-1 s4-wide2-2 s5-wide3-1; node lat.mjs 's4|s5'
