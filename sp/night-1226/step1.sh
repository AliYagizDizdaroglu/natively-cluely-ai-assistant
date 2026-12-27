#!/bin/bash
# after seq1: blind pairs, 2 graders each, one at a time, then the tally
cd "$(dirname "$0")"; until grep -q "END" raw/s1-v2-3.out 2>/dev/null; do sleep 10; done
node mkpairs.mjs A 3 s1-v1-1:v1 s1-v1-2:v1 s1-v1-3:v1 s1-v2-1:v2 s1-v2-2:v2 s1-v2-3:v2
node grade/run.cjs A1.g1 A2.g1 A3.g1 A1.g2 A2.g2 A3.g2; node tally.mjs A
