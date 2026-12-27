// Earlier Qwen start on recorded hedge rounds. No text read or printed. First-token times from "won by"; Qwen's from its own logged legs.
import fs from 'node:fs';import path from 'node:path';
const R=process.argv[2];const files=[];for(const d of fs.readdirSync(R)){if(d<'2026-12-09')continue;const f=path.join(R,d,'natively_debug.log');if(fs.existsSync(f))files.push([d,f]);}
const q=(a,p)=>{a=[...a].sort((x,y)=>x-y);return a.length?a[Math.min(a.length-1,Math.floor(a.length*p))]:NaN};
const runs=[],legs=[];
for(const [d,f] of files){const S=[];let cur=null;for(const l of fs.readFileSync(f,'utf8').split('\n')){if(!l.includes('[LLMHelper]'))continue;const at=Date.parse(l.slice(0,24));let m;
 if(/verbal hedge: front=/.test(l)){cur={at,err:0,back:/back=qwen/.test(l)};S.push(cur);}
 else if(cur&&(m=l.match(/won by (\S+) at (\d+)ms/))){cur.by=m[1];cur.ms=+m[2];}
 else if(cur&&/failed before its first token/.test(l)){cur.err++;}
 if((m=l.match(/qwen leg: first token at \d+ms \(leg (\d+)ms\)/)))legs.push(+m[1]);}
 const G=S.filter(x=>x.ms);if(G.length>=40)runs.push({d,S:G});}
console.log('runs',runs.length,'answers',runs.reduce((n,r)=>n+r.S.length,0),'| Qwen legs',legs.length,'p50/p90',q(legs,.5),q(legs,.9));
for(const r of runs){const g=r.S.filter(x=>!/qwen/.test(x.by)).map(x=>x.ms);r.med=q(g,.5);r.err=r.S.reduce((n,x)=>n+x.err,0);r.over=g.filter(x=>x>4300).length/g.length;console.log(r.d.padEnd(34),'n',r.S.length,'Gemini p50/p90',r.med,q(g,.9),'errors',r.err,'won by qwen',r.S.filter(x=>/qwen/.test(x.by)).length);}
let seed=7;const rnd=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;
const slow=(S,i,k,thr)=>{const p=S.slice(Math.max(0,i-k),i);if(p.length<k)return false;return q(p.map(x=>x.ms),.5)>thr||p.some(x=>x.err)};
const P={'now 6 s':()=>6000,'fixed 3.5 s':()=>3500,'fixed 3 s':()=>3000,'fixed 2.5 s':()=>2500,
'random 25% at 2.5':()=>rnd()<.25?2500:6000,'slow(3>3.5 s)->2.5':(S,i)=>slow(S,i,3,3500)?2500:6000};
const groups={'all':()=>true,'normal runs':r=>r.med<=4000&&r.err<10,'slow runs':r=>!(r.med<=4000&&r.err<10)};
for(const [g,f] of Object.entries(groups)){const X=runs.filter(f);console.log('\n'+g,'runs',X.length);for(const [n,p] of Object.entries(P)){const t=[];let w=0,N=0;const W={'3.1':0,'3.5':0};for(let k=0;k<100;k++)for(const r of X)r.S.forEach((x,i)=>{if(/qwen/.test(x.by))return;const z=p(r.S,i)+legs[Math.floor(rnd()*legs.length)];N++;if(z<x.ms){w++;W[/3.1/.test(x.by)?'3.1':'3.5']++;}t.push(Math.min(z,x.ms));});if(N)console.log(n.padEnd(26),'first token p50',q(t,.5),'p90',q(t,.9),'p95',q(t,.95),'over 4.3 s',Math.round(100*t.filter(x=>x>4300).length/N)+'%','Qwen writes',Math.round(100*w/N)+'%','= from 3.5-lite',Math.round(100*W['3.5']/N)+'%, from 3.1-lite',Math.round(100*W['3.1']/N)+'%');}}
