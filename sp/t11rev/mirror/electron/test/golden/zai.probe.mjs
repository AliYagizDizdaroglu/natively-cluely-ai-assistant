import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const root = process.cwd();
const require = createRequire(path.join(root, 'package.json'));
const system = require(path.join(root, 'dist-electron/electron/llm/prompts.js')).VERBAL_WHAT_TO_ANSWER_PROMPT;
const key = fs.readFileSync('.env', 'utf8').match(/^ZAI_API_KEY\s*=\s*(.+)$/m)?.[1].trim().replace(/^(['"])(.*)\1$/, '$2');
if (!key) throw new Error('ZAI_API_KEY missing');
const questions = JSON.parse(fs.readFileSync('electron/test/golden/interview60.runs/2026-09-11T08-22-32-s50b/interview60.answers.json', 'utf8'));
const dir = path.join(root, 'electron/test/golden/zai-probes', new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(dir, {recursive:true});
const report = {started:new Date().toISOString(), model:'glm-4.7-flash', endpoint:'https://api.z.ai/api/paas/v4/chat/completions', thinking:'disabled', temperature:0.4, max_tokens:1024, timeoutMs:45000, systemSha256:crypto.createHash('sha256').update(system).digest('hex'), setup:'Standalone clean questions with current compiled verbal prompt; no profile/history; raw outputs, no filtering; not a live-app replay', results:[]};
fs.writeFileSync(path.join(dir,'system.txt'),system);
const safe = s => String(s).split(key).join('[REDACTED]');
const gapMs = Number(process.env.ZAI_PROBE_GAP_MS || 0);
report.gapMs = gapMs;
for (const id of ['S1Q01','S1Q02','S1Q10','S2Q04','S2Q05','S2Q06']) {
 if (report.results.length && gapMs) await new Promise(resolve => setTimeout(resolve, gapMs));
 const q = questions[id].q;
 const r = {id, question:q, answer:'', reasoningChars:0, ttftMs:null, finish:null};
 const start = performance.now();
 try {
  const res = await fetch(report.endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${key}`},body:JSON.stringify({model:report.model,messages:[{role:'system',content:system},{role:'user',content:`The interviewer just asked: "${q}"\n\nWhat should I say?`}],thinking:{type:'disabled'},temperature:0.4,max_tokens:1024,stream:true}),signal:AbortSignal.timeout(45000)});
  r.httpStatus = res.status;
  r.limitHeaders = Object.fromEntries([...res.headers].filter(([k])=>/ratelimit|retry-after/i.test(k)));
  if (!res.ok) r.error = safe(await res.text()).slice(0,1500);
  else {
   let buf=''; const dec=new TextDecoder();
   const line = text => {if(!text.startsWith('data:'))return; const data=text.slice(5).trim(); if(!data || data==='[DONE]')return; const j=JSON.parse(data); if(j.error)r.error=safe(JSON.stringify(j.error)); if(j.usage)r.usage=j.usage; const c=j.choices?.[0]; if(c?.delta?.content){r.ttftMs ??= Math.round(performance.now()-start); r.answer+=c.delta.content;} r.reasoningChars+=(c?.delta?.reasoning_content??'').length; if(c?.finish_reason)r.finish=c.finish_reason;};
   for await(const chunk of res.body){buf+=dec.decode(chunk,{stream:true}); let n; while((n=buf.indexOf('\n'))>=0){line(buf.slice(0,n).trim());buf=buf.slice(n+1);}}
   if(buf.trim())line(buf.trim());
  }
 } catch(e){r.error=safe(e.message);r.errorCode=e.cause?.code;}
 r.totalMs=Math.round(performance.now()-start);r.words=r.answer.split(/\s+/).filter(Boolean).length;
 report.results.push(r);fs.writeFileSync(path.join(dir,'results.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify({...r,answer:undefined,question:undefined}));
 if(r.httpStatus===401 || r.httpStatus===403 || (report.results.length===1 && r.error && !r.httpStatus))break;
 if(report.results.slice(-2).length===2 && report.results.slice(-2).every(x=>x.error))break;
}
console.log('REPORT '+path.join(dir,'results.json'));
