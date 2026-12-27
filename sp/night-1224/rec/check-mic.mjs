// node check-mic.mjs <label>: did the mic come back after mic-stall? Times are seconds after the first mic chunk line / meeting start. Numbers only.
import fs from 'node:fs';import path from 'node:path';const O=path.join(import.meta.dirname,'out',process.argv[2]),F=JSON.parse(fs.readFileSync(O+'/facts.json')),L=fs.readFileSync(O+'/m1.debug.log','utf8').split('\n');
const t=l=>Date.parse(l.slice(0,24)),m=L.find(l=>/Starting Meeting/.test(l)),t0=t(m),rel=l=>((t(l)-t0)/1000).toFixed(1);
for(const l of L)if(/MicRecovery|[Dd]rill|state meeting=|capture error/.test(l))console.log(rel(l),l.slice(25).replace(/meeting=\S+/,'').slice(0,150));
const D=F.newDirs.map(d=>path.join(process.env.LOCALAPPDATA,'natively/interviews',d)),j=JSON.parse(fs.readFileSync(D[0]+'/manifest.json'));console.log('me track',JSON.stringify(j.tracks.me),'\nfolder',F.newDirs,'stop to filed',F.archivedMs,F.error??'');
const b=fs.readFileSync(D[0]+'/audio/me.wav'),o=b.indexOf('data',12,'ascii')+8,s=16000*5*2;let r=[];for(let i=o;i+s<=b.length;i+=s){let nz=0;for(let k=i;k<i+s;k+=2)if(b.readInt16LE(k)!==0)nz++;r.push(Math.round(nz/(s/2)*100));}console.log('% non-zero samples per 5 s of me.wav:',r.join(' '));
