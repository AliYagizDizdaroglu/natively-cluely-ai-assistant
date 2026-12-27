const fs=require('fs');const map=require('./map.json');let V={};for(const b of ['b1','b2','b3'])Object.assign(V,require(`./verdicts/verdicts.${b}.json`));
const vo=({correctness:c,on_topic:o,delivery:d})=>c===0||o===0?'wrong':(c===2&&o===2&&d>=1)?'acceptable':'weak';
const rows=Object.entries(map).map(([k,m])=>({...m,k,v:vo(V[k]),c:V[k].correctness,o:V[k].on_topic,d:V[k].delivery}));
const out={};
for(const L of ['ORIG','MOVED']){const r=rows.filter(x=>x.layout===L);const cnt=s=>r.filter(x=>x.v===s).length;
 const sets=[0,1,2].map(n=>r.filter(x=>x.n===n&&x.v==='acceptable').length);
 out[L]={n:r.length,acc:cnt('acceptable'),weak:cnt('weak'),wrong:cnt('wrong'),meanC:+(r.reduce((a,x)=>a+x.c,0)/r.length).toFixed(3),meanD:+(r.reduce((a,x)=>a+x.d,0)/r.length).toFixed(3),sets,spread:Math.max(...sets)-Math.min(...sets)}}
const thr=Math.max(2,out.ORIG.spread*Math.sqrt(3));
out.threshold=+thr.toFixed(2);out.pass=out.MOVED.acc>=out.ORIG.acc-thr&&out.MOVED.wrong<=out.ORIG.wrong;
const ids=[...new Set(rows.map(x=>x.id))];out.items=ids.map(id=>{const f=(L)=>rows.filter(x=>x.id===id&&x.layout===L);const a=f('ORIG'),b=f('MOVED');return{id,o:a.filter(x=>x.v==='acceptable').length,m:b.filter(x=>x.v==='acceptable').length,oc:+(a.reduce((s,x)=>s+x.c,0)/3).toFixed(2),mc:+(b.reduce((s,x)=>s+x.c,0)/3).toFixed(2),ow:a.filter(x=>x.v==='wrong').length,mw:b.filter(x=>x.v==='wrong').length}});
out.emptyClean=rows.filter(x=>x.emptyAfterClean).map(x=>`${x.id}/${x.layout}/${x.n}:${x.v}`);
fs.writeFileSync('tally.json',JSON.stringify(out,null,1));
console.log(JSON.stringify({ORIG:out.ORIG,MOVED:out.MOVED,thr:out.threshold,pass:out.pass,emptyClean:out.emptyClean}));
console.log(out.items.filter(x=>x.o!==x.m||x.ow||x.mw).map(x=>`${x.id} acc ${x.o}->${x.m} meanC ${x.oc}->${x.mc} wrong ${x.ow}->${x.mw}`).join('\n'));
console.log('focus',JSON.stringify(out.items.filter(x=>['EF01','RH19','EF03'].includes(x.id))));
