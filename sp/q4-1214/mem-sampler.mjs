// q4-1214 D2 (lab): samples free RAM (os.freemem) and GPU memory/utilisation (nvidia-smi) every N seconds into a CSV,
// so a flight or lab test can report its memory LOW POINT. Started beside a run by hand; it does not touch the app.
//   node mem-sampler.mjs <out.csv> [intervalSec=5] [maxMinutes=120]     stop early: create <out.csv>.stop
// On exit it prints: samples, free RAM min, GPU used max / total, GPU util max.
import fs from 'fs'; import os from 'os'; import { execFileSync } from 'child_process';
const [out, ivArg = '5', maxArg = '120'] = process.argv.slice(2);
if (!out) { console.error('usage: node mem-sampler.mjs <out.csv> [intervalSec] [maxMinutes]'); process.exit(2); }
const iv = Number(ivArg) * 1000, until = Date.now() + Number(maxArg) * 60000;
if (!(iv >= 1000) || !(until > Date.now())) { console.error('REFUSED: interval must be >= 1 s and maxMinutes > 0'); process.exit(2); }
fs.writeFileSync(out, 'iso,freeRamGB,gpuUsedMB,gpuTotalMB,gpuUtilPct\n');
const gpu = () => {
    try {
        const s = execFileSync('nvidia-smi', ['--query-gpu=memory.used,memory.total,utilization.gpu', '--format=csv,noheader,nounits'], { encoding: 'utf8', timeout: 4000, windowsHide: true });
        const [u, t, p] = s.trim().split('\n')[0].split(',').map((x) => Number(x.trim()));
        return [u, t, p].every(Number.isFinite) ? [u, t, p] : null;
    } catch { return null; }
};
let n = 0, ramMin = Infinity, gpuMax = -1, gpuTotal = null, utilMax = -1, gpuFails = 0;
const tick = () => {
    const ram = os.freemem() / 2 ** 30, g = gpu();
    if (!g) gpuFails++; else { gpuMax = Math.max(gpuMax, g[0]); gpuTotal = g[1]; utilMax = Math.max(utilMax, g[2]); }
    ramMin = Math.min(ramMin, ram); n++;
    fs.appendFileSync(out, `${new Date().toISOString()},${ram.toFixed(2)},${g ? g.join(',') : ',,'}\n`);
};
const finish = () => {
    console.log(`samples ${n} | free RAM min ${ramMin.toFixed(2)} GB | GPU used max ${gpuMax} / ${gpuTotal} MB | GPU util max ${utilMax}% | GPU read failures ${gpuFails}`);
    process.exit(0);
};
tick();
const h = setInterval(() => { if (Date.now() > until || fs.existsSync(`${out}.stop`)) { clearInterval(h); finish(); } else tick(); }, iv);
