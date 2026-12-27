#!/bin/bash
cd "$(dirname "$0")"
for x in v2:4 v1:4 v1:5 v2:5; do a=${x%:*}; r=${x#*:}; ONLY_ROUND=$r node ../live4-router/launch/run-with-main-env.mjs easy2.mjs $a s1-$a-$r 5 > raw/s1-$a-$r.out 2>&1; tail -1 raw/s1-$a-$r.out; done
node mkpairs.mjs M 5 $(for a in v1 v2; do for r in 1 2 3 4 5; do echo s1-$a-$r:$a; done; done)
node grade/run.cjs M1.g1 M2.g1 M3.g1 M4.g1 M5.g1 M1.g2 M2.g2 M3.g2 M4.g2 M5.g2 | grep -v result:; node tally.mjs M | cut -c1-900
