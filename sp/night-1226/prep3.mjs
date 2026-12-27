// per flight: for each turn whose model request went out: words final -> dispatch, dispatch -> model request (verbal hedge line), embed share, request -> first token. ms p50/p90
import fs from 'node:fs';const B='C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5/electron/test/golden/interview60.runs/';const q=(a,p)=>a.length?Math.round(a.sort((x,y)=>x-y)[Math.min(a.length-1,Math.floor(a.length*p))]):'-';
for(const r of ['2026-12-25T01-41-33-g1-v1','2026-12-25T15-48-31-g1p1-v1','2026-12-25T04-06-33-v2f2-v2','2026-12-25T14-51-45-v2p1-v2','2026-12-26T08-56-49-w1-v2','2026-12-26T09-52-53-o1-v1']){const T=JSON.parse(fs.readFileSync(B+r+'/interview60.timeline.json')).items,s=T[0].playedAt,e=T.at(-1).playedAt+30000;let fin=null,disp=null,emb=null,embEnd=null,req=null;const W=[],P=[],E=[],F=[],how={};
for(const l of fs.readFileSync(B+r+'/natively_debug.log','utf8').split('\n')){const t=Date.parse(l.slice(0,24));if(!(t>=s&&t<=e))continue;
if(/Engine-timing\] segment-final speaker=interviewer/.test(l))fin=t;
else if(/\[Main\] dispatch: (answer|extend|supersede)/.test(l)){disp=t;emb=null;if(fin)W.push(t-fin);}
else if(/embed call reason=getEmbedding/.test(l)&&disp&&!emb)emb=t;
else if(/verbal hedge: front=/.test(l)&&disp){req=t;P.push(t-disp);E.push(emb?t-emb:0);disp=null;}
else if(/first token (\d+)ms/i.test(l)&&req){F.push(+l.match(/first token (\d+)ms/i)[1]);req=null;}
if(/embed/i.test(l)){const k=l.replace(/^\S+ /,'').replace(/\d+/g,'N').replace(/"[^"]*"/g,'""').slice(0,90);how[k]=(how[k]??0)+1;}}
console.log(r.slice(20).padEnd(8),'words final->decision',q(W,.5),q(W,.9),'| decision->model asked n',P.length,q(P,.5),q(P,.9),'| of it lookup',q(E,.5),q(E,.9),'| logged first token',q(F,.5),q(F,.9));if(process.argv[2])console.log(how);}
