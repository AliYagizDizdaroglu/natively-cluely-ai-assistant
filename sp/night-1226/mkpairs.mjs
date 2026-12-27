// node mkpairs.mjs <set> <parts> <label:arm ...>: blind pairs from raw/*.jsonl. Shown answer = one show_answer call with text (first asking call; a hand_off = no answer). key outside pairs/.
import fs from 'node:fs';import crypto from 'node:crypto';const [SET,PARTS,...L]=process.argv.slice(2);
const src=JSON.parse(fs.readFileSync('../night-1224/grade/pairs/Q1.json')),Q=Object.fromEntries(JSON.parse(fs.readFileSync('../night-1223/map.json')).map(i=>[i.id,i.q]));
const extra=fs.existsSync('items-extra.json')?JSON.parse(fs.readFileSync('items-extra.json')):{};
const items=Array.from({length:+PARTS},()=>[]),key={},n={};
for(const l of L){const [lab,arm]=l.split(':');for(const x of fs.readFileSync(`raw/${lab}.jsonl`,'utf8').trim().split('\n').map(JSON.parse)){if(!x.id)continue;const c=x.calls.filter(c=>c.name!=='not_a_question'),h=c.filter(c=>c.name==='show_answer'),s=h[0],t=h.length===1&&s?.args?.text?.trim();const st=t?(c.length>1?'shown+handoff':'shown'):c.length===0?'none':h.length>1?'two-shown':'handoff';(n[arm]??={})[st]=((n[arm]??={})[st]??0)+1;if(!t)continue;
 const k='K'+crypto.randomBytes(5).toString('hex');key[k]={arm,id:x.id,r:x.r,lab};items[crypto.createHash('sha256').update(SET+x.id).digest()[0]%+PARTS].push({key:k,question:Q[x.id]??extra[x.id],answer:t});}}
items.forEach((a,i)=>{a.sort((x,y)=>x.key<y.key?-1:1);if(a.some(x=>!x.question))throw new Error('no question');fs.writeFileSync(`grade/pairs/${SET}${i+1}.json`,JSON.stringify({model:'blind',rubric:src.rubric,items:a},null,1));});
fs.writeFileSync(`grade/key${SET}.json`,JSON.stringify(key));console.log(JSON.stringify(n),'parts',items.map(a=>a.length).join('/'));
