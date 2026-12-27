// gr.cjs [--dry]: the everyday Groq detector (gpt-oss-20b, app's own client and prompt) on flight 3's Deepgram text, item by item. Ids and verdicts only, never text.
const fs=require('fs'),path=require('path');const R=process.argv[2],dry=process.argv.includes('--dry');
const T=JSON.parse(fs.readFileSync(R+'/interview60.timeline.json')).items,L=fs.readFileSync(R+'/natively_debug.log','utf8').split('\n');
const t=l=>Date.parse(l.slice(0,24)),fin=[];for(const l of L){const m=/Transcript event . isFinal=true, text="(.*)"\s*$/.exec(l);if(m&&m[1])fin.push([t(l),m[1]]);}
const ms=x=>typeof x==='number'?x:Date.parse(x);const items=T.map((x,i)=>{const a=ms(x.playedAt),b=i+1<T.length?ms(T[i+1].playedAt):a+60000;return{id:x.id,kind:x.kind,level:x.level,a,text:fin.filter(f=>f[0]>=a+300&&f[0]<b+300).map(f=>f[1]).join(' ')};});
const marks={};for(const it of items){const n=items[items.indexOf(it)+1];const seg=L.filter(l=>{const x=t(l);return x>=it.a&&x<(n?n.a:it.a+60000);});it.declined=seg.some(l=>/turn: declined/.test(l));it.sent=seg.some(l=>/turn: gate=/.test(l));}
const by={};for(const i of items)(by[i.level+'/'+i.kind]??=[]).push(i.id);console.log('kinds',JSON.stringify(Object.fromEntries(Object.entries(by).map(([k,v])=>[k,v.length]))),'finals',fin.length,'items without text',items.filter(i=>!i.text).map(i=>i.id).join(','));
console.log('text rule declined at least once:',items.filter(i=>i.declined).map(i=>i.id+(i.sent?'':'(never sent)')).join(' '));
if(dry)process.exit(0);
const {GroqDetectionClient}=require('./GroqDetectionClient.js');const pick=(process.env.IDS||'').split(' ').filter(Boolean);const c=new GroqDetectionClient({getApiKey:()=>process.env.GROQ_API_KEY});
const log=console.log;let tok=0,last=0;console.log=(s)=>{const m=/detect ok.*total=(\d+)ms tokens=(\d+)/.exec(s);if(m){last=+m[2];tok+=last;log.ms=+m[1];}};console.warn=(s)=>log('WARN',String(s).slice(0,120));
(async()=>{const out=[];for(const id of pick){const k=items.findIndex(i=>i.id===id),it=items[k];const ctx=items.slice(Math.max(0,k-2),k+1).map(i=>'[INTERVIEWER]: '+i.text).join('\n');last=0;const t0=Date.now();const r=await c.detect({recentInterviewerTranscript:it.text,fullConversationContext:ctx});
 const v=r===null?'null':(r.detected&&r.confidence>=.6&&r.question.trim().split(/\s+/).length>=3?'QUESTION':'no');out.push({id,v,conf:r?.confidence,ms:log.ms,tok:last});log(id.padEnd(5),v,r?r.confidence:'',log.ms+'ms',last+'tok',it.declined?'(text rule: no)':'');await new Promise(r=>setTimeout(r,Math.max(0,(+process.env.GAP||(last||1500)/7600*60000)-(Date.now()-t0))));}
fs.writeFileSync('gr-'+Date.now()+'.json',JSON.stringify(out));log('total tokens',tok);})();
