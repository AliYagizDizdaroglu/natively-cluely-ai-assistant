#!/bin/sh
# usage: build.sh <commit>   freezes that commit into src-<commit>/ and bundles app-<commit>.bundle.cjs
set -e
cd "$(dirname "$0")"
C=$1
mkdir -p "src-$C"
git -C C:/Users/sotka/natively-wt/early-lookup archive "$C" electron package.json tsconfig.json | tar -x -C "src-$C"
sed "s#C:/Users/sotka/natively-wt/early-lookup/#./src-$C/#" entry.ts > "entry-$C.ts"
"C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/node_modules/.bin/esbuild" "entry-$C.ts" --bundle --platform=node --format=cjs --outfile="app-$C.bundle.cjs" --external:@deepgram/sdk --external:@google/genai --external:ws --external:electron
