#!/bin/bash
# Re-run the Haiku reader with the corrected (same-question) Haiku grades; print the QUALITY lines and the wrong ids.
G="C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/bundle-1/flight/grade"
O="C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/bundle-1/flight/grade-r6"
V="$O/verdicts"
RUN='C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\electron\test\golden\interview60.runs\2026-11-04T12-59-46-b1-final'
cd "$G" || exit 9
node haiku-read-b1.mjs --run "$RUN" --shadow 'C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\electron\test\golden\interview60.runs\b1-flight.haiku-shadow.jsonl' \
  --out "$O/haiku-q" --verdicts "$V/verdicts.haiku55-shadow-q.json" --pairs "$RUN\\interview60.judge.pairs.haiku55-shadow-q.json" \
  --inapp-g1 "$V/verdicts.inapp.g1.json" --inapp-g2 "$V/verdicts.inapp.g2.json" > "$O/haiku-read-r6.q.out.txt" 2>&1
echo "reader exit $?"
grep "^QUALITY" "$O/haiku-read-r6.q.out.txt" | cut -c1-260
node -e 'const v=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));for(const[k,x]of Object.entries(v))if(x.correctness===0||x.on_topic===0)console.log("wrong",k,String(x.reason).slice(0,200))' "$V/verdicts.haiku55-shadow-q.json"
