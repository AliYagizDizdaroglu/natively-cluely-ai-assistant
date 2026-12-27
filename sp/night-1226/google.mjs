// time from asking the model to the first word, per flight, from the hedge lines only (excludes the lookup). ms.
import fs from 'node:fs';const q=(a,p)=>a.length?a.sort((x,y)=>x-y)[Math.min(a.length-1,Math.floor(p*a.length))]:'-';
for(const d of process.argv.slice(2)){let front=null;const w={},T=JSON.parse(fs.readFileSync(d+'/interview60.timeline.json')).items,t0=T[0].playedAt;for(const l of fs.readFileSync(d+'/natively_debug.log','utf8').split('\n')){const t=Date.parse(l.slice(0,24));if(!(t>t0))continue;if(/verbal hedge: front=/.test(l))front=t;const m=/answer source: (\S+) \((\w+)\)/.exec(l);if(m&&front){(w[m[1]]??=[]).push(t-front);front=null;}}
console.log(d.slice(-8),Object.entries(w).map(([k,a])=>`${k} n${a.length} p50 ${q(a,.5)} p90 ${q(a,.9)}`).join(' | '));}
