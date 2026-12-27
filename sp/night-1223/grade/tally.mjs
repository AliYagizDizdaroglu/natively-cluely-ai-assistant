// per run and grader pass: acceptable/weak/wrong over FIRST answers and over second (#2) answers, per section. Then per item: wrong ids. Ids and counts only.
import fs from 'node:fs'; import { verdictOf } from 'file:///C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.judge.mjs';
const J=JSON.parse(fs.readFileSync('../map.json','utf8')),M=new Map((Array.isArray(J)?J:J.items).map(i=>[i.id,i])),key=JSON.parse(fs.readFileSync('key.json','utf8')),C={};
for(const g of ['g1','g2'])for(const P of ['P1','P2']){const f=`verdicts/verdicts.${P}.${g}.json`;if(!fs.existsSync(f)){console.log('missing',f);continue;}const v=JSON.parse(fs.readFileSync(f,'utf8')),want=JSON.parse(fs.readFileSync(`pairs/${P}.json`,'utf8')).items.map(i=>i.key);for(const k of want)if(!v[k])throw new Error(f+' lacks '+k);if(Object.keys(v).length!==want.length)throw new Error(f+' extra');
 for(const k of want){const id=k.split('#')[0],r=key[k][P],o=verdictOf(v[k]);((C[r]??={})[g]??={})[k]=o;}}
const n=(l)=>['acceptable','weak','wrong'].map(x=>l.filter(y=>y===x).length).join('/');
for(const r of ['38','4l'])for(const g of ['g1','g2']){const e=Object.entries(C[r]?.[g]??{}),f=e.filter(([k])=>!k.includes('#'));const last=new Map();for(const [k,o] of e)last.set(k.split('#')[0],o);
 console.log(r,g,'first answers',n(f.map(x=>x[1])),'| B by its LAST answer',n([...last].filter(([k])=>k[0]==='B').map(x=>x[1])),'|',[...'ABCDEF'].map(s=>s+' '+n(f.filter(([k])=>k[0]===s).map(x=>x[1]))).join('  '));
 console.log('   easy',n(f.filter(([k])=>M.get(k).route==='EASY'||M.get(k).expect==='easy').map(x=>x[1])),'| wrong:',e.filter(x=>x[1]==='wrong').map(x=>x[0]).join(' ')||'none','| weak:',e.filter(x=>x[1]==='weak').map(x=>x[0]).join(' '));}
let ag=0,t=0;for(const r of ['38','4l'])for(const k in C[r]?.g1??{})if(C[r].g2?.[k]){t++;ag+=C[r].g1[k]===C[r].g2[k];}console.log('grader agreement',ag,'/',t);
