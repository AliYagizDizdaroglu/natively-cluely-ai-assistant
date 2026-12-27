// node check-rec.mjs <label>: what the archived folders of a rec-run hold. Ids, counts, numbers only (never text).
import fs from 'node:fs';import path from 'node:path';import zlib from 'node:zlib';
const O=path.join(import.meta.dirname,'out',process.argv[2]),F=JSON.parse(fs.readFileSync(O+'/facts.json')),ROOT=path.join(process.env.LOCALAPPDATA,'natively','interviews');
const pcm=f=>{const b=fs.readFileSync(f),o=b.indexOf('data',12,'ascii')+8;return{r:b.readUInt32LE(24),c:b.readUInt16LE(22),d:b.subarray(o)}},env=(p,a,b,h=.01)=>{const n=Math.round(p.r*h),e=[];for(let t=a;t<b;t+=h){const s=Math.round(t*p.r);let x=0;for(let i=0;i<n;i++){const q=(s+i)*p.c*2;if(q>=0&&q+2<=p.d.length)x+=p.d.readInt16LE(q)**2;}e.push(Math.log10(1+Math.sqrt(x/n)));}return e;};
const corr=(a0,b0)=>{const N=Math.min(a0.length,b0.length),a=a0.slice(0,N),b=b0.slice(0,N);const m=x=>x.reduce((p,q)=>p+q,0)/x.length,A=m(a),B=m(b);let s=0,x=0,y=0;for(let i=0;i<a.length;i++){s+=(a[i]-A)*(b[i]-B);x+=(a[i]-A)**2;y+=(b[i]-B)**2;}return x&&y?s/Math.sqrt(x*y):0;};
F.newDirs=F.newDirs.filter(d=>fs.existsSync(path.join(ROOT,d,'interview.json')));
F.newDirs.forEach((d,k)=>{const D=path.join(ROOT,d),m=JSON.parse(fs.readFileSync(D+'/manifest.json')),j=JSON.parse(fs.readFileSync(D+'/interview.json')),P=F.plays[k],L=fs.readFileSync(D+'/logs/natively_debug.log','utf8').split('\n'),md=fs.readFileSync(D+'/interview.md','utf8');
 const pr=zlib.gunzipSync(fs.readFileSync(D+'/prompts.jsonl.gz')).toString().split('\n').filter(Boolean).map(JSON.parse);
 console.log(`== M${k+1} closed=${m.recordingClosed} by=${m.archivedBy} transcripts=${j.transcripts.length} answers=${j.interactions.length} prompts=${pr.length} failures=${m.failures.length}`);
 const src=pcm(path.join(O,P.name)),w=pcm(D+'/audio/interviewer.wav');const base=(P.at-m.startTimeMs)/1000,sec=w.d.length/2/w.r;
 for(const [id,off] of P.items){const e=base+off,a=env(src,off,off+2);let best=[-1,0];for(let l=-1;l<=2;l+=.02){const c=corr(a,env(w,e+l,e+l+2).slice(0,a.length));if(c>best[0])best=[c,l];}console.log(`  ${id} expected at ${e.toFixed(1)} s: match ${best[0].toFixed(2)} lag ${best[1].toFixed(2)} s${e+2>sec?' (after the file ends)':''}`);}
 const cnt=re=>L.filter(l=>re.test(l)).length;const turns=[...new Set(L.map(l=>/\[Router\] dispatch turn=(\d+)/.exec(l)?.[1]).filter(Boolean))];
 console.log(`  wav interviewer ${m.tracks.interviewer?.wavSec}s real ${m.tracks.interviewer?.realSec} | me ${m.tracks.me?.wavSec}s real ${m.tracks.me?.realSec}`);
 console.log(`  dispatched turns ${turns.length}; shown live ${cnt(/shown=live/)} pipeline ${cnt(/shown=pipeline/)}; answer ends completed ${cnt(/answer end .*kind=completed/)} other ${cnt(/answer end .*kind=(?!completed)/)}; supersedes ${cnt(/dispatch: supersede/)}`);
 console.log(`  replaced/cut text saved ${cnt(/\[Answer\] partial/)}; hidden router text saved ${cnt(/\[RouterHidden\]/)}; RouterAnswer kinds ${JSON.stringify(L.reduce((o,l)=>{const x=/\[RouterAnswer\] kind=(\w+)/.exec(l);if(x)o[x[1]]=(o[x[1]]??0)+1;return o;},{}))}`);
 console.log(`  timeline marks shown/hidden: ${/shown|hidden/i.test(md.split('\n').filter(l=>/ANSWER|ASSISTANT/.test(l)).join('\n'))}; prompt fields ${[...new Set(pr.flatMap(Object.keys))].join(',')}; models ${JSON.stringify(pr.reduce((o,p)=>(o[p.model??'?']=(o[p.model??'?']??0)+1,o),{}))}`);
 console.log(`  setup in manifest: ${Object.keys(m).filter(x=>/env|setup|switch|model|stt|device/i.test(x)).join(',')||'none'}; replay tool ok: see archiveReplay`);
});
