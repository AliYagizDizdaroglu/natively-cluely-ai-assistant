#!/bin/bash
# after-k.sh <label> <sha of feat/simple-pipeline>: merge into the flight build, build, make the launcher, run the follow smoke
set -e; W="/c/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5"; R="/c/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/night-1224/rec"
tasklist | grep -qiE '^electron\.exe' && { echo "app still running"; exit 3; }
cd "$W"; git diff --quiet HEAD -- || { echo "tree not clean"; exit 4; }
git merge --no-edit -m "Merge feat/simple-pipeline ${2:0:8} into the flight build

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" "$2" | tail -1
npm run build:electron 2>&1 | tail -2 | cut -c1-160; git diff --quiet HEAD -- || { echo "build changed tracked files"; git status --short | head; exit 5; }
S=$(git rev-parse HEAD); echo "build $S"; ls -la --time-style=+%H:%M dist-electron/electron/main.js | awk '{print $6,$7}'; grep -c "follow-repeat" dist-electron/electron/services/*.js | grep -v ":0"
cd "$R"; node gen-rec.mjs $1 $S v2-run NATIVELY_PIPELINE=2 V2_SMOKE=follow NATIVELY_QUESTION_DETECTION_MODEL=; (cd ../../live4-router/launch && node guards-$1.mjs)
bash fly.sh $1 "2026-12-25 20:15"
