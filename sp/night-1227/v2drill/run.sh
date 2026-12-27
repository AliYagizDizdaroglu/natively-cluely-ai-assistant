#!/bin/bash
# V2 failure drills on today's flown build (22354baf): drop, mute, Gemini down, then 4 Live out for the whole run (wrong model name in the BUILT copy only, rebuilt after)
R="/c/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/night-1224/rec"; W="/c/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5"; J="$W/dist-electron/electron/audio/LiveRouterSession.js"
free(){ until ! tasklist | grep -qiE '^electron\.exe'; do sleep 5; done; sleep 5; }
restore(){ [ -f "$J.keep" ] && mv -f "$J.keep" "$J"; }; trap restore EXIT
cd "$R"; for k in v2e1 v2e2 v2e3 v2e4; do free; if [ $k = v2e4 ]; then cp "$J" "$J.keep"; sed -b -i '51s/gemini-4-live/gemini-0-none/' "$J"; grep -c 'gemini-0-none' "$J"; fi
echo "=== $k"; bash fly.sh $k "2026-12-27 03:00" 2>&1 | tail -4 | cut -c1-160; node check-v2.mjs $k 2>&1 | grep -E "PASS|FAIL|items|Groq" | cut -c1-200; done; restore; grep -c 'gemini-0-none' "$J"; echo DRILLS DONE
