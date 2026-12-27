// Offline: replays stress60.wav through (OLD) a faithful copy of energyVad.ts logic and candidates whose floor also sees loud frames.
// Calibration: OLD must show clean sections ending ~-550 ms and section C stuck on, as in the 12-23 flights. Ids/numbers only.
import fs from 'node:fs';
const N='../night-1223/';const w=fs.readFileSync(N+'stress60.wav');const rate=w.readUInt32LE(24),di=w.indexOf('data',12,'ascii'),pcm=w.subarray(di+8,di+8+w.readUInt32LE(di+4));
const fs_=rate*.02,nf=Math.floor(pcm.length/2/fs_),lv=new Float64Array(nf);
for(let k=0;k<nf;k++){let s=0;for(let i=0;i<fs_;i++){const v=pcm.readInt16LE((k*fs_+i)*2);s+=v*v;}const r=Math.sqrt(s/fs_);lv[k]=r?20*Math.log10(r/32768):-100;}
class Ring{constructor(n){this.n=n;this.q=[];this.s=[];}add(v){const lo=(a,x)=>{let l=0,h=a.length;while(l<h){const m=l+h>>1;a[m]<x?l=m+1:h=m;}return l;};this.q.push(v);this.s.splice(lo(this.s,v),0,v);if(this.q.length>this.n){const o=this.q.shift();this.s.splice(lo(this.s,o),1);}}p(f){return this.s.length?this.s[Math.floor(f*this.s.length)]:-100;}}
function run(c){const h=new Ring(1500),a=c?new Ring(c.win*50):null;let sp=false,last=-1e9,maxTh=-99;const tr=[],on=new Uint8Array(nf);
 for(let k=0;k<nf;k++){const t=(k+1)*20;let fl=h.p(.15);if(c&&a.q.length>=c.win*50)fl=Math.max(fl,a.p(c.p));const th=Math.max(fl+(c?.m??10),-45);const loud=lv[k]>=th;if(!loud)h.add(lv[k]);if(a)a.add(lv[k]);
  if(loud){last=t;if(!sp){sp=true;tr.push([t,1]);}}else if(sp&&t-last>=250){sp=false;tr.push([last,0]);}on[k]=sp;}
 return{tr,on};}
const J=JSON.parse(fs.readFileSync(N+'map.json','utf8')),its=Array.isArray(J)?J:J.items;
const q=(v,p)=>{v=[...v].sort((a,b)=>a-b);return v[Math.min(v.length-1,Math.floor(p*v.length))];};
const mk=its.map((i,k)=>{const s=i.startSec*1000,nx=its[k+1]?its[k+1].startSec*1000:nf*20;return{id:i.id,sec:i.section,s,e:nx-i.gapMs,nx};});
{const c=mk.filter(i=>i.sec==='C'),lev=c.flatMap(i=>[...lv.subarray(Math.ceil((i.e+2000)/20),Math.floor((i.nx-1000)/20))]);const sl=c.map(i=>q([...lv.subarray(i.s/20|0,i.e/20|0)],.7));console.log('noise dBFS p5/p50/p95',[.05,.5,.95].map(p=>q(lev,p).toFixed(1)).join(' '),'| speech+noise p70 min/med',Math.min(...sl).toFixed(1),q(sl,.5).toFixed(1));}
const old=run(null);
const same=(a,b)=>{const A=a.filter(([t])=>1),S=new Set(b.map(x=>x.join()));return A.filter(x=>!S.has(x.join())).length;};
const clean=t=>{const i=mk.filter(i=>i.s<=t).at(-1);return i&&i.sec!=='C'&&!(i===mk[mk.findIndex(m=>m.sec==='D')]);};
for(const [name,c] of [['OLD',null],...[[3,.02],[5,.02],[5,.05],[8,.05],[10,.05],[10,.1],[15,.1]].flatMap(([win,p])=>[10,6].map(m=>[`win${win}s p${p} m${m}`,{win,p,m}]))]){
 const r=c?run(c):old,out={};for(const i of mk){const offs=r.tr.filter(([t,v])=>!v&&t>i.s&&t<i.nx),ons=r.tr.filter(([t,v])=>v&&t>=i.s-100&&t<i.nx);
  // last off within 3 s of the true end; else missing
  const o=offs.filter(([t])=>t<=i.e+3000).at(-1);const O=out[i.sec]??=(out[i.sec]={d:[],miss:0,n:0,late:0,noOn:0});O.n++;const stillOn=r.on[Math.min(nf-1,(i.e+1500)/20|0)];if(!o||stillOn)O.miss++;else O.d.push(o[0]-i.e);if(!ons.some(([t])=>t<i.e))O.noOn++;O.late+=ons.filter(([t])=>t>i.e+300).length;}
 console.log('\n'+name);console.log('  C  n',out.C.n,'stuck/missing',out.C.miss,'no-on',out.C.noOn,'end delta p10/50/90',out.C.d.length?[.1,.5,.9].map(p=>Math.round(q(out.C.d,p))).join('/'):'-','false ons after end',out.C.late);
 const cl=Object.entries(out).filter(([k])=>k!=='C');console.log('  clean n',cl.reduce((a,[,v])=>a+v.n,0),'missing',cl.reduce((a,[,v])=>a+v.miss,0),'delta p50',Math.round(q(cl.flatMap(([,v])=>v.d),.5)),'transitions changed vs OLD',same(r.tr.filter(x=>clean(x[0])),old.tr),'of',old.tr.filter(x=>clean(x[0])).length,'lost',same(old.tr.filter(x=>clean(x[0])),r.tr));}
