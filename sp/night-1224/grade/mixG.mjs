// node mix.mjs <run38> <run4l>: both runs' exported pairs -> pairs/P1.json, P2.json (coin per item id, seeded), key in key.json (outside pairs/, never given to a grader).
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const [a,b]=process.argv.slice(2),rd=(d)=>JSON.parse(fs.readFileSync(path.join(d,'interview60.judge.pairs.json'),'utf8')),A=rd(a),B=rd(b);
if(A.rubric!==B.rubric)throw new Error('rubrics differ'); const leak=/gemini|3\.8|4-live|stress-|answeredBy|router/i;
const ka=Object.keys(A.items[0]);const by=(x)=>{const m=new Map();for(const i of x.items){if(m.has(i.key))throw new Error('duplicate key '+i.key);const {dispatchedAt,source,...k}=i;m.set(i.key,k);}return m;},ma=by(A),mb=by(B),P=[[],[]],key={};
for(const id of [...new Set([...ma.keys(),...mb.keys()])].sort()){const c=crypto.createHash('sha256').update('n1225G'+id.split('#')[0]).digest()[0]&1;key[id]={P1:c?'new':'old',P2:c?'old':'new'};for(const [f,m] of [[0,c?mb:ma],[1,c?ma:mb]])if(m.has(id))P[f].push(m.get(id));}
for(const i of [...A.items,...B.items])for(const k of Object.keys(i))if(leak.test(k))throw new Error('label field '+k);
P.forEach((items,n)=>fs.writeFileSync(new URL(`./pairs/G${n+1}.json`,import.meta.url),JSON.stringify({model:A.model,rubric:A.rubric,items},null,1)));fs.writeFileSync(new URL('./keyG.json',import.meta.url),JSON.stringify(key));
console.log('fields',ka.join(','),'| 38:',ma.size,'4l:',mb.size,'| P1',P[0].length,'P2',P[1].length,'| P1 from 4l',Object.values(key).filter(k=>k.P1==='new').length);
