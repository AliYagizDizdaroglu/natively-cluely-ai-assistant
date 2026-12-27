#!/bin/bash
# after seq1: variants on the easy set (speed + quality), then what they do with the 42 hard ones and the 14 small-talk lines. One session at a time.
cd "$(dirname "$0")"; until grep -q "END" raw/s1-v2-3.out 2>/dev/null; do sleep 10; done
run(){ VAR=$1 ROUTE=$2 ONLY_ROUND=$3 node ../live4-router/launch/run-with-main-env.mjs easy2.mjs v2 s2-$1-$2-$3 3 > raw/s2-$1-$2-$3.out 2>&1; e=$?; echo "$(date +%H:%M:%S) $1 $2 $3 exit $e: $(tail -1 raw/s2-$1-$2-$3.out)"; [ $e = 3 ] && sleep 600; }
run first EASY 1; run lean EASY 1; run wide1 EASY 1; run lean EASY 2; run first EASY 2
run wide1 IGNORE 1; run lean IGNORE 1; run base IGNORE 1; run wide1 HARD 1; run lean HARD 1; run wide1 HARD 2; echo SEQ2 DONE
