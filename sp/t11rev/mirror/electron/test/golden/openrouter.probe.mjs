import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
const root=process.cwd(), require=createRequire(path.join(root,'package.json'));
const key=fs.readFileSync('.env','utf8').match(/^OPENROUTER_API_KEY\s*=\s*(.+)$/m)?.[1].trim().replace(/^(['"])(.*)\1$/,'$2');
if(!key)throw new Error('OPENROUTER_API_KEY missing');
const safe=x=>String(x).split(key).join('[REDACTED]');
const source=JSON.parse(fs.readFileSync('electron/test/golden/interview60.runs/2026-09-11T08-22-32-s50b/interview60.answers.json','utf8'));
const entries=Object.entries(source).filter(([id])=>/^S[12]Q\d\d$/.test(id));
if(entries.length!==20)throw new Error('Expected 20 archived main questions');
const system=require(path.join(root,'dist-electron/electron/llm/prompts.js')).VERBAL_WHAT_TO_ANSWER_PROMPT;
const {filterVerbalLines,stripSuggestionBlock,stripSpokenNotation}=require(path.join(root,'dist-electron/electron/llm/verbalStreamFilter.js'));
const dir=path.join(root,'electron/test/golden/openrouter-probes',new Date().toISOString().replace(/[:.]/g,'-'));
fs.mkdirSync(dir,{recursive:true});
const report={started:new Date().toISOString(),model:'deepseek/deepseek-v4-flash:free',planned:20,temperature:0.4,max_tokens:4096,timeoutMs:60000,gapMs:4000,reasoning:{enabled:false},systemSha256:createHash('sha256').update(system).digest('hex'),setup:'Clean archived scenario50 S1/S2 mains, current compiled verbal prompt, shared verbal filters; no profile or conversation history; not a live-app replay',results:[]};
const save=()=>fs.writeFileSync(path.join(dir,'results.json'),JSON.stringify(report,null,2));
fs.writeFileSync(path.join(dir,'system.txt'),system);
console.log('REPORT '+dir);
try{
 const res=await fetch('https://openrouter.ai/api/v1/models',{signal:AbortSignal.timeout(20000)});
 if(!res.ok)throw new Error('Catalog HTTP '+res.status);
 const catalog=await res.json();
 report.freeDeepseekModels=catalog.data.filter(m=>/deepseek/i.test(m.id)&&m.pricing?.prompt==='0'&&m.pricing?.completion==='0').map(m=>({id:m.id,pricing:m.pricing,supported_parameters:m.supported_parameters}));
 report.catalogModel=catalog.data.find(m=>m.id===report.model)??null;
 console.log(JSON.stringify({freeDeepseekModels:report.freeDeepseekModels}));
 // Catalog listings may lag provider availability; one request below verifies the named free endpoint.
 for(const [id,item] of entries){
  if(report.results.length)await new Promise(r=>setTimeout(r,report.gapMs));
  const r={id,q:item.q,model:report.model,raw:'',spoken:'',ttft:null,reasoningChars:0,finish:null};
  const t=performance.now();
  try{
   const res=await fetch('https://openrouter.ai/api/v1/chat/completions',{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({model:report.model,messages:[{role:'system',content:system},{role:'user',content:`The interviewer just asked: "${item.q}"\n\nWhat should I say?`}],stream:true,temperature:report.temperature,max_tokens:report.max_tokens,reasoning:report.reasoning,provider:{allow_fallbacks:true}}),signal:AbortSignal.timeout(report.timeoutMs)});
   r.httpStatus=res.status;r.limitHeaders=Object.fromEntries([...res.headers].filter(([k])=>/ratelimit|retry-after/i.test(k)));
   if(!res.ok)r.error=safe(await res.text()).slice(0,2000);
   else{
    let buf='';const dec=new TextDecoder();
    const line=s=>{if(!s.startsWith('data:'))return;const p=s.slice(5).trim();if(!p||p==='[DONE]')return;const j=JSON.parse(p);if(j.error)r.error=safe(JSON.stringify(j.error));if(j.usage)r.usage=j.usage;if(j.provider)r.provider=j.provider;if(j.model)r.actualModel=j.model;const c=j.choices?.[0];if(c?.delta?.content){r.ttft??=Math.round(performance.now()-t);r.raw+=c.delta.content;}r.reasoningChars+=(c?.delta?.reasoning??c?.delta?.reasoning_content??'').length;if(c?.finish_reason)r.finish=c.finish_reason;};
    for await(const chunk of res.body){buf+=dec.decode(chunk,{stream:true});let n;while((n=buf.indexOf('\n'))>=0){line(buf.slice(0,n).trim());buf=buf.slice(n+1);}}
    if(buf.trim())line(buf.trim());
    async function* gen(){for(const ch of r.raw)yield ch;}
    for await(const s of stripSpokenNotation(stripSuggestionBlock(filterVerbalLines(gen()),offers=>{r.offers=offers;})))r.spoken+=s;
    r.spoken=r.spoken.trim();
   }
  }catch(e){r.error=safe(e.message);r.errorCode=e.cause?.code;}
  r.total=Math.round(performance.now()-t);r.words=r.spoken.split(/\s+/).filter(Boolean).length;
  report.results.push(r);save();
  fs.writeFileSync(path.join(dir,'interview60.answers.deepseek_openrouter.json'),JSON.stringify(Object.fromEntries(report.results.map(x=>[x.id,x])),null,2));
  console.log(JSON.stringify({...r,raw:undefined,spoken:undefined,q:undefined,offers:undefined}));
  if([401,402,403,404].includes(r.httpStatus)){report.stopped='Endpoint/authentication/credit blocker; remaining questions not submitted';break;}
  if(report.results.length>=3&&report.results.slice(-3).every(x=>x.error)){report.stopped='Three consecutive errors; remaining questions not submitted';break;}
 }
}catch(e){report.error=safe(e.message);report.errorCode=e.cause?.code;console.log(JSON.stringify({error:report.error,errorCode:report.errorCode}));}
report.finished=new Date().toISOString();save();
