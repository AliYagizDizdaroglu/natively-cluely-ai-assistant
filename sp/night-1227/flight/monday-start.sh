#!/bin/bash
# waits for Mon 28 Dec 11:01, then flies Monday's chain. bash monday-start.sh go
L="/c/Users/sotka/OneDrive/Masaüstü/natively-lab/sp"; [ "$1" = go ] || exit 2
until [ "$(date +%Y%m%d%H%M)" -ge 202612281101 ]; do sleep 20; done
[ "$(date +%Y%m%d%H%M)" -le 202612281300 ] || { echo "TOO LATE: not started"; exit 3; }
echo "- $(date +%m-%d\ %H:%M) MONDAY CHAIN STARTED" >> "$L/night-1227/LEDGER.md"; cd "$L/testset-v3"
node drills/monday.mjs --v1 02a2e61cf9cebc990d913e716c3d8e35d0f957db --v2 a9c21aaebeff631e24e82eafbb421ce5191735ad 2>&1 | tee "$L/testset-v3/reports/monday-run.txt"; r=${PIPESTATUS[0]}
echo "- $(date +%m-%d\ %H:%M) MONDAY CHAIN ENDED exit $r" >> "$L/night-1227/LEDGER.md"; echo "MONDAY DONE $r"; exit $r
