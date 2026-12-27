// node ../live4-router/launch/run-with-main-env.mjs easy.mjs <v1|v2> <label> <rounds> [--max N]
// The 40 easy stress60 clips through the app's own LiveRouterSession, in real time, no sound card. v1 = no spot option (2 tools), v2 = spot (3 tools).
// Both arms use the same seeded order per round. raw/<label>.jsonl holds the text; prints ids and times only.
import fs from 'node:fs'; import os from 'node:os'; import { createRequire } from 'node:module';
const APP='C:/Users/sotka/natively-wt/llama-b', req=createRequire(APP+'/package.json');
const VAR=process.env.VAR?(await import('./variants.mjs')).default[process.env.VAR]:null;if(process.env.VAR&&!VAR)throw new Error('no variant');
const [ARM,LABEL,ROUNDS]=process.argv.slice(2); if(!['v1','v2'].includes(ARM)||!LABEL||!+ROUNDS)throw new Error('usage');
const mi=process.argv.indexOf('--max'),MAX=mi<0?99:+process.argv[mi+1];
const key=process.env.GEMINI_API_KEY?.trim().replace(/^["']|["']$/g,''); if(!key)throw new Error('no key in env');
const safe=(t)=>String(t).split(key).join('KEY').slice(0,300);
const OUT=`raw/${LABEL}.jsonl`; if(fs.existsSync(OUT))throw new Error('label exists');
os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
const B=`build/${LABEL}.cjs`;
await req('esbuild').build({stdin:{contents:"export * from './electron/audio/LiveRouterSession';",resolveDir:APP,loader:'ts'},bundle:true,platform:'node',format:'cjs',outfile:B,external:['electron','@google/genai'],logLevel:'error'});
const {LiveRouterSession,ROUTER4_MODEL}=createRequire(import.meta.url)('./'+B), {GoogleGenAI}=req('@google/genai');
const ITEMS=JSON.parse(fs.readFileSync('../night-1223/map.json')).filter(i=>process.env.IDS?process.env.IDS.split(',').includes(i.id):i.route===(process.env.ROUTE||'EASY')).concat(process.env.EXTRA?JSON.parse(fs.readFileSync(process.env.EXTRA)):[]);
const CLIP=Object.fromEntries(ITEMS.filter(i=>i.clip).map(i=>[i.id,i.clip]));
const pcm=(id)=>{const b=fs.readFileSync((CLIP[id]??`../night-1223/clips/${id}.wav`));let o=12;while(b.toString('ascii',o,o+4)!=='data')o+=8+b.readUInt32LE(o+4)+(b.readUInt32LE(o+4)&1);if(b.readUInt32LE(24)!==24000||b.readUInt16LE(22)!==1)throw new Error('format '+id);
  const s=b.subarray(o+8,o+8+b.readUInt32LE(o+4)),n=Math.floor(s.length/2),m=Math.floor(n*2/3),r=Buffer.alloc(m*2);for(let i=0;i<m;i++){const x=i*1.5,k=Math.floor(x),a=s.readInt16LE(k*2),c=k+1<n?s.readInt16LE(k*2+2):a;r.writeInt16LE(Math.round(a+(c-a)*(x-k)),i*2);}return r;};
let seed=1226;const rnd=()=>((seed=(seed*1103515245+12345)%2147483648)/2147483648);
const todo=[];for(let r=1;r<=+ROUNDS;r++){if(process.env.ONLY_ROUND&&r!==+process.env.ONLY_ROUND){for(let i=ITEMS.length-1;i>0;i--)rnd();continue;}const a=[...ITEMS];for(let i=a.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[a[i],a[j]]=[a[j],a[i]];}a.slice(0,MAX).forEach(i=>todo.push({r,id:i.id}));}
const write=(o)=>fs.appendFileSync(OUT,JSON.stringify(o)+'\n');let calls=[],logs=[],quota=false,conns=0;
const connectFn=async({apiKey,model,config,callbacks})=>{conns++;if(VAR)config={...config,...(VAR.system?{systemInstruction:{parts:[{text:VAR.system(config.systemInstruction.parts[0].text)}]}}:{}),...(VAR.tools?{tools:VAR.tools(config.tools)}:{})};return new GoogleGenAI({apiKey,apiVersion:'v1beta'}).live.connect({model,config,callbacks:{...callbacks,onmessage:(m)=>{for(const f of m?.toolCall?.functionCalls??[])calls.push({t:Date.now(),name:f.name,args:f.args??{}});callbacks.onmessage(m);}}});};
const log=(l)=>{const s=safe(l);logs.push(s);if(/quota=yes/.test(s))quota=true;};
const session=new LiveRouterSession({getApiKey:()=>key,getContext:()=>'',model:ROUTER4_MODEL,connectFn,log,...(ARM==='v2'?{spot:{logAdvice:()=>{}}}:{})});
session.on('turn',()=>{});session.on('failed',(e)=>log('failed '+e.reason));
let playing=null,sent=0;const T0=Date.now();
const timer=setInterval(()=>{const due=Math.floor((Date.now()-T0)/20)*320;if(due<=sent)return;const c=Buffer.alloc((due-sent)*2);if(playing){const f=(sent-playing.from)*2;if(f<playing.pcm.length)playing.pcm.copy(c,0,f,Math.min(playing.pcm.length,f+c.length));}sent=due;session.write(c,16000,1);},10);
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
await session.start();for(let i=0;i<300&&!session.isUp()&&!quota;i++)await sleep(50);if(!session.isUp()){console.log('NO SETUP',logs.slice(-2));process.exit(1);}
write({type:'meta',ARM,VAR:process.env.VAR??null,n:todo.length,at:new Date().toISOString()});await sleep(2500);
for(const [k,x] of todo.entries()){const a=pcm(x.id),ms=a.length/32;calls=[];logs=[];const s=Date.now();playing={pcm:a,from:sent};await sleep(ms+6500);playing=null;
  const c=calls.map(q=>({...q,ms:Math.round(q.t-s-ms)}));write({...x,wavMs:Math.round(ms),calls:c,logs});console.log(k+1,x.r,x.id,c.map(q=>`${q.name}@${q.ms}`).join(' ')||'-',logs.some(l=>/spoke/.test(l))?'SPOKE':'');
  if(quota){console.log('QUOTA');break;}}
clearInterval(timer);session.stop();console.log('END conns',conns,quota?'quota':'done');process.exit(quota?3:0);
