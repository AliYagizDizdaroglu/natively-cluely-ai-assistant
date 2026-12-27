#!/bin/bash
# Qwen r6: answer grader (same-question pairs) + the two cue graders, then the cue scorer and a memory check.
O="C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/bundle-1/flight/grade-r6"
C="C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/cue-grader"
mv "$O/grading/qwen38-q3-fair-r6-q-a1" "$O/grading/qwen38-q3-fair-r6-q-a1.failed-auth2" 2>/dev/null
mv "$O/grading/qwen38-q3-fair-r6-q.result.json" "$O/grading/qwen38-q3-fair-r6-q.result.failed-auth2.json" 2>/dev/null
bash "$O/grade-qwen-q.sh" &
( cd "$C" && node launch-grader-cue.mjs b1r6-qwen.g1 --model-id claude-opus-5-5 --attempt 2 > run-r6.b1r6-qwen.g1.out.txt 2>&1; echo "cue g1 exit $?"; tail -2 run-r6.b1r6-qwen.g1.out.txt | cut -c1-240 ) &
wait
( cd "$C" && node launch-grader-cue.mjs b1r6-qwen.g2 --model-id claude-opus-5-5 --attempt 2 > run-r6.b1r6-qwen.g2.out.txt 2>&1; echo "cue g2 exit $?"; tail -2 run-r6.b1r6-qwen.g2.out.txt | cut -c1-240 )
( cd "$C" && node score-cue.mjs --real > run-r6q.score.out.txt 2>&1; echo "score exit $?" )
echo ALL QWEN GRADING DONE
