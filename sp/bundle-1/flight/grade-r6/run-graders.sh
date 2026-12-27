#!/bin/bash
# r6: the five gating/bare graders, at most 2 at once (launch-grader-b1.mjs, pinned claude-opus-5-5), then a memory check of every session.
G="C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/bundle-1/flight/grade"
RUN='C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\electron\test\golden\interview60.runs\2026-11-04T12-59-46-b1-final'
OUT="C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/bundle-1/flight/grade-r6"
cd "$G" || exit 9
launch() { node launch-grader-b1.mjs "$1" --label b1-final-r6 --run-dir "$RUN" --model-id claude-opus-5-5 > "$OUT/console.$1.txt" 2>&1; echo "$(date +%H:%M:%S) $1 exit $?"; }
launch inapp.g1 & launch inapp.g2 & wait
launch high & launch low & wait
launch captured-high
grep -ho "session [0-9a-f-]\{36\}" "$OUT"/console.*.txt | awk '{print "s"NR"=session:"$2}' | xargs node "C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/followup-turn/R/check-grader-memory.mjs" > "$OUT/check-grader-memory.out.txt" 2>&1
tail -1 "$OUT/check-grader-memory.out.txt"
echo ALL GRADERS DONE
