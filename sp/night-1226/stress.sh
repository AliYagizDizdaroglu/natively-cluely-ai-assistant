#!/bin/bash
# wide3 as the app now sends it, on stress60: small talk, then two-part + hard items
cd "$(dirname "$0")"; export NATIVELY_LIVE4_WIDE=0
VAR=wide3 ROUTE=IGNORE ONLY_ROUND=1 node ../live4-router/launch/run-with-main-env.mjs easy2.mjs v2 sS-wide3-IGNORE 3 > raw/sS-wide3-IGNORE.out 2>&1
VAR=wide3 ROUTE=HARD ONLY_ROUND=1 node ../live4-router/launch/run-with-main-env.mjs easy2.mjs v2 sS-wide3-HARD 3 > raw/sS-wide3-HARD.out 2>&1; node lat.mjs '^sS'
