#!/bin/bash
cd "$(dirname "$0")"; until grep -q "END" raw/s3-wide1-2.out 2>/dev/null; do sleep 10; done
node mkfresh.mjs; node grade/run.cjs F1.g1 F2.g1 F3.g1 F1.g2 F2.g2 F3.g2 | grep -v result: ; node tally.mjs F
