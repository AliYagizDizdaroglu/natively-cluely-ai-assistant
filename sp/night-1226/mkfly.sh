#!/bin/bash
# mkfly.sh <branch> <label k> <run name> <v1|v2>: check the branch out in wt-n5, build both halves, make launcher/register/guards from the last pair, run the guards
set -e; W="/c/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5"; H="/c/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/live4-router/launch"
tasklist | grep -qiE '^electron\.exe' && { echo "app running"; exit 3; }
cd "$W"; git diff --quiet HEAD -- || { echo "tree not clean"; git status --short | head -4; exit 4; }
git checkout -q "$1"; npm run build:electron 2>&1 | tail -1 | cut -c1-140
git diff --quiet HEAD -- || { echo "build changed tracked files"; git status --short | head -4; exit 5; }
S=$(git rev-parse HEAD); F=$([ "$4" = v2 ] && echo v2p1 || echo g1p1); O=$([ "$4" = v2 ] && echo v2p1-v2 || echo g1p1-v1); cd "$H"
for f in launch-$F.cmd register-$F.ps1 guards-$F.mjs; do sed -b -e "s/$O/$3/g" -e "s/$F/$2/g" -e "s/2b0e6133cbb86f5074a3514ff81170264ed6b720/$S/g; s/2b0e6133/${S:0:8}/g" "$f" > "${f/$F/$2}"; done
echo "build $S"; node guards-$2.mjs
