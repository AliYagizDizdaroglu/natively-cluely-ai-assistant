// node kinds.mjs. More noise kinds x candidate floors. Ids/numbers only. Speech = 12 stress60 clips with 8 s gaps.
import fs from 'node:fs';const N='../night-1223/';
const rd=f=>{const w=fs.readFileSync(f),r=w.readUInt32LE(24),d=w.indexOf('data',12,'ascii');const b=w.subarray(d+8,Math.min(w.length,d+8+w.readUInt32LE(d+4)));return{r,x:Int16Array.from({length:b.length>>1},(_,i)=>b.readInt16LE(i*2))};};
const lev=(x,r)=>{const n=r*.02|0,o=[];for(let k=0;(k+1)*n<=x.length;k++){let s=0;for(let i=0;i<n;i++)s+=x[k*n+i]**2;const q=Math.sqrt(s/n);o.push(q?20*Math.log10(q/32768):-100);}return o;};
class Ring{constructor(n){this.n=n;this.q=[];this.s=[];}lo(x){let l=0,h=this.s.length;while(l<h){const m=l+h>>1;this.s[m]<x?l=m+1:h=m;}return l;}add(v){this.q.push(v);this.s.splice(this.lo(v),0,v);if(this.q.length>this.n)this.s.splice(this.lo(this.q.shift()),1);}p(f){return this.s.length?this.s[Math.floor(f*this.s.length)]:-100;}}
const pct=(a,p)=>[...a].sort((m,n)=>m-n)[Math.floor(p*a.length)]??-100;
// candidate c: th=max(old+10, f(all)+m, -45); w=window s, p=percentile, warm = min seconds before use
export function run(L,c){const h=new Ring(1500),a=new Ring((c?.w??1)*50);let sp=false,last=-1e9;const tr=[];L.forEach((v,k)=>{const t=(k+1)*20;let th=Math.max(h.p(.15)+10,-45);if(c&&a.q.length>=(c.warm??c.w)*50)th=Math.max(th,a.p(c.p)+c.m);const loud=v>=th;if(!loud)h.add(v);if(c)a.add(v);if(loud){last=t;if(!sp){sp=true;tr.push([t,1]);}}else if(sp&&t-last>=250){sp=false;tr.push([last,0]);}});return tr;}
const C={OLD:null,'5s2% m10':{w:5,p:.02,m:10},'5s2% m12':{w:5,p:.02,m:12},'5s2% m14':{w:5,p:.02,m:14},'5s2% m10 warm2':{w:5,p:.02,m:10,warm:2},'5s5% m10':{w:5,p:.05,m:10},'4s2% m12':{w:4,p:.02,m:12}};
const J=JSON.parse(fs.readFileSync(N+'map.json','utf8')),its=Array.isArray(J)?J:J.items;const cl=its.filter(i=>i.section==='A'||i.section==='F').slice(0,12).map(i=>rd(N+`clips/${i.id}.wav`)),r=cl[0].r;
const bab=its.filter(i=>i.section==='B').slice(0,9).map(i=>rd(N+`clips/${i.id}.wav`).x);
const speechRms=Math.sqrt(cl[0].x.reduce((s,v)=>s+v*v,0)/cl[0].x.length);
let sd=11;const rnd=()=>((sd=(sd*1103515245+12345)%2147483648)/2147483648)*2-1;
const total=cl.reduce((s,c)=>s+c.x.length+r*8,0);
const gen={hiss:()=>{let p=0;return()=>p=.95*p+rnd();},
 'rise/fall slow 20s':()=>{let p=0;return k=>(p=.95*p+rnd())*10**(9*Math.sin(2*Math.PI*k/(r*20))/20);},
 'uneven 3.7s':()=>{let p=0;return k=>(p=.95*p+rnd())*10**(6*Math.sin(2*Math.PI*k/(r*3.7))/20);},
 'fan switch on/off':()=>{let p=0;return k=>(p=.95*p+rnd())*(Math.floor(k/(r*17))%2?1:.05);},
 'babble 9 voices':()=>k=>bab.reduce((s,b,i)=>s+b[(k+i*r*1.7|0)%b.length],0),
 'one far voice':()=>k=>bab[0][k%bab[0].length],
 'music-like':()=>k=>{const t=k/r,n=Math.floor(t*2),f=[220,277,330,392,440,330,294,247][n%8],e=Math.exp(-3*(t*2-n));return Math.sin(2*Math.PI*f*t)*(.3+e)+.5*Math.sin(Math.PI*f*t)+(n%2?0:3*e*Math.sin(2*Math.PI*60*t));},
 'keyboard':()=>{let p=0;return k=>{const c=k%(r*.17|0);return (c<r*.012?rnd()*8:0)+(p=.95*p+rnd())*.05;};}};
