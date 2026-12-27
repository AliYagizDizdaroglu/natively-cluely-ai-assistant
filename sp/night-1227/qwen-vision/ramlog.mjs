// available physical RAM (MB) every 500 ms -> out/ram.csv ; stops at the hard stop or when out/ram.stop exists
import fs from 'node:fs';import os from 'node:os';
fs.appendFileSync('pids.txt',`${new Date().toISOString()} ramlog node pid=${process.pid}\n`);
setInterval(()=>{if(fs.existsSync('out/ram.stop')||Date.now()>new Date(2026,11,27,10,15).getTime())process.exit(0);fs.appendFileSync('out/ram.csv',`${new Date().toISOString()},${Math.round(os.freemem()/1048576)}\n`);},500);
