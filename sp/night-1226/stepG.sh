#!/bin/bash
cd "$(dirname "$0")"; until grep -q SUMMARY gemma/out/Q-r2.console.txt 2>/dev/null; do sleep 10; done; until grep -q "ALL GRADED\|^wide1 r2 g2\|^main35" fstep.done 2>/dev/null; do sleep 10; done
(cd gemma && node mkpairs.mjs); node grade/run.cjs G1.g1 G2.g1 G3.g1 G4.g1 G5.g1 G6.g1 G1.g2 G2.g2 G3.g2 G4.g2 G5.g2 G6.g2 | grep -v result: ; node tally.mjs G | cut -c1-1500
