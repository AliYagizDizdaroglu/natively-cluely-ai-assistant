import { world, run, type Opt } from './sim';
const base:Opt={earWrong:0,earMiss:0,groqDead:0,late:0,cuts:false,noise:false,candidate:0};
const scen:[string,Partial<Opt>,number][]=[['clean ear',{},1500],['ear misses 20%',{earMiss:.2},1500],['groq dead, ear misses',{earMiss:.2,groqDead:1},1500],['noise',{noise:true,earMiss:.1},1500],['noise, groq dead',{noise:true,earMiss:.1,groqDead:1},1500],['cuts',{cuts:true,earMiss:.1},1500],['candidate talks',{candidate:.4,earMiss:.1},1500],['late calls',{late:.3,noise:true},1500],['candidate talks 10%',{candidate:.1,earMiss:.02},4000],['everything, ear wrong 5%',{earWrong:.05,earMiss:.1,groqDead:.3,late:.1,cuts:true,noise:true,candidate:.3},4000]];
const t0=Date.now(); const ex:Record<string,string[]>={};
for(const [name,o,n] of scen){ const c:Record<string,number>={}; const add=(k:string,seed:number,x:string)=>{c[k]=(c[k]??0)+1; const e=(ex[k]??=[]); if(e.length<(+(process.env.EX??2))) e.push(`${name}|${seed}|${x}`);};
  let qs=0;
  for(let s=1;s<=n;s++){ const opt={...base,...o}; const w=world(s,opt); const a=run(w,1), b=run(w,2);
    for(const x of w.u) if(x.q){ qs++; const A=a.answered.has(x.i),B=b.answered.has(x.i); if(A)c.v1=(c.v1??0)+1; if(B)c.v2=(c.v2??0)+1; if(A&&!B){ const e=b.earBy.get(x.i)??'none'; const tid=[...b.T].find(([,l])=>l.includes(x.i))?.[0]; const g=b.asks.find(k=>k.turn===tid); const later=(b.T.get(tid!)??[]).some(i=>i>x.i&&b.earBy.get(i)==='no');
 add('LOST(v1 had it) ear='+e+(e==='none'?(g&&g.at<x.stop+x.finalLag?' groq spent earlier on the turn':g?' groq asked':later?' later no hides it':' other'):e==='question'?' '+(b.usage.get('c'+x.i)?.why):''),s,'utt '+x.i);} if(!B&&b.earBy.get(x.i)==='question') add('ear said question, unanswered: '+(b.usage.get('c'+x.i)?.why??'?'),s,'utt '+x.i); }
    const cnt=new Map<number,number>(); for(const d of b.dispatches) if(d.kind==='dispatch') for(const i of d.utts) cnt.set(i,(cnt.get(i)??0)+1); for(const [i,k] of cnt) if(k>1) add('ANSWERED TWICE',s,'utt '+i);
    const cntA=new Map<number,number>(); for(const d of a.dispatches) if(d.kind==='dispatch') for(const i of d.utts) cntA.set(i,(cntA.get(i)??0)+1); for(const [,k] of cntA) if(k>1) c.twiceV1=(c.twiceV1??0)+1;
    for(const d of b.dispatches) if(d.kind==='dispatch'&&d.utts.length&&!d.utts.some(i=>w.u[i].q||b.earBy.get(i)==='question')) add('statement answered, src='+[...(b.src.get(d.turn)??[])],s,'turn '+d.turn);
    for(const d of a.dispatches) if(d.kind==='dispatch'&&d.utts.length&&!d.utts.some(i=>w.u[i].q)) c.stmtV1=(c.stmtV1??0)+1;
    for(const [id,u] of b.usage) if(u.used==='yes'&&u.turn!==null&&u.why!=='stored'){ const i=+id.slice(1); const ut=b.T.get(u.turn)??[]; if(ut.length&&!ut.includes(i)) add('CALL ON WRONG TURN '+u.why,s,`call ${id} turn ${u.turn} has ${ut}`); }
    c.asks=(c.asks??0)+b.asks.length; const per=new Map<any,number>(); for(const g of b.asks){ per.set(g.turn,(per.get(g.turn)??0)+1); if(g.why!=='ok') add('groq asked, turn '+g.why,s,'at '+Math.round(g.at)); } for(const [t,k] of per) if(k>1) add('GROQ TWICE',s,'turn '+t);
    for(const g of b.asks){ const ut=[...new Set(b.T.get(g.turn!)??[])].filter(i=>w.u[i].stop+w.u[i].finalLag<=g.at); const last=ut.at(-1); if(last!==undefined&&b.earBy.has(last)&&w.u[last].stop+w.u[last].earDelay<=g.at&&!w.sess.some(e=>e.why!=='up'&&e.at<=g.at)) add('groq asked although 4 Live had called ('+b.earBy.get(last)+')',s,`turn ${g.turn} at ${Math.round(g.at)}`); }
    for(const p of b.problems) add(p,s,'');
    for(const l of b.logs) if(l.includes('error')) add('error line',s,l);
    const rt=3000+(s*7919)%60000; const z=run(w,2,undefined,rt); if(z.after) add('CALLBACK AFTER RESET',s,''+z.after); }
  console.log(`\n== ${name}: ${n} meetings, ${qs} questions`); console.log(c); }
console.log('\n',Date.now()-t0,'ms'); if(process.env.EX) console.log(JSON.stringify(ex,null,1));
