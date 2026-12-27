#!/usr/bin/env bash
# Throwaway: arms that send the app's own user-message framing (user-app.txt) with the
# named system prompt file. Run from the worktree (cwd).
#   bash run-arms-app.sh <arm> [<arm> ...]     uses sys-<arm>.txt + user-app.txt, tag <arm>
SP="$(cd "$(dirname "$0")" && pwd)"
export NATIVELY_ROSTER=scenario50
export NATIVELY_SCENARIOS=S1,S2
for arm in "$@"; do
  node electron/test/golden/interview60.answers.mjs --system-file "$SP/sys-$arm.txt" --user-file "$SP/user-app.txt" --tag "$arm" > "$SP/arm-$arm.log" 2>&1
  echo "ARM $arm EXIT $?" >> "$SP/arm-$arm.log"
done
echo ALL-ARMS-DONE
