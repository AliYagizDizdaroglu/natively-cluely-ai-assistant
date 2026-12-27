import fs from 'node:fs';import path from 'node:path';const R=process.argv[2];const norm=s=>(s.toLowerCase().match(/[a-z0-9']+/g)??[]);
const un=s=>{try{return JSON.parse(s)}catch{return s.replace(/^"/,'')}};
for(const d of fs.readdirSync(R)){const lf=path.join(R,d,'natively_debug.log'),tf=path.join(R,d,'interview60.timeline.json');if(!fs.existsSync(tf))continue;
 const T=JSON.parse(fs.readFileSync(tf)).items.filter(x=>x.playedAt).sort((a,b)=>a.playedAt-b.playedAt);
 const L=fs.readFileSync(lf,'utf8').split('\n');const tm=l=>Date.parse(l.slice(0,24));
 L.forEach((l,i)=>{if(!/dispatch: drop source=live anchor=.* verdict=fragment /.test(l))return;const t=tm(l);let it;for(const x of T)if(x.playedAt<=t)it=x;
  const q=un(l.slice(l.indexOf(' question=')+10).trim());
  let verdict='?',live,said,router=[],ev=[];let j=i-1;
  for(;j>=0&&t-tm(L[j])<20000;j--){const s=L[j];if(!s.trim()||isNaN(tm(s)))continue;let m;
   if(verdict==='?'&&(m=s.match(/dispatch: mark source=live .* verdict=(\w+)/)))verdict=m[1];
   if(!live&&(m=s.match(/Live question replaced by transcript: live=("(?:[^"\\]|\\.)*"?) said=("(?:[^"\\]|\\.)*"?)/))){live=un(m[1]);said=un(m[2]);}
   const rel=((tm(s)-t)/1000).toFixed(1);
   if(/\[Router\] turn=\S+ route=/.test(s)){ev.unshift(rel+' R '+s.match(/turn=(\S+) route=(\S+) reason=(\S+)/).slice(1).join('/')+' words='+(s.match(/live_words=(\d+)/)?.[1]));}
   else if(/speech-started/.test(s))ev.unshift(rel+' onset');
   else if(/turn: declined/.test(s))ev.unshift(rel+' declined '+s.match(/finals=\d+ turn=\d+/)[0]);
   else if(/turn: close/.test(s))ev.unshift(rel+' close '+s.split('reason=')[1].trim());
   else if(/isFinal=true/.test(s))ev.unshift(rel+' final');
   else if(/\] Live question \(/.test(s))ev.unshift(rel+' live3.1');
   else if(/turn: gate=/.test(s))ev.unshift(rel+' '+s.split('turn: ')[1]);
  }
  const w=it?norm(it.q):[];const frac=s=>s?norm(s).filter(x=>w.includes(x)).length+'/'+norm(s).length:'-';
  console.log(`${d.slice(0,10)}${d.slice(20)} ${it?.id} at=${l.slice(11,19)} itemWords=${w.length} dt=${((t-it.playedAt)/1000).toFixed(1)} clip=${it.clipSecs} verdict=${verdict} qWords=${norm(q).length} qInItem=${frac(q)} liveInItem=${frac(live)} saidInItem=${frac(said)} saidWords=${said?norm(said).length:'-'} q==live=${live!=null&&norm(live).join()===norm(q).join()} q==said=${said!=null&&norm(said).join()===norm(q).join()}`);
  console.log('     '+ev.filter(e=>parseFloat(e)>-14).join(' | '));
 });}
console.log('--- turn-11 text');
for(const d of fs.readdirSync(R)){const lf=path.join(R,d,'natively_debug.log'),tf=path.join(R,d,'interview60.timeline.json');if(!fs.existsSync(tf))continue;
 const T=JSON.parse(fs.readFileSync(tf)).items.filter(x=>x.playedAt).sort((a,b)=>a.playedAt-b.playedAt);const A=T.findIndex(x=>x.id==='A10');if(A<0)continue;const it=T[A];const end=T[A+1]?.playedAt??it.playedAt+20000;
 const w=norm(it.q),prev=norm(T[A-1].q);const st=s=>{const n=norm(s);return `words=${n.length} chars=${s.length} inA10=${n.filter(x=>w.includes(x)).length} inPrev=${n.filter(x=>prev.includes(x)).length}`};
 const out=[];for(const l of fs.readFileSync(lf,'utf8').split('\n')){const t=Date.parse(l.slice(0,24));if(t<it.playedAt||t>end)continue;let m;
  if((m=l.match(/turn: classify finals=(\d+) question=(.*)$/)))out.push(`classify ${st(un(m[2].trim()))}`);
  if((m=l.match(/replaced by transcript: live=.* said=(.*)$/)))out.push(`said ${st(un(m[1].trim()))}`);
  if(/turn: declined/.test(l))out.push('declined');if(/dispatch: drop .*verdict=fragment/.test(l))out.push('DROP');if(/dispatch: answer /.test(l))out.push('ANSWER');
  if((m=l.match(/\[Router\] turn=\S+ route=(\S+) reason=(\S+)/)))out.push(`router ${m[1]}/${m[2]}`);}
 console.log(d.slice(5,10),d.slice(20),out.join(' | '));}
console.log('--- shape');
const lev=(a,b)=>{const p=[...Array(b.length+1).keys()];for(let i=1;i<=a.length;i++){let q=p[0];p[0]=i;for(let j=1;j<=b.length;j++){const r=p[j];p[j]=Math.min(r+1,p[j-1]+1,q+(a[i-1]===b[j-1]?0:1));q=r;}}return p[b.length];};
{const d='2026-12-26T09-52-53-o1-v1';const it=JSON.parse(fs.readFileSync(path.join(R,d,'interview60.timeline.json'))).items.find(x=>x.id==='A10');const L=fs.readFileSync(path.join(R,d,'natively_debug.log'),'utf8').split('\n');
for(const l of L){const t=Date.parse(l.slice(0,24));if(t<it.playedAt||t>it.playedAt+20000)continue;const m=l.match(/said=(.*)$/);if(m){const s=un(m[1].trim());const a=norm(s).join(''),b=norm(it.q).join('');console.log('said lens',norm(s).map(x=>x.length).join(','),'item lens',norm(it.q).map(x=>x.length).join(','),'charDist',lev(a,b),'of',a.length,b.length)}}}
console.log('--- router evidence');
for(const d of fs.readdirSync(R)){const lf=path.join(R,d,'natively_debug.log');if(!fs.existsSync(lf))continue;const L=fs.readFileSync(lf,'utf8').split('\n');const tm=l=>Date.parse(l.slice(0,24));
 const models=new Set();for(const l of L){const m=l.match(/\[Router\] session connect model=(\S+)/);if(m)models.add(m[1]);}
 L.forEach((l,i)=>{if(!/dispatch: drop source=live anchor=.* verdict=fragment /.test(l))return;const t=tm(l);const ev=[];let gate=null,stage='mark';
  for(let j=i-1;j>=0&&t-tm(L[j])<20000;j--){const s=L[j];let m;if(gate===null&&(m=s.match(/turn: gate=(\d+)/))&&t-tm(s)<50){gate=+m[1];stage='dispatch';}
   if(/spoke in tool mode|tool call cancelled/.test(s))ev.unshift(((tm(s)-t)/1000).toFixed(1)+' '+s.split('[Router] ')[1].trim());}
  for(let j=Math.max(0,i-600);j<Math.min(L.length,i+1500);j++){const s=L[j],dt=(tm(s)-t)/1000;let m;if(dt<-20||dt>20)continue;if((m=s.match(/\[Router\] turn=(\S+) route=(\S+) reason=(\S+)/)))ev.push(dt.toFixed(1)+' '+m.slice(1).join('/'));}
  console.log(d.slice(5,10),d.slice(20),l.slice(11,19),'models='+[...models],'stage='+stage,'gate='+gate,'|',ev.join(' | '));});}
