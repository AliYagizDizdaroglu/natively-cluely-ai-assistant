#!/usr/bin/env bash
# Throwaway: run the spike arms sequentially from the worktree (cwd), same key/quota,
# against whatever dist-electron the worktree holds at launch time.
#   bash run-arms.sh <arm> [<arm> ...]     arms: swap verbal_notes plainB (sys-<arm>.txt here)
SP="$(cd "$(dirname "$0")" && pwd)"
export NATIVELY_ROSTER=scenario50
export NATIVELY_SCENARIOS=S1,S2
for arm in "$@"; do
  node electron/test/golden/interview60.answers.mjs --system-file "$SP/sys-$arm.txt" --tag "$arm" > "$SP/arm-$arm.log" 2>&1
  echo "ARM $arm EXIT $?" >> "$SP/arm-$arm.log"
done
echo ALL-ARMS-DONE
