#!/bin/bash
# full suites one after another, only after the audio test; <wt> list
cd "$(dirname "$0")"; until grep -q END raw/sJ-wide3-1b.out 2>/dev/null; do sleep 10; done
for w in "$@"; do cd /c/Users/sotka/natively-wt/$w; echo "== $w $(git rev-parse --short HEAD)"; NATIVELY_RUNS_DIR="C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5/electron/test/golden/interview60.runs" npx vitest run --minWorkers=1 --maxWorkers=6 2>&1 | grep -E "×|FAIL|Tests |Test Files |Errors" | sort -u | cut -c1-220 | tail -25; done; date +%H:%M
