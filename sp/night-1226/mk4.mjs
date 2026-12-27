// node mk4.mjs <SET> <arm=creditedDir>... : ONE blind batch of whole flights. All arms' answers to a question sit in the same file; random keys; key outside pairs/.
import fs from 'node:fs';import crypto from 'node:crypto';const [SET,...L]=process.argv.slice(2),P=4;
const M=new Map((j=>Array.isArray(j)?j:j.items)(JSON.parse(fs.readFileSync('../night-1223/map.json'))).map(i=>[i.id,i]));const items=Array.from({length:P},()=>[]),key={};let rub=null,fields=new Set();
for(const l of L){const [arm,d]=l.split('=');const J=JSON.parse(fs.readFileSync(`../night-1224/v2/s2/credited/${d}/interview60.judge.pairs.json`));rub??=J.rubric;if(rub!==J.rubric)throw new Error('rubrics differ');let n=0;const seen=new Set();
 for(const p of J.items){if(seen.has(p.key))throw new Error('dup '+p.key);seen.add(p.key);const k='K'+crypto.randomBytes(5).toString('hex');key[k]={arm,id:p.id,okey:p.key};
  const x={key:k,question:p.question,answer:p.answer};if(!x.question||!x.answer)throw new Error('empty '+arm+' '+p.key);if(M.get(p.id)?.route==='IGNORE'){key[k].ignore=true;continue;}
  items[crypto.createHash('sha256').update(SET+p.id).digest()[0]%P].push(x);n++;}console.log(arm,'pairs',J.items.length,'graded',n,'on small talk',J.items.length-n);}
items.forEach((a,i)=>{a.sort((x,y)=>x.key<y.key?-1:1);const s=JSON.stringify(a);fs.writeFileSync(`grade/pairs/${SET}${i+1}.json`,JSON.stringify({model:'blind',rubric:rub,items:a},null,1));});
fs.writeFileSync(`grade/key${SET}.json`,JSON.stringify(key));console.log('parts',items.map(a=>a.length).join('/'));
