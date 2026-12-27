// For each declined turn in the V1-style flights: did 4 Live call a tool for that speech, and was the clip a real question? ids/counts/times only.
import fs from 'node:fs';import path from 'node:path';const R=process.argv[2];
for(const d of fs.readdirSync(R).filter(d=>d>='2026-12-24')){const lf=path.join(R,d,'natively_debug.log'),tf=path.join(R,d,'interview60.timeline.json');if(!fs.existsSync(lf)||!fs.existsSync(tf))continue;
 const T=JSON.parse(fs.readFileSync(tf)).items.filter(x=>x.playedAt).sort((a,b)=>a.playedAt-b.playedAt);const at=t=>{let r=null;for(const x of T){if(x.playedAt<=t)r=x;else break;}return r;};
 const L=fs.readFileSync(lf,'utf8').split('\n').map(l=>{const m=/^(\S+Z) \[\w+\] (.*)$/.exec(l);return m&&{t:Date.parse(m[1]),s:m[2]};}).filter(Boolean);
 let emb=0,embErr=0;const out=[];L.forEach((x,i)=>{if(/embed call reason/.test(x.s))emb++;if(/embed/i.test(x.s)&&/429|quota|RESOURCE_EXHAUSTED/i.test(x.s))embErr++;
  if(!/turn: declined /.test(x.s))return;const it=at(x.t);const nx=T.find(y=>y.playedAt>x.t);const end=Math.min(x.t+20000,nx?nx.playedAt:1e18);let route='-',ans=false,rt=null,fin='-';for(let j=i;j<L.length&&L[j].t<end;j++){const s=L[j].s;let m;if((m=s.match(/\[Router\] turn=\S+ route=(\S+) reason=(\S+)/))&&route==='-'){route=m[1]+'/'+m[2];rt=L[j].t-x.t;}if(/dispatch: answer /.test(s))ans=true;if((m=s.match(/gate=\d+ .*finished=(\w+)/)))fin=m[1];}
  out.push(`${it?.id}${it?.kind?'('+it.kind+')':''} +${((x.t-(it?.playedAt??x.t))/1000).toFixed(1)}s 4Live=${route}${rt!=null?'@+'+rt:''} finished=${fin} ${ans?'ANSWERED':'dropped'}`);});
 console.log(`== ${d} | declined ${out.length} | embed calls ${emb}, quota errors ${embErr}`);for(const o of out)console.log('  '+o);}
