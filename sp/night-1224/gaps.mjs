// Qwen4 legs across recorded app logs: first-token times and tok/s (from done lines). numbers only
import fs from 'node:fs';import path from 'node:path';const files=[];const walk=(d,n=0)=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory()&&n<5)walk(p,n+1);else if(/debug\.log|natively_debug.*\.log$/.test(e.name))files.push(p);}};
for(const d of ['q4d-1222','night-1223','n5-1216','n6-1217','q4-1214','n4-1215'])try{walk(d)}catch{}
const f=[];let dl=0;for(const p of files){const t=fs.readFileSync(p,'utf8');for(const m of t.matchAll(/qwen leg: first token at \d+ms \(leg (\d+)ms\)/g))f.push(+m[1]);dl+=(t.match(/qwen leg: aborted reason=deadline/g)??[]).length;}
f.sort((a,b)=>a-b);const q=p=>f[Math.min(f.length-1,Math.floor(p*f.length))];console.log('logs',files.length,'legs',f.length,'first token p50/p90/p99/max',q(.5),q(.9),q(.99),f.at(-1),'deadline misses',dl);
