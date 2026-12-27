#!/bin/bash
# stamp.sh "text": ledger line with the real clock
echo "$(date +%H:%M) $*" >> "$(dirname "$0")/LEDGER.md"
