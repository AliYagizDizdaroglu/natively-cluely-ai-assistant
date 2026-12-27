#!/bin/sh
# usage: run.sh <commit> <calib|faults|noise|connect>   (build.sh <commit> first); outputs in out-<commit>/
cd "$(dirname "$0")"
M="C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant"
mkdir -p "out-$1"
ELECTRON_RUN_AS_NODE=1 NODE_PATH="$M/node_modules" "$M/node_modules/electron/dist/electron.exe" probe.cjs "$2" "$1"
