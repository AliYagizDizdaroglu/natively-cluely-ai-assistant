#!/bin/bash
# when the 5 easy variant rounds are in: grade them WITH fresh copies of the v1/v2 answers in one blind set
cd "$(dirname "$0")"; until grep -q "END" raw/s2-first-EASY-2.out 2>/dev/null; do sleep 10; done
node mkpairs.mjs B 4 s1-v1-1:v1 s1-v1-2:v1 s1-v2-1:v2 s1-v2-2:v2 s2-first-EASY-1:first s2-first-EASY-2:first s2-lean-EASY-1:lean s2-lean-EASY-2:lean s2-wide1-EASY-1:wide1
node grade/run.cjs B1.g1 B2.g1 B3.g1 B4.g1 B1.g2 B2.g2 B3.g2 B4.g2 | grep -v "result:" ; node tally.mjs B; node lat.mjs '^s[12]'
