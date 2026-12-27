const all=require('./all-rows.json');
for(const a of Object.keys(all)){const c={};for(const r of all[a])for(const [k,v] of Object.entries(r.checks||{}))if(!v){c[k]=(c[k]||[]);c[k].push(r.id+'.'+r.rep)}
console.log(a,JSON.stringify(c));
console.log(a,'over60w',all[a].filter(r=>r.words>60).length,'/',all[a].length,' >70w',all[a].filter(r=>r.words>70).length);}
