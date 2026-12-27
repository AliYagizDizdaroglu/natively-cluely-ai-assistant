import { createInterviewerTurn } from './src/electron/services/interviewerTurn';
import { createSpotter } from './src/electron/services/spotter';
type Utt = { i:number; q:boolean; rule:boolean; groqYes:boolean; ear:'question'|'no'|null; earDelay:number; start:number; stop:number; words:boolean; finalLag:number; r31:number|null; text:string; midFinal:boolean };
function rng(seed:number){ let a=seed>>>0; return ()=>{ a=(a+0x6D2B79F5)|0; let t=Math.imul(a^(a>>>15),1|a); t=(t+Math.imul(t^(t>>>7),61|t))^t; return ((t^(t>>>14))>>>0)/4294967296; }; }
const W='kafka cluster vector latency schema tenant budget rollout sharding replica embedding ranking pipeline gateway storage quorum backlog feature airflow lambda'.split(' ');
export interface Opt { earWrong:number; earMiss:number; groqDead:number; late:number; cuts:boolean; noise:boolean; candidate:number }
export function world(seed:number,o:Opt){
  const r=rng(seed); const u:Utt[]=[]; let t=1000; const n=12;
  for(let i=0;i<n;i++){
    const words = r()>(o.noise?0.15:0);
    const q = words && r()<0.55; const dur= words? 700+r()*5000 : 80+r()*600;
    const gapKind=r(); const gap = gapKind<0.3? 300+r()*1500 : gapKind<0.6? 1500+r()*3500 : 5000+r()*15000;
    const start=t+gap, stop=start+dur; t=stop;
    const wrong=r()<o.earWrong, miss=r()<o.earMiss;
    const ear = !words? (r()<0.1?'no':null) : miss? null : (q!==wrong?'question':'no');
    const ws=Array.from({length:7},()=>W[Math.floor(r()*W.length)]+i);
    u.push({i,q,rule:q? r()<0.7 : false,groqYes:q,ear,earDelay: r()<o.late? 1820+r()*1500 : 990+r()*830,start,stop,words,finalLag:300+r()*740,r31:q&&r()<0.6? 1500+r()*6000:null,text:ws.join(' ')+(q?(r()<0.8?'?':''):(r()<0.85?'.':'')),midFinal:dur>3500&&r()<0.5});
  }
  const sess:{at:number;why:'swap'|'promoted'|'closed'|'up'}[]=[{at:0,why:'up'}];
  if(o.cuts) for(let k=0;k<3;k++){ const at=2000+r()*t; const w=r(); if(w<0.4) sess.push({at,why:'swap'}); else if(w<0.7) sess.push({at,why:'promoted'}); else {sess.push({at,why:'closed'});sess.push({at:at+600+r()*8000,why:'up'});} }
  // stuck VAD noise: hide some stops
  const hold=new Set<number>(); if(o.noise) for(const x of u) if(r()<0.1) hold.add(x.i);
  const groqLag=u.map(()=>300+r()*2900), groqDead=r()<o.groqDead?0:Infinity, cand=u.map(()=>r()<o.candidate? 200+r()*4000:null), interim=u.map(()=>400+r()*900);
  return {u,sess,hold,groqLag,groqDead,cand,interim,end:t+45000,r};
}
export function run(w:ReturnType<typeof world>, v:1|2, trace?:(s:string)=>void, resetAt?:number){
  let now=0; let seq=0; let dead=false;
  const q:{at:number;s:number;fn:()=>void;off?:boolean}[]=[]; const at=(t:number,fn:()=>void)=>{const h={at:Math.max(t,now),s:seq++,fn} as any;q.push(h);return h;};
  const m=createInterviewerTurn(undefined,undefined,{revive:true,seal:true,rescue:true});
  let seen:number|null=null, timer:any=null; const T=new Map<number,number[]>(); const src=new Map<number,Set<string>>();
  const answered=new Map<number,number>(); const dispatches:{turn:number;utts:number[];at:number;kind:string}[]=[]; const problems:string[]=[]; const logs:string[]=[];
  const asks:{turn:number|null;at:number;why:string}[]=[]; const calls=new Map<string,number>(); const usage=new Map<string,{turn:number|null;used:string;why:string}>();
  const closed:{turn:number;reason:string}[]=[]; const earBy=new Map<number,string>();
  const note=(id:number|null,s:string)=>{ if(id===null)return; (src.get(id)??src.set(id,new Set()).get(id)!).add(s); };
  let after=0; const guard=()=>{ if(dead) after++; };
  const sp= v===2? createSpotter({ now:()=>now, setTimer:(fn,ms)=>at(now+ms,fn), clearTimer:(h:any)=>{h.off=true;}, markSpotted:(id,a)=>{guard();return m.markSpotted(id,a);},
    onMarked:(id,by)=>{guard();sync();note(id,by);tick();},
    askGroq:(text)=>{guard(); const s=m.snapshot(); asks.push({turn:s.id,at:now,why:s.dispatched?'dispatched':!s.open?'closed':'ok'});
      if(now>=w.groqDead) return Promise.resolve(null) as any; const yes=w.u.some(x=>x.groqYes&&text.includes(x.text)); const lag=w.groqLag[asks.length%12];
      return {then:(ok:any)=>{ at(now+lag,()=>ok({detected:yes,question:yes?'a b c d':'',intent:'verbal',confidence:0.9})); }} as any; },
    noEasyAnswer:()=>guard(), reopen:()=>guard(), log:(l)=>{ guard(); logs.push(`${Math.round(now)} ${l}`); trace?.(`${Math.round(now)} ${l}`);
      const c=/call=(\w+) id=1:(\S+) turn=(\S+) .*used=(\S+) why=(\S+)/.exec(l); if(c) usage.set(c[2],{turn:c[3]==='-'?null:+c[3],used:c[4],why:c[5]}); } }) : null;
  const sync=()=>{ const id=m.snapshot().id; if(id===seen)return; const p=seen; seen=id; trace?.(`${Math.round(now)} turn ${p} -> ${id}`); sp?.turnIs(p,id,now); };
  const tick=()=>{ if(dead)return; if(timer)timer.off=true; timer=null; sync();
    for(let g=0;g<8;g++){ const d=m.tick(now); if(d.kind==='idle'||d.kind==='hold')break; const id=m.snapshot().id;
      if(d.kind==='classify'){ const utts=[...(T.get(d.turn)??[])]; const groq=v===1&&now<w.groqDead; const yes=utts.some(i=>groq?w.u[i].groqYes:w.u[i].rule);
        at(now+(groq?w.groqLag[(d.turn)%12]*0.35:1),()=>{ if(dead)return; const cur=m.snapshot().id===d.turn; const o=m.detected('whisper',now,yes?'question':'not-a-question',d.turn,d.finals,d.live); if(yes&&cur){note(d.turn,'rule');sp?.marked(d.turn,'rule',now);} if(o&&o.outcome==='declined') sp?.ruleNo(o.turn,now); tick(); }); }
      else if(d.kind==='dispatch'||d.kind==='supersede'){ const utts=[...new Set(T.get(id!)??[])]; dispatches.push({turn:id!,utts,at:now,kind:d.kind}); trace?.(`${Math.round(now)} ${d.kind} turn=${id} utts=${utts}`); for(const i of utts) answered.set(i,answered.get(i)??id!);
        sp?.joinsTurn(id!); sp?.dispatched(id!,now); m.answerDue(id!,now); m.answered(id!,now); sp?.answered(id!,now); }
      else { closed.push({turn:seen!,reason:(d as any).reason}); trace?.(`${Math.round(now)} close turn=${seen} ${(d as any).reason}`); const p=seen; seen=null; sp?.turnIs(p,null,now); } }
    const nx=m.nextTimerAt(now); if(nx!==null){ if(timer)timer.off=true; timer=at(Math.max(now,nx),tick);} };
  for(const e of w.sess) at(e.at,()=>dead||sp?.session({gen:1,at:now,why:e.why}));
  const upAt=(t:number)=>{ let up=false; for(const e of [...w.sess].sort((a,b)=>a.at-b.at)) if(e.at<=t) up=e.why!=='closed'; return up; };
  let speaking=false;
  for(const x of w.u){
    const vad=(a:boolean,st:number,arr:number)=>at(arr,()=>{ if(dead||speaking===a)return; speaking=a; trace?.(`${Math.round(now)} voice ${a} at=${Math.round(st)} utt=${x.i}`); sp?.voice(a,st); m.speech(a,st); tick(); });
    vad(true,x.start,x.start+20); const next=w.u[x.i+1]; if(!w.hold.has(x.i) && !(next&&next.start-x.stop<250)) vad(false,x.stop,x.stop+250);
    else if(w.hold.has(x.i)) vad(false,x.stop+9000,x.stop+9250);
    if(x.words){ for(let t=x.start+w.interim[x.i];t<x.stop;t+=w.interim[x.i]) at(t,()=>{if(dead)return;m.interim(); sp?.words(now);});
      const fin=(text:string,when:number)=>at(when,()=>{ if(dead)return; const res=m.final(text,now); if(res==='joined'){ sync(); const id=m.snapshot().id!; (T.get(id)??T.set(id,[]).get(id)!).push(x.i); trace?.(`${Math.round(now)} final utt=${x.i} q=${x.q} rule=${x.rule} turn=${id}`); sp?.final(id,text,now);} tick(); });
      if(x.midFinal) fin('well then so',(x.start+x.stop)/2); fin(x.text,x.stop+x.finalLag);
      // chip path: 0.8 s after the final, on that final alone
      at(x.stop+x.finalLag+500,()=>{ if(dead||answered.has(x.i))return; const groq=v===1&&now<w.groqDead; if(!(groq?x.groqYes:x.rule))return; m.detected('whisper',now,undefined,undefined,undefined,undefined,x.text); sync(); const id=m.snapshot().id; note(id,'chip'); if(id!==null) sp?.marked(id,'rule',now); tick(); });
      if(x.r31!==null) at(x.stop+x.r31,()=>{ if(dead||answered.has(x.i))return; if(sp) sp.report31('match',now); m.liveClaim(x.text,now); m.detected('live',now,undefined,undefined,undefined,undefined,x.text); sync(); const id=m.snapshot().id; note(id,'3.1'); if(id!==null) sp?.marked(id,'3.1',now); tick(); }); }
    if(x.ear&&sp){ const t=x.stop+x.earDelay; const heard=!w.sess.some(e=>e.at>x.start&&e.at<=t)&&upAt(x.start); if(heard) at(t,()=>{ if(dead)return; earBy.set(x.i,x.ear!); trace?.(`${Math.round(now)} ear ${x.ear} utt=${x.i}`); sp.spot({gen:1,id:'c'+x.i,kind:x.ear!,at:now}); }); }
    const c=w.cand[x.i]; if(c!==null&&(!next||x.stop+c<next.start)) at(x.stop+c,()=>{ if(dead)return; trace?.(`${Math.round(now)} candidate`); m.candidateSpoke(now); tick(); });
  }
  if(resetAt!==undefined) at(resetAt,()=>{ sp?.reset(); m.reset(); dead=true; });
  let steps=0; while(q.length){ let b=0; for(let i=1;i<q.length;i++) if(q[i].at<q[b].at||(q[i].at===q[b].at&&q[i].s<q[b].s)) b=i; const h=q.splice(b,1)[0]; if(h.off)continue; if(h.at>w.end)break; now=h.at; h.fn(); if(++steps>20000){problems.push('runaway');break;} }
  return {T,src,answered,dispatches,asks,usage,logs,problems,closed,earBy,after,live:q.filter(h=>!h.off).length};
}
