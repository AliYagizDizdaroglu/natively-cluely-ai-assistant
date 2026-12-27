#!/bin/bash
# Qwen r6 answer grades vs in-app (g1, g2), Haiku (same-question regrade) and captured 3.5-lite on Qwen's 43 ids; wrong ids; memory check.
V="C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/bundle-1/flight/grade-r6/verdicts"
node "C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/local-spike/same-ids.cjs" "$V/verdicts.qwen38-q3-fair-r6-q.json" "$V/verdicts.inapp.g1.json" "$V/verdicts.inapp.g2.json" "$V/verdicts.haiku55-shadow-q.json" "$V/verdicts.captured-high.json"
node -e 'const v=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));for(const[k,x]of Object.entries(v))if(x.correctness===0||x.on_topic===0)console.log("qwen wrong",k,String(x.reason).slice(0,160))' "$V/verdicts.qwen38-q3-fair-r6-q.json"
node "C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/followup-turn/R/check-grader-memory.mjs" a=session:f98ced88-1cb1-4852-b3db-6c11a2e869df b=session:0fb0c315-411d-44fb-9b79-885ca1f6a695 c=session:4b2fbbb0-bd6b-4219-8517-02d13af96342 2>&1 | tail -1
