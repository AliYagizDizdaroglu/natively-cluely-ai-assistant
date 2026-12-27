// node ev.mjs <label> <id>: event names and times only, all strings longer than 24 chars cut to their length
import fs from 'node:fs';const [l,id]=process.argv.slice(2);for(const r of fs.readFileSync(`raw/${l}.jsonl`,'utf8').trim().split('\n').map(JSON.parse)){if(id&&r.id!==id)continue;console.log(JSON.stringify(r,(k,v)=>typeof v==='string'&&v.length>24?`<${v.length}>`:v).slice(0,1500));}
