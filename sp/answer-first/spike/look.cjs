const all=require('./all-rows.json');
const arms=Object.keys(all);
const ids=process.argv.slice(2);
const list=ids.length?ids:[...new Set(all.C.map(r=>r.id))];
for(const id of list){
  console.log('## '+id+' '+all.C.find(r=>r.id===id).q);
  for(const a of arms) for(const r of all[a].filter(r=>r.id===id)) console.log(`  [${a}${r.rep}] ${r.words}w rs=${r.rs.share.toFixed(2)} ${r.rs.restating?'R':' '} | ${r.spoken.slice(0,ids.length?9999:110)}`);
}