const tot={};
for(const [nm,g] of Object.entries(gen))for(const snr of [20,12]){sd=11;const f=g();const nz=new Float32Array(total);let e=0;for(let k=0;k<total;k++){nz[k]=f(k);e+=nz[k]**2;}const gain=speechRms/10**(snr/20)/Math.sqrt(e/total);const out=new Int16Array(total),ends=[];let pos=0;for(const c of cl){const n=c.x.length+r*8;for(let k=0;k<n;k++)out[pos+k]=Math.max(-32768,Math.min(32767,(c.x[k]??0)+nz[pos+k]*gain));ends.push([(pos+c.x.length)/r*1000,(pos+n)/r*1000,pos/r*1000]);pos+=n;}
 const L=lev(out,r);const base=run(lev(Int16Array.from(cl.flatMap(c=>[...c.x,...new Int16Array(r*8)])),r),null);let line='';for(const [k,c] of Object.entries(C)){const tr=run(L,c);let stuck=0,fl=0,cut=0,miss=0;const d=[];for(const [e,nx,s] of ends){const o=tr.filter(([t,v])=>!v&&t>s&&t<=e+1500).at(-1),on=tr.filter(([t,v])=>v&&t<=e+1500).at(-1);if(!o||(on&&on[0]>o[0]))stuck++;else d.push(o[0]-e);fl+=tr.filter(([t,v])=>v&&t>e+300&&t<nx).length;const I=x=>x.filter(([t,v])=>!v&&t>s&&t<e-700).length;cut+=Math.max(0,I(tr)-I(base));if(!tr.some(([t,v])=>v&&t>s-3000&&t<e))miss++;}
  const T=tot[k]??=[0,0,0];T[0]+=stuck;T[1]+=fl;T[2]+=cut;line+=`  ${k}: stuck ${stuck} false ${fl} extraStops ${cut} end ${d.length?Math.round(pct(d,.5)):'-'}\n`;}
 console.log(`${nm} ${snr}dB under\n${line}`);}
console.log('TOTAL of',Object.keys(gen).length*2*12);for(const [k,v] of Object.entries(tot))console.log(' ',k.padEnd(16),'stuck',v[0],'false starts',v[1],'extra stops in speech',v[2]);
// clean check: long clips and pause-free speech
const dir='C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/scenario50-tts-local/';const f=fs.readdirSync(dir).filter(x=>x.endsWith('.wav')).map(x=>[x,fs.statSync(dir+x).size]).sort((a,b)=>b[1]-a[1]).slice(0,25);const R={};
for(const [x] of f){const {r,x:p}=rd(dir+x),lv=lev(p,r);const L=[...Array(50).fill(-100),...lv,...Array(100).fill(-100)],o=run(L,null).join();const D=lv.filter(v=>v>-40),S=[...Array(50).fill(-100),...D,...D,...D,...Array(100).fill(-100)];for(const [k,c] of Object.entries(C)){R[k]??=[0,0];R[k][0]+=run(L,c).join()!==o;R[k][1]+=run(S,c).filter(([,v])=>!v).length-1;}}
console.log('25 long clips: changed / false stops pause-free');for(const [k,v] of Object.entries(R))console.log(' ',k,v.join(' / '));
