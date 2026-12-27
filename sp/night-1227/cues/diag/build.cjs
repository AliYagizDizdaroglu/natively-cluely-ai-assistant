// Step 1 diagnosis input: one item per weak or follower flight block. Prints counts only.
const fs=require('fs'),path=require('path');
const here=__dirname;
const d='C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5/electron/test/golden/interview60.runs/';
const lab='C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/cue-grader-1227/';
const blocks=JSON.parse(fs.readFileSync(path.join(here,'blocks.json')));
const runs={o1:'2026-12-26T09-52-53-o1-v1',w1:'2026-12-26T08-56-49-w1-v2',h1:'2026-12-26T20-15-36-h1-v2'};
const real=[];for(const n of [1,2,3]){const p=JSON.parse(fs.readFileSync(path.join(here,'..','..','..','cue-grader-1227','keyhold','key.mix-'+n+'.json'))).items;
 const {createHash}=require('crypto');const op=s=>createHash('sha256').update('cue-grader|'+s).digest('hex').slice(0,8);
 const pr=JSON.parse(fs.readFileSync(lab+'pairs/p-'+op('mix-'+n)+'.json')).items;
 for(const it of pr){const m=p[it.key];if(m.origin==='real')real.push({...m,question:it.question,cues:it.cues,answer:it.answer})}}
const items=[],key={};let n=0;
for(const o of blocks.filter(o=>o.V<2||o.firstHalfTurn)){
 const P=JSON.parse(fs.readFileSync(d+runs[o.run]+'/interview60.judge.pairs.json')).items;
 const r=real.find(r=>r.run===o.run&&r.id===o.id&&r.turn===o.turn);
 const cur=P.find(p=>p.key===o.pairKey), first=o.firstHalfTurn?P.find(p=>p.id===o.id&&p.key!==o.pairKey):null;
 if(!r||!cur) {console.log('unjoined',o.run,o.id);continue}
 const k='c'+String(++n).padStart(2,'0');
 items.push({key:k,full_question:r.question,question_sent_now:cur.heard,earlier_question:first?first.heard:null,earlier_answer:first?first.answer:null,cue_lines:r.cues,answer:r.answer});
 key[k]={run:o.run,id:o.id,V:o.V,follower:o.firstHalfTurn,writer:o.writer};
}
fs.writeFileSync(path.join(here,'items.json'),JSON.stringify({items},null,1));
fs.writeFileSync(path.join(here,'key.json'),JSON.stringify(key));
console.log('items',items.length,'followers',Object.values(key).filter(k=>k.follower).length);
