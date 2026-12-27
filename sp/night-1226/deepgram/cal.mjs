// Numbers only. At each voice stop of our own detector (= the "finalize sent" line): did Deepgram send anything / any words?
import fs from 'fs';const D='C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5/electron/test/golden/interview60.runs/';
const pc=(a,p)=>a.length?[...a].sort((x,y)=>x-y)[Math.min(a.length-1,Math.floor(p*a.length))]:NaN;
const KILL=process.argv[2]?Number(process.argv[2]):null; // calibration: drop every Deepgram event after this many minutes
const G=[1000,2000,3000,5000];const tot={stops:0};const all={any:[]};
for(const r of fs.readdirSync(D).filter(x=>/^2026/.test(x))){const L=fs.readFileSync(D+r+'/natively_debug.log','utf8').split('\n');
 let ev=[];for(const l of L){const m=/^(\S+Z) \[\w+\] (.*)$/.exec(l);if(!m)continue;const t=Date.parse(m[1]),x=m[2];
  if(x.startsWith('[DeepgramStreaming] finalize sent'))ev.push({t,k:'stop'});
  else if(x.startsWith('[DeepgramStreaming] Transcript event')){const e=x.includes('text="(empty)"')||/text=""/.test(x);ev.push({t,k:e?'empty':'words'});}
  else if(x.startsWith('[Main] turn: deepgram speech-started')||x.startsWith('[Main] turn: deepgram utterance-end'))ev.push({t,k:'dgvad'});
  else if(x.startsWith('[LiveCaption]'))ev.push({t,k:'cap'});
  else if(x.startsWith('[DeepgramStreaming] Closed'))ev.push({t,k:'close'});}
 if(KILL!==null){const cut=ev[0].t+KILL*60000;ev=ev.filter(e=>e.t<cut||!['empty','words','dgvad'].includes(e.k));}
 const st=ev.filter(e=>e.k==='stop');if(!st.length){console.log(r,'no stops');continue;}
 const any=ev.filter(e=>['empty','words'].includes(e.k)).map(e=>e.t),w=ev.filter(e=>e.k==='words').map(e=>e.t),cap=ev.filter(e=>e.k==='cap').map(e=>e.t);
 const o={};let first={};
 for(const g of G)for(const [n,src] of [['any',any],['words',w]]){let run=0,mx=0,miss=0;for(let i=0;i<st.length;i++){const lo=i?st[i-1].t+ (i&&n==='words'?g:0):0,lo2=i?st[i-1].t:0,hi=st[i].t+g;const hit=src.some(t=>t>lo2&&t<=hi);if(hit)run=0;else{run++;miss++;if(run===2&&first[n+g]===undefined)first[n+g]=st[i].t;}mx=Math.max(mx,run);}o[n+g]=miss+'/'+mx;}
 const nx=st.map(s=>any.find(t=>t>s.t)).map((t,i)=>t?t-st[i].t:Infinity);
 console.log(r.slice(11),'stops',st.length,'closes',ev.filter(e=>e.k==='close').length,'miss/maxrun',JSON.stringify(o),'next msg after stop p50',pc(nx,.5),'p99',pc(nx,.99),'max',Math.max(...nx));}
