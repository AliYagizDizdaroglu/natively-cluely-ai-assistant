const p=require('C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-10-11T18-43-32-b1-final/interview60.prompts.json');
const r=require('./runs/afc1.json');
const norm=s=>String(s).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const jac=(a,b)=>{const A=new Set(norm(a).split(' ')),B=new Set(norm(b).split(' '));let n=0;for(const w of A)if(B.has(w))n++;return n/(A.size+B.size-n)};
for(const id of Object.keys(p)){
  const u=p[id].user; const i=u.lastIndexOf('YOUR RESPONSE AS THE CANDIDATE'); const head=u.slice(0,i).trimEnd();
  const lines=head.split('\n');
  let k=lines.length-1; const q=[]; while(k>=0&&lines[k].startsWith('[INTERVIEWER]:')){q.unshift(lines[k].replace('[INTERVIEWER]:','').trim());k--}
  const cap=q.join(' ');
  const j=jac(cap,r[id].q);
  if(j<0.99) console.log(id, j.toFixed(2), '| CAP:', cap, '|| ROSTER:', r[id].q, '|| tail:', JSON.stringify(head.slice(-160)));
}
