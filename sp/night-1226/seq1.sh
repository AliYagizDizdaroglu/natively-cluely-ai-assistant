#!/bin/bash
# one 4 Live session at a time, alternating arms; same question order per round in both arms
cd "$(dirname "$0")"
for x in v1:1 v2:1 v2:2 v1:2 v1:3 v2:3; do a=${x%:*}; r=${x#*:}; ONLY_ROUND=$r node ../live4-router/launch/run-with-main-env.mjs easy.mjs $a s1-$a-$r 3 > raw/s1-$a-$r.out 2>&1; e=$?; echo "$(date +%H:%M:%S) $a round $r exit $e: $(tail -1 raw/s1-$a-$r.out)"; [ $e = 3 ] && sleep 600; done; echo SEQ1 DONE
