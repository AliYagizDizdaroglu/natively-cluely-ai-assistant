// node speed.mjs <perc files>: first word (ms after the true end) p50/p90: all, noise (C), by who was shown. Calibrated on g1 = 748/6286, noise 3975/8275.
import fs from 'node:fs';const q=(a,p)=>a.length?a[Math.min(a.length-1,Math.ceil(a.length*p)-1)]:null;
for(const f of process.argv.slice(2)){const G={all:[],noise:[],live:[],pipeline:[]};for(const l of fs.readFileSync(f,'utf8').split('\n')){const id=l.match(/^([A-F]\d\d) (EASY|HARD)/);const m=l.match(/(live|pipeline|\S+) first (-?\d+)/);if(!id||!m)continue;const v=+m[2];G.all.push(v);if(id[1][0]==='C')G.noise.push(v);(G[m[1]]??=[]).push(v)}
console.log(f.replace(/.*perc\./,'').slice(20,-4).padEnd(8),Object.entries(G).map(([k,a])=>{a.sort((x,y)=>x-y);return `${k} n=${a.length} ${q(a,.5)}/${q(a,.9)}`}).join(' | '))}
