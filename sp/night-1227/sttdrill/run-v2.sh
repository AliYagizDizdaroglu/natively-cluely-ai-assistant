#!/bin/bash
A=35aab28b3da318d9ca1710604981e7c5f25c8547
R="/c/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/night-1224/rec"; W="/c/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5"
free(){ until ! tasklist | grep -qiE '^electron\.exe'; do sleep 5; done; sleep 4; }
build(){ free; cd "$W"; git diff --quiet HEAD -- || { echo "tree dirty"; git status --short | grep -v '^??'; exit 4; }; git checkout -q $1 && npm run build:electron 2>&1 | tail -1 | cut -c1-90; }
fly(){ free; cd "$R"; node gen-rec.mjs $1 $2 v2-run NATIVELY_PIPELINE=2 V2_SMOKE=$4 NATIVELY_QUESTION_DETECTION_MODEL= NATIVELY_FAULT_DRILL=$3; echo "=== $1 $3"; bash fly27.sh $1 "2026-12-27 09:00" 2>&1 | grep -vE "^ls:|IDLE" | tail -2 | cut -c1-120; }
build $A; fly vc1 $A "" plain; fly vc2 $A stt-drop@44.2,stt-hang@101 drill; fly vc3 $A stt-mute@101 drill
for k in vc1 vc2 vc3; do (cd "$R"; node check-v2.mjs $k 2>&1 | grep -E "PASS|FAIL" | cut -c1-170); done
free; cd "$W"; bash "/c/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/night-1227/flight/pair27.sh" prep 2>&1 | tail -7 | cut -c1-120; git rev-parse --short HEAD; echo V2 LIVE DONE
