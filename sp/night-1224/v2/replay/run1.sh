#!/bin/sh
# Bundles run1.ts (old source in ./old, unpacked by `git archive 48dc636c electron/services electron/audio electron/llm`) and runs it.
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
WT="C:/Users/sotka/natively-wt/llama-b"
OUT="$(mktemp -d)/run1.cjs"
"$WT/node_modules/.bin/esbuild" "$HERE/run1.ts" --bundle --platform=node --alias:@wt="$WT/electron" --log-level=warning --outfile="$OUT"
NATIVELY_RUNS_DIR="${NATIVELY_RUNS_DIR:-C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5/electron/test/golden/interview60.runs}" node "$OUT"
