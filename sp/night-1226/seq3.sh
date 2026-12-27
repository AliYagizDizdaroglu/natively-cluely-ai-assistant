#!/bin/bash
cd "$(dirname "$0")"; until grep -q "END" raw/s2-wide1-HARD-2.out 2>/dev/null; do sleep 10; done
run(){ VAR=$1 IDS=none EXTRA=fresh-I.json ONLY_ROUND=$2 node ../live4-router/launch/run-with-main-env.mjs easy2.mjs v2 s3-$1-$2 3 > raw/s3-$1-$2.out 2>&1; e=$?; echo "$(date +%H:%M:%S) $1 fresh $2 exit $e: $(tail -1 raw/s3-$1-$2.out)"; [ $e = 3 ] && sleep 600; }
run wide1 1; run base 1; run wide1 2; echo SEQ3 DONE; node lat.mjs '^s3'
