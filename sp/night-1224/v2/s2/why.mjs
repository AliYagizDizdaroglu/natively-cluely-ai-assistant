import fs from 'node:fs';const C='./credited/';const R=['2026-12-25T01-41-33-g1-v1','2026-12-25T04-06-33-v2f2-v2','2026-12-25T15-48-31-g1p1-v1','2026-12-25T14-51-45-v2p1-v2'];
const n=s=>(s??'').toLowerCase().match(/[a-z0-9']+/g)??[];const rec=(q,h)=>{const H=new Set(n(h)),Q=n(q);return Math.round(100*Q.filter(w=>H.has(w)).length/Q.length)};
const P=R.map(r=>new Map(JSON.parse(fs.readFileSync(C+r+'/interview60.judge.pairs.json')).items.map(i=>[i.key,i])));
const L=R.map(r=>JSON.parse(fs.readFileSync('C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5/electron/test/golden/interview60.runs/'+r+'/interview60.answers.router-live.json')));
const med=a=>{a=[...a].sort((x,y)=>x-y);return a[a.length>>1]};
R.forEach((r,k)=>console.log(r.slice(20).padEnd(8),'4 Live answers',L[k].length,'words median',med(L[k].map(x=>x.words)),'p90',[...L[k].map(x=>x.words)].sort((a,b)=>a-b)[Math.floor(L[k].length*.9)],'| all answers words median',med([...P[k].values()].map(i=>n(i.answer).length))));
const both=L[2].filter(a=>L[3].some(b=>b.id===a.id));console.log('tonight, same item 4 Live words V2-V1 median',med(both.map(a=>L[3].find(b=>b.id===a.id).words-a.words)));
console.log('id   % of the question\'s words the app used (g1 v2f2 g1p1 v2p1) | answer words');
for(const id of ['A09','A12','A15','B11','B12','B13','B17','C02','C07','C10','C14','D01','D06','D07','D08','E05','E07','E14','F03','F11','F12'])console.log(id,P.map(m=>{const i=m.get(id);return i?String(rec(i.question,i.heard)).padStart(4):'   -'}).join(''),'|',P.map(m=>{const i=m.get(id);return i?String(n(i.answer).length).padStart(4):'   -'}).join(''));
