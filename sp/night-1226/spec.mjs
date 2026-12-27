// speculative start: at every interviewer final whose turn text (finals since the last decision) ends in "?" (or 4+ words), would the decided text be the same? counts + time gained. No text printed.
import fs from 'node:fs';const B='C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5/electron/test/golden/interview60.runs/';const n=s=>s.toLowerCase().replace(/[^a-z0-9 ]/g,'').replace(/\s+/g,' ').trim();const q=(a,p)=>a.length?Math.round(a.sort((x,y)=>x-y)[Math.floor(a.length*p)]):'-';
for(const r of ['2026-12-25T01-41-33-g1-v1','2026-12-25T15-48-31-g1p1-v1','2026-12-25T04-06-33-v2f2-v2','2026-12-25T14-51-45-v2p1-v2']){const T=JSON.parse(fs.readFileSync(B+r+'/interview60.timeline.json')).items,s=T[0].playedAt,e=T.at(-1).playedAt+30000;
let buf=[],spec=null,starts=0,hit=0,miss=0,none=0,stale=0;const gain=[];
for(const l of fs.readFileSync(B+r+'/natively_debug.log','utf8').split('\n')){const t=Date.parse(l.slice(0,24));if(!(t>=s&&t<=e))continue;let m;
if(m=l.match(/Transcript event — isFinal=true, text="(.*)"\s*$/)){if(!m[1].trim())continue;buf.push(m[1]);const x=buf.join(' ');if(/\?\s*$/.test(x)&&x.split(/\s+/).length>=4){if(spec)stale++;spec={x:n(x),t};starts++;}}
else if(m=l.match(/\[Main\] dispatch: (?:answer|extend|supersede) .*question="(.*)"\s*$/)){const d=n(m[1]);if(!spec)none++;else if(spec.x===d){hit++;gain.push(t-spec.t);}else miss++;buf=[];spec=null;}
else if(/\[Main\] turn: declined/.test(l)){buf=[];if(spec){stale++;spec=null;}}}
console.log(r.slice(20).padEnd(8),'decisions',hit+miss+none,'same text',hit,'different',miss,'no early text',none,'| early starts',starts,'wasted',starts-hit,'| head start ms',q(gain,.1),q(gain,.5),q(gain,.9));}
