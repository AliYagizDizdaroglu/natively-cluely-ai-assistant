const fs=require('fs');
const r=JSON.parse(fs.readFileSync('C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/bundle-1/bench/runs/b1c1.json','utf8'));
const k=Object.keys(r);console.log(k.length);console.log(JSON.stringify(r[k[0]],null,1).slice(0,1800));
console.log(JSON.stringify(r.RH03,null,1).slice(0,2500));
const p=require('C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-10-11T18-43-32-b1-final/interview60.prompts.json');
const s=p.RH03.system; const i=s.indexOf('[CUES FIRST]');
const j=s.indexOf('[ANSWER THE QUESTION');
// print SPOKEN region: find "words" length rule start
const a=s.lastIndexOf('\n\n[',j-1); console.log('=====REGION'); console.log(s.slice(Math.max(0,j-3500),j));
const crypto=require('crypto');
