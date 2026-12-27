// Attribute each graded answer by the item whose speech it followed (played before the dispatch; dispatch before the next item's own end), list mismatches with the export, and write a blind regrade file for them. Ids and numbers only.
import fs from 'node:fs'; import path from 'node:path'; import { questionForGrader } from 'file:///C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.judge.mjs';
const W=process.argv[2],D={'38':W+'/2026-12-23T00-45-40-stress-38','4l':W+'/2026-12-23T01-42-02-stress-4l'},J=JSON.parse(fs.readFileSync('../map.json','utf8')),M=new Map((Array.isArray(J)?J:J.items).map(i=>[i.id,i])),items=[],key2={};let rubric,model;
for(const r of ['38','4l']){const T=JSON.parse(fs.readFileSync(D[r]+'/interview60.timeline.json','utf8')).items,x=JSON.parse(fs.readFileSync(D[r]+'/interview60.judge.pairs.json','utf8'));rubric=x.rubric;model=x.model;let n=0;
 for(const p of x.items){const t=Date.parse(p.dispatchedAt);const it=T.filter(i=>i.playedAt+500<=t).at(-1);if(it.id===p.id)continue;const e=it.playedAt+it.clipSecs*1000,own=T.find(i=>i.id===p.id);const oe=own.playedAt+own.clipSecs*1000;
  console.log(r,p.key,'->',it.id,M.get(it.id).route,'since its end',((t-e)/1000).toFixed(1),'s; since exported item end',((t-oe)/1000).toFixed(1),'s');if(M.get(p.id).route!=='IGNORE')continue;n++;
  const k=`R${(items.length*7+3)%10}${items.length}`;key2[k]={run:r,id:it.id,old:p.key};const {dispatchedAt,source,...rest}=p;items.push({...rest,key:k,id:k,level:it.level??null,topic:it.topic??null,question:questionForGrader(it,T)});}
 console.log(r,'regrade',n);}
items.sort((a,b)=>a.key<b.key?-1:1);fs.writeFileSync('pairs/P3.json',JSON.stringify({model,rubric,items},null,1));fs.writeFileSync('key2.json',JSON.stringify(key2));
