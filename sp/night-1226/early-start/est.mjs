// Early model start, net of the lookup it must wait for. Per flight: decisions, same-text hits, what else would change the prompt, net gain, sent/wasted requests; plus the turn-end alternative. Counts and ms only.
import fs from 'node:fs';const B='C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5/electron/test/golden/interview60.runs/';
const n=s=>s.toLowerCase().replace(/[^a-z0-9 ]/g,'').replace(/\s+/g,' ').trim();const q=(a,p)=>a.length?Math.round([...a].sort((x,y)=>x-y)[Math.min(a.length-1,Math.floor(a.length*p))]):'-';
for(const r of ['2026-12-25T01-41-33-g1-v1','2026-12-25T15-48-31-g1p1-v1','2026-12-25T04-06-33-v2f2-v2','2026-12-25T14-51-45-v2p1-v2']){
const T=JSON.parse(fs.readFileSync(B+r+'/interview60.timeline.json')).items,s=T[0].playedAt,e=T.at(-1).playedAt+30000;
let buf=[],spec=null,D=[],cur=null,live=0,starts=[],lastEnd=0,lastUser=0,fin=0,adv=0,stop=0;const route={},firsts=[];let embAll=[];const lite35=[],lite31=[];
for(const l of fs.readFileSync(B+r+'/natively_debug.log','utf8').split('\n')){const t=Date.parse(l.slice(0,24));if(!(t>=s&&t<=e))continue;let m;
if(m=l.match(/Transcript event — isFinal=true, text="(.*)"\s*$/)){if(!m[1].trim())continue;fin=t;buf.push(m[1]);const x=buf.join(' ');if(spec)spec.stale=t;spec=null;if(/\?\s*$/.test(x)&&x.split(/\s+/).length>=4){spec={x:n(x),t};starts.push(spec);}}
else if(/segment-final speaker=user/.test(l))lastUser=t;
else if(/\[IntelligenceEngine\] answer end/.test(l))lastEnd=t;
else if(m=l.match(/\[Main\] turn: gate=\d+ finals=\d+ live=(\d+)/))live=+m[1];
else if(/\[Spot\] advice .*status=finished/.test(l)||/\[Spot\] call=question/.test(l)){if(cur&&!cur.advAfter&&t-cur.t<8000)cur.advAfter=t-cur.t;if(!adv||adv<fin)adv=t;}
else if(m=l.match(/\[Main\] dispatch: (?:answer|extend|supersede) .*question="(.*)"\s*$/)){const d=n(m[1]);cur={t,hit:!!spec&&spec.x===d,had:!!spec,sp:spec,lead:t-fin,live,endBetween:spec&&lastEnd>spec.t,userBetween:spec&&lastUser>spec.t,emb:null,intent:null,adv:adv>fin?t-adv:null,noAdv:!(adv>fin)};if(spec){spec.stale??=Infinity;if(cur.hit)spec.used=1;else spec.stale=t;}D.push(cur);buf=[];spec=null;adv=0;live=0;}
else if(/\[Main\] turn: declined/.test(l)){buf=[];if(spec){spec.stale=t;spec=null;}}
else if(/embed call reason=getEmbedding/.test(l)&&cur&&!cur.et)cur.et=t;
else if((m=l.match(/intent override (?:coding )?→ (\w+)/))&&cur)cur.intent=m[1];
else if(/answer queue: wait/.test(l)&&cur)cur.wait=1;
else if(/screen reference: captured/.test(l)&&cur)cur.shot=1;
else if(/verbal hedge: front=/.test(l)&&cur){if(cur.et&&!cur.emb){cur.emb=t-cur.et;embAll.push(cur.emb);}cur.req=1;lite35.push(t);}
else if(/verbal hedge: back started/.test(l))lite31.push(t);
else if((m=l.match(/\[Router\] dispatch turn=(\d+)/))&&cur)cur.id=m[1];
else if((m=l.match(/\[Router\] turn=(\d+) route=(\S+) .*shown=(\S+)/))){const c=D.find(d=>d.id===m[1]);if(c&&!c.shown&&m[3]!=='-'){c.shown=m[3];route[m[3]]=(route[m[3]]??0)+1;}}
else if((m=l.match(/verbal hedge: won by (\S+) at (\d+)ms/))&&cur)cur.won=+m[2];}
const med=q(embAll,.5),h=D.filter(d=>d.hit),clean=h.filter(d=>!d.live&&d.intent!=='behavioral'&&!d.wait&&!d.shot&&!d.endBetween&&!d.userBetween);
const net=clean.map(d=>Math.max(0,d.lead-(d.emb??med))),pipe=clean.filter(d=>d.shown==='pipeline'),netp=pipe.map(d=>Math.max(0,d.lead-(d.emb??med)));
const sent=starts.filter(x=>x.stale===Infinity||x.stale-x.t>med||x.used),wasted=sent.filter(x=>!x.used);
console.log('\n'+r.slice(20),'decisions',D.length,'| same text',h.length,'| after the other prompt checks',clean.length,'(live',h.filter(d=>d.live).length,'behav',h.filter(d=>d.intent==='behavioral').length,'queued',h.filter(d=>d.wait).length,'shot',h.filter(d=>d.shot).length,'answer ended between',h.filter(d=>d.endBetween).length,'candidate spoke',h.filter(d=>d.userBetween).length+')','| shown',JSON.stringify(route),'clean AND pipeline-shown',pipe.length);
console.log(' embed ms p50/p90',med,q(embAll,.9),'| lead p10/50/90',q(h.map(d=>d.lead),.1),q(h.map(d=>d.lead),.5),q(h.map(d=>d.lead),.9),'| NET gain on clean p10/50/90',q(net,.1),q(net,.5),q(net,.9),'mean over all decisions',Math.round(net.reduce((a,b)=>a+b,0)/D.length),'| pipeline-shown only p50/p90',q(netp,.5),q(netp,.9));
console.log(' early starts',starts.length,'still wanted after the lookup',sent.length,'wasted',wasted.length,'| 3.5 front',lite35.length,'3.1/qwen back',lite31.length,'hours',((e-s)/36e5).toFixed(2));
console.log(' winner first token after the request, pipeline-shown p50/p90',q(D.filter(d=>d.shown==='pipeline'&&d.won).map(d=>d.won),.5),q(D.filter(d=>d.shown==='pipeline'&&d.won).map(d=>d.won),.9),'n',D.filter(d=>d.shown==='pipeline').length,'| of them same text',D.filter(d=>d.shown==='pipeline'&&d.hit).length,'| mean net gain over all pipeline-shown',Math.round(netp.reduce((x,y)=>x+y,0)/D.filter(d=>d.shown==='pipeline').length));
const a=D.filter(d=>d.adv!==null).map(d=>d.adv);console.log(' 4 Live said finished/question BEFORE the decision',a.length,'of',D.length,'by ms p50/p90',q(a,.5),q(a,.9),'| after it, n',D.filter(d=>d.advAfter).length,'p50',q(D.filter(d=>d.advAfter).map(d=>d.advAfter),.5),'| possible gain mean over all',Math.round(a.reduce((x,y)=>x+y,0)/D.length));}
