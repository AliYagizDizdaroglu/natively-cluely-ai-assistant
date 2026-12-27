#!/bin/sh
# Runs the repo's replay test with the broken spotter: every run-2 flight and run 3 MUST fail.
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
WT="C:/Users/sotka/natively-wt/llama-b"
# Vite loads only from under its root: the mutant lives in an untracked folder of the worktree for this run, then goes.
MUT="$WT/.t10-mutant"
mkdir -p "$MUT"
trap 'rm -rf "$MUT"' EXIT
python -I "$HERE/break-gate.py" "$WT/electron/services/spotter.ts" "$MUT/spotter.ts"
cd "$WT"
REPLAY_SPOTTER="$MUT/spotter.ts" \
NATIVELY_RUNS_DIR="${NATIVELY_RUNS_DIR:-C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5/electron/test/golden/interview60.runs}" \
npx vitest run electron/services/spotter.logReplay.test.ts --maxWorkers=1 --minWorkers=1
