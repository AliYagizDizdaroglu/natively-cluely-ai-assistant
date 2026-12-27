// section C and F: ms from true speech end to each stop signal. ids/numbers only
import fs from 'node:fs';const [d,sec]=process.argv.slice(2);const J=JSON.parse(fs.readFileSync('map.json','utf8')),M=new Map((Array.isArray(J)?J:J.items).map(i=>[i.id,i])),T=JSON.parse(fs.readFileSync(d+'/interview60.timeline.json','utf8'));
const its=T.items.map(i=>({id:i.id,s:i.playedAt,e:i.playedAt+Math.round((i.clipSecs??0)*1000)}));const E=[];
for(const l of fs.readFileSync(d+'/natively_debug.log','utf8').split('\n')){const t=Date.parse(l.slice(0,24));let m;
if(/deepgram utterance-end/.test(l))E.push([t,'UE']);
if(m=/transcript flags is_final=true speech_final=(\w+) from_finalize=(\w+)/.exec(l))E.push([t,m[1]==='true'?'SF':m[2]==='true'?'FZ':'F']);
if(m=/\[Router\] dispatch turn=\d+ at=(\d+) q_at=(\d+) q_src=(\w+)/.exec(l)){E.push([+m[2],'Q'+m[3]]);E.push([+m[1],'DISP']);}
if(/\[LiveRouter\] turnComplete/.test(l))E.push([t,'LIVE']);}
its.forEach((i,k)=>{if(M.get(i.id)?.section!==sec)return;const n=its[k+1]?.s??i.e+9e3;console.log(i.id,'gap',n-i.e,E.filter(([t])=>t>i.e-1200&&t<n).sort((a,b)=>a[0]-b[0]).map(([t,k])=>k+(t-i.e)).join(' '));});
