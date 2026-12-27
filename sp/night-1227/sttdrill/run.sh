#!/bin/bash
# V1 Deepgram drills. Before = MAIN + fault switches; after = night/n27-v1. Items: A04 A06 A07 A08 B02 A09 A11 A13
B=372bf9e67bd36e300c60bb8e58d227cb37ed9eee; A=3be096f74e1bc63307e9d724759c15fbc48ed1d6
R="/c/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/night-1224/rec"; W="/c/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5"
free(){ until ! tasklist | grep -qiE '^electron\.exe'; do sleep 5; done; sleep 4; }
build(){ free; cd "$W"; git diff --quiet HEAD -- || { echo "tree dirty"; git status --short | grep -v '^??'; exit 4; }; git checkout -q $1 && npm run build:electron 2>&1 | tail -1 | cut -c1-90; }
fly(){ free; cd "$R"; node gen-rec.mjs $1 $2 v1-run NATIVELY_PIPELINE= V2_SMOKE=drill NATIVELY_QUESTION_DETECTION_MODEL= NATIVELY_FAULT_DRILL=$3; echo "=== $1 $3"; bash fly.sh $1 "2026-12-27 06:00" 2>&1 | grep -vE "^ls:|IDLE" | tail -2 | cut -c1-120; }
build $B; fly sb1 $B stt-drop@44.2,stt-hang@101; fly sb2 $B stt-mute@101
build $A; fly sa1 $A stt-drop@44.2,stt-hang@101; fly sa2 $A stt-mute@101; fly sa3 $A stt-refuse@101; echo STT DRILLS DONE
