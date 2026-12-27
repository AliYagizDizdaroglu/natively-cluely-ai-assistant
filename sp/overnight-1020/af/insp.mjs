import fs from 'node:fs';
const R='C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-10-13T03-23-31-b1-final-r2/';
const p=JSON.parse(fs.readFileSync(R+'interview60.prompts.json','utf8'));
const ids=Object.keys(p);console.log(ids.length,ids.join(','));
console.log(Object.keys(p[ids[0]]));
const phrase='3-5 spoken sentences. Cover the what, how, and why.';
const cnt=(s,x)=>s.split(x).length-1;
const c={};for(const i of ids){const k=cnt(p[i].system,phrase);c[k]=(c[k]||0)+1}
console.log('phrase counts',JSON.stringify(c));
