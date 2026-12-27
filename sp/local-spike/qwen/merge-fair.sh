#!/bin/bash
# Merge the four fair arms' pinned Opus verdicts, then undo the merge's side effect on MAIN passes (INDEX restored, regenerated record removed).
L="C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/local-spike"; R="$L/run/2026-11-02T17-46-22-b1-final"
J="C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.judge.mjs"
P="C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/passes"
G="C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/bundle-1/flight/grade-r4/INDEX.at-8e82d225.md"
for a in qwen38-q3-fair qwen38-q3-fair-restate qwen38-iq4-fair qwen38-iq4-fair-restate; do
  grep -o '"is_error":[a-z]*' "$L/grading/$a.result.json"
  node "$J" "$R" --answers "$R/interview60.answers.$a.json" --verdicts "$R/interview60.judge.verdicts.$a.json" --model claude-opus-5-5 2>&1 | grep -c "written .*judge"
done
cp "$G" "$P/INDEX.md"; rm -f "$P/2026-11-02T17-46-22-b1-final.md"; cmp "$G" "$P/INDEX.md" && echo "passes restored"
node "$L/same-ids.cjs" "$R/interview60.judge.qwen38-q3-fair.json" "$R/interview60.judge.qwen38-q3-fair-restate.json" "$R/interview60.judge.qwen38-iq4-fair.json" "$R/interview60.judge.qwen38-iq4-fair-restate.json" "C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/bundle-1/flight/grade-r4/verdicts/verdicts.captured-high.json" "$R/interview60.judge.qwen38-27b-q3kxl-off.json" "$R/interview60.judge.qwen38-27b-iq4xs-off.json"
for a in qwen38-q3-fair qwen38-q3-fair-restate qwen38-iq4-fair qwen38-iq4-fair-restate; do
  node -e 'const j=require(process.argv[1]);const w=Object.values(j.items).filter(i=>i.verdict==="wrong").map(i=>i.id);console.log(process.argv[2],"wrong:",w.join(",")||"-")' "$R/interview60.judge.$a.json" "$a"
done
