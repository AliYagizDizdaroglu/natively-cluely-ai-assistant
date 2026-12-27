#!/bin/bash
cd "$(dirname "$0")"; export NATIVELY_LIVE4_WIDE=0
for h in a b; do VAR=wide4 IDS=none EXTRA=judge-J$h.json ONLY_ROUND=1 node ../live4-router/launch/run-with-main-env.mjs easy2.mjs v2 sK-wide4-1$h 3 > raw/sK-wide4-1$h.out 2>&1; tail -1 raw/sK-wide4-1$h.out; done; node lat.mjs '^s[JK]'
