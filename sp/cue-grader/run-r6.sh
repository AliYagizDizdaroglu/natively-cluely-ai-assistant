#!/bin/bash
# r6 cue-content grading: 4 pinned Opus graders (in-app g1/g2, Haiku g1/g2), 2 at a time, then the scorer.
cd "C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/cue-grader" || exit 9
L(){ node launch-grader-cue.mjs "$1" --model-id claude-opus-5-5 > "run-r6.$1.out.txt" 2>&1; echo "$(date +%H:%M:%S) $1 exit $?"; tail -2 "run-r6.$1.out.txt" | cut -c1-240; }
L b1r6-inapp.g1 & L b1r6-haiku.g1 & wait
L b1r6-inapp.g2 & L b1r6-haiku.g2 & wait
node score-cue.mjs --real > run-r6.score.out.txt 2>&1; echo "score exit $?"
echo ALL CUE GRADERS DONE
