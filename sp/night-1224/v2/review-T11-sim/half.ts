// Lean replay: noise holds the detector (or quiet), Deepgram interims, Finalize latency, 4 Live calls. Two-part questions + lead-ins.
import { createInterviewerTurn } from './src/electron/services/interviewerTurn'; import { createSpotter } from './src/electron/services/spotter';
function rng(a:number){return()=>{a=(a+0x6D2B79F5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};}
type R={kind:string;noise:boolean};
function one(seed:number,o:{noise:boolean;kind:'half-open'|'half-done'|'leadin'|'single';early:boolean;after:'steady'|'stop'|'blips'}){
 const r=rng(seed);let now=0,s=0;const q:any[]=[];const at=(t:number,fn:()=>void)=>{const h={at:Math.max(t,now),s:s++,fn,off:false};q.push(h);return h;};
 const m=createInterviewerTurn(undefined,undefined,{revive:true,seal:true,rescue:true});let seen:number|null=null,timer:any=null;const out:{at:number;kind:string;text:string;turn:number}[]=[];
 // speech plan
 const A={'half-open':'Explain the difference between bagging and','half-done':'Explain the difference between bagging and boosting to me.',leadin:'Right, let us move on to another topic now.',single:''}[o.kind];
 const B={'half-open':'boosting and when would you use which one?','half-done':'And when would you use which one?',leadin:'What is the role of a learning rate?',single:'What is the role of a learning rate?'}[o.kind];
 const s1=9000,d1=2500,pause=600+r()*1400,s2=A?s1+d1+pause:s1,d2=2400,end=s2+d2;const spans=[...(A?[{t:A,a:s1,b:s1+d1}]:[]),{t:B,a:s2,b:end}];
 const W=spans.flatMap(x=>{const w=x.t.split(' ');return w.map((v,i)=>({v,t:x.a+(x.b-x.a)*(i+1)/w.length}));});let sent=0;
 const emit=(upTo:number)=>{let k=sent;while(k<W.length&&W[k].t<=upTo)k++;if(k===sent)return;const text=W.slice(sent,k).map(w=>w.v).join(' ');sent=k;const res=m.final(text,now);if(res==='joined'){sync();sp.final(m.snapshot().id!,text,now);}tick();};
 const fin=()=>{const f=now;at(now+165+r()*200,()=>emit(f-0));};
 const sync=()=>{const id=m.snapshot().id;if(id===seen)return;const p=seen;seen=id;sp.turnIs(p,id,now);};
 const sp=createSpotter({now:()=>now,setTimer:(fn:any,ms:number)=>at(now+ms,fn),clearTimer:(h:any)=>{h.off=true;},markSpotted:(i:number,a:number)=>m.markSpotted(i,a),onMarked:()=>{sync();at(now,tick);},askGroq:()=>new Promise(()=>{}),noEasyAnswer(){},reopen(){},assumeStop:(a:number)=>{fin();m.speech(false,a);at(now,tick);},resume:(a:number)=>{m.speech(true,a);at(now,tick);},log(){}} as any);
 const tick=()=>{if(timer)timer.off=true;timer=null;sync();for(let g=0;g<8;g++){const d:any=m.tick(now);if(d.kind==='idle'||d.kind==='hold')break;const id=m.snapshot().id!;
  if(d.kind==='classify'){at(now+1,()=>{const yes=/\?|Explain/.test(d.text);const x:any=m.detected('whisper',now,yes?'question':'not-a-question',d.turn,d.finals,d.live);if(yes)sp.marked(d.turn,'rule',now);if(x&&x.outcome==='declined')sp.ruleNo(x.turn,now);tick();});}
  else if(d.kind==='close'){const p=seen;seen=null;sp.turnIs(p,null,now);}else{out.push({at:now,kind:d.kind,text:d.text,turn:id});sp.dispatched(id,now);m.answerDue(id,now);m.answered(id,now);sp.answered(id,now);}}
  const n=m.nextTimerAt(now);if(n!==null){if(timer)timer.off=true;timer=at(n,tick);}};
 const voice=(t:number,a:boolean)=>at(t+(a?20:250),()=>{if(!a)fin();if((sp.voice(a,t) as any)!==false){m.speech(a,t);tick();}});
 sp.session({gen:1,at:0,why:'up'});
 if(o.noise){voice(1000,true);if(o.after==='stop')voice(end+3900,false);if(o.after==='blips')for(let t=end+2500;t<end+30000;t+=4000){voice(t,false);voice(t+900,true);}}else for(const x of spans){voice(x.a,true);voice(x.b,false);}
 for(const x of spans)for(let t=x.a+500;t<x.b+300;t+=350)at(t,()=>{m.interim();sp.words(now);});
 // Deepgram endpointing: in noise a pause gives a final late (C01 +2.45 s) or not at all before the next words; quiet: Finalize does it.
 if(o.noise){for(const x of spans)at(x.b+2450,()=>emit(x.b));if(A&&o.kind==='leadin')at(s1+d1+400,()=>emit(s1+d1));}
 let c=0;const call=(t:number,k:string)=>{const id='c'+c++;at(t,()=>sp.spot({gen:1,id,kind:k,at:now} as any));};
 const dl=()=>700+r()*1307; if(A){if(o.kind==='leadin'){if(pause>900)call(s1+d1+dl(),'no');}else if(o.early)call(s1+d1+Math.max(800+100,dl()),'question');}call(end+dl(),'question');
 let n=0;while(q.length&&n++<5000){let b=0;for(let i=1;i<q.length;i++)if(q[i].at<q[b].at||(q[i].at===q[b].at&&q[i].s<q[b].s))b=i;const h=q.splice(b,1)[0];if(h.off)continue;if(h.at>end+45000)break;now=h.at;h.fn();}
 const full=W.map(w=>w.v).join(' ');const need=o.kind==='leadin'?B:full;const last=out.find(x=>x.text.includes(need));
 return{n:out.length,disp:out.filter(x=>x.kind==='dispatch').length,sup:out.filter(x=>x.kind==='supersede').length,ok:!!last,split:!last&&out.map(x=>x.text).join(' ').includes(need),t:last?last.at-end:NaN,first:out.length?out[0].at-end:NaN,leadAlone:o.kind==='leadin'&&out.some(x=>!x.text.includes('What'))};}
const N=400;for(const kind of ['single','leadin','half-open','half-done'] as const)for(const early of kind.startsWith('half')?[false,true]:[false])for(const [nm,noise,after] of [['quiet',false,'steady'],['noise steady',true,'steady'],['noise+stop',true,'stop'],['noise+blips',true,'blips']] as const){if(nm!=='quiet'&&nm!=='noise steady'&&kind!=='single'&&kind!=='half-done')continue;const z=Array.from({length:N},(_,i)=>one(i+1,{noise,kind,early,after}));const S=(f:(x:any)=>any)=>z.filter(f).length;const t=z.map(x=>x.t).filter(x=>!isNaN(x)).sort((a,b)=>a-b);
 console.log(`${kind}${early?' +early call':''}`.padEnd(24),nm.padEnd(13),`whole ${S(x=>x.ok)} split-in-two ${S(x=>x.split)} incomplete ${S(x=>!x.ok&&!x.split)} | commits>1 ${S(x=>x.n>1)} dispatch>1 ${S(x=>x.disp>1)} supersede ${S(x=>x.sup>0)} leadAlone ${S(x=>x.leadAlone)} | whole-at p50 ${Math.round(t[t.length>>1])} p90 ${Math.round(t[Math.floor(t.length*.9)])}`);}
