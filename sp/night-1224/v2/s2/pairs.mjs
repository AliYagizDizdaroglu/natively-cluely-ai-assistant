import fs from 'node:fs';
const stop=new Set('what how why when would could should does that this with from your you the and for are is a an of to in on it do we i be or as at if so can their there they them then than which about have has had will one'.split(' '));
const w=s=>new Set((s??'').toLowerCase().match(/[a-z][a-z0-9-]{2,}/g)?.filter(x=>!stop.has(x))??[]);
for(const r of process.argv.slice(2)){const T=JSON.parse(fs.readFileSync(r+'/interview60.timeline.json')).items;const P=JSON.parse(fs.readFileSync(r+'/interview60.judge.pairs.json')).items;
console.log('==',r,'pairs',P.length,'fields',Object.keys(P[0]).join());const it=Object.fromEntries(T.map(i=>[i.id,i]));
for(const p of P.filter(p=>/^(D0[4-9]|A10)/.test(p.id))){const t=Date.parse(p.dispatchedAt);const near=T.filter(i=>i.playedAt<=t).at(-1);const o={};for(const[k,v]of Object.entries(p))o[k]=typeof v==='string'&&v.length>28?'len'+v.length:v&&typeof v==='object'?JSON.stringify(v).length:v;console.log(JSON.stringify(o),'last played',near.id,((t-near.playedAt)/1000).toFixed(1)+'s after start');}}
