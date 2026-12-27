#!/bin/bash
# waits for the flight grading to finish, then runs the probes and the eight cue graders ONE AT A TIME; stops at the first failure
cd "C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/cue-grader-1227b" || exit 2
running() { powershell -NoProfile -ExecutionPolicy Bypass -File graders-running.ps1 | tr -d '\r'; }
until grep -q "SETS DONE" ../night-1227/grade-1227.out; do sleep 30; done
echo "SETS DONE seen $(date +%T)"
free() { until [ "$(running)" = "0" ]; do sleep 30; done; }
for p in cwdprobe-1 cwdprobe-2; do free; out=$(node launch-grader-cue.mjs $p --probe --model-id claude-opus-5-6 2>&1); rc=$?; echo "$out" | grep -E "^cwdprobe|REFUSED" | cut -c1-400; [ $rc -eq 0 ] || { echo "STOP probe rc=$rc"; exit 1; }; done
for t in b27-1.g1 b27-1.g2 b27-2.g1 b27-2.g2 b27-3.g1 b27-3.g2 b27-4.g1 b27-4.g2; do free; out=$(node launch-grader-cue.mjs $t --model-id claude-opus-5-6 2>&1); rc=$?; echo "$out" | grep -E "^b27|REFUSED|rror" | cut -c1-500; echo "$t rc=$rc $(date +%T)"; [ $rc -eq 0 ] || { echo "STOP"; exit 1; }; done
echo ALL GRADED
