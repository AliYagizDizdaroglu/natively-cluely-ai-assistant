import fs from 'node:fs';const [r,a,b]=process.argv.slice(2);const t=JSON.parse(fs.readFileSync(r+'/interview60.timeline.json'));const it=Object.fromEntries(t.items.map(i=>[i.id,i]));
const s=it[a].playedAt-500,e=it[b].playedAt+it[b].clipSecs*1000+9000;const rows=[];
for(const i of t.items)if(i.playedAt>=s&&i.playedAt<=e){rows.push([i.playedAt,'>>> '+i.id+' starts']);rows.push([i.playedAt+i.clipSecs*1000,'<<< '+i.id+' ends'])}
for(const l of fs.readFileSync(r+'/verbal-diag.log','utf8').split('\n')){const m=l.match(/^\[(20[^\]]+Z)\] (.*)/);if(!m)continue;const x=Date.parse(m[1]);if(x<s||x>e)continue;rows.push([x,m[2].replace(/"[^"]*"/g,q=>q.length>24?`"…${q.length}"`:q).replace(/\b(text|q|question|heard|answer|line)=(?!["\d])[^|]{25,}/g,'$1=…').slice(0,190)])}
rows.sort((x,y)=>x[0]-y[0]);for(const [x,l] of rows)console.log(((x-it[a].playedAt)/1000).toFixed(1).padStart(6),l);
