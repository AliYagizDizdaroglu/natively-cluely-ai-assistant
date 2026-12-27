// Probe 2026-11-11 (lab only): is the slow-down heat, power cap, or nothing? Back-to-back long generations (no cooling)
// while nvidia-smi samples every 1 s DURING them: temp, SM clock, power, and the driver's own clock-event (throttle) flags.
// Each request prints its decode tok/s and its window; the sampler CSV is summarised per request window (busy samples only).
import fs from 'fs';
import { spawn } from 'child_process';
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const C = JSON.parse(fs.readFileSync(`${MAIN}/electron/test/golden/interview60.runs/2026-11-04T12-59-46-b1-final/interview60.prompts.json`, 'utf8'));
const OUT = new URL('./throttle-samples.csv', import.meta.url);
const F = 'timestamp,temperature.gpu,clocks.sm,power.draw,utilization.gpu,clocks_event_reasons.sw_power_cap,clocks_event_reasons.hw_slowdown,clocks_event_reasons.hw_thermal_slowdown,clocks_event_reasons.sw_thermal_slowdown,clocks_event_reasons.hw_power_brake_slowdown';
const smi = spawn('nvidia-smi', [`--query-gpu=${F}`, '--format=csv,noheader,nounits', '-lms', '1000']);
const rows = []; let buf = '';
smi.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { rows.push({ t: Date.now(), v: buf.slice(0, i).split(',').map((s) => s.trim()) }); buf = buf.slice(i + 1); } });
const opts = { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, num_ctx: 16384, num_batch: 2048, num_predict: 500 };
const ids = Object.keys(C).slice(0, 8);
console.log('req  id    tok   tok/s  | busy samples: temp max, SM MHz min/med, power W med, flags seen (pwrcap/hwslow/hwtherm/swtherm/brake)');
for (const [n, id] of ids.entries()) {
    const { system, user } = C[id]; const t0 = Date.now();
    const j = await (await fetch('http://127.0.0.1:11434/api/chat', { method: 'POST', body: JSON.stringify({ model: 'qwen3.8-27b:ud-q3_k_xl', stream: false, think: false, keep_alive: '5m', options: opts, messages: [{ role: 'system', content: system }, { role: 'user', content: `${user}\n\n(Answer in full detail, at least 300 words.)` }] }) })).json();
    const t1 = Date.now();
    const evalStart = t1 - j.eval_duration / 1e6;   // only the generation phase
    const w = rows.filter((r) => r.t >= evalStart && r.t <= t1 && Number(r.v[4]) > 50);
    const num = (k) => w.map((r) => Number(r.v[k])).sort((a, b) => a - b);
    const flags = [5, 6, 7, 8, 9].map((k) => w.filter((r) => r.v[k] === 'Active').length).join('/');
    const clk = num(2), pw = num(3);
    console.log(`${String(n).padStart(3)}  ${id.padEnd(5)} ${String(j.eval_count).padStart(4)}  ${(j.eval_count / (j.eval_duration / 1e9)).toFixed(1).padStart(5)}  | ${w.length} s: ${Math.max(...num(1))} C, ${clk[0]}/${clk[clk.length >> 1]} MHz, ${pw[pw.length >> 1]} W, flags ${flags}`);
}
smi.kill();
fs.writeFileSync(OUT, rows.map((r) => `${r.t},${r.v.join(',')}`).join('\n'));
await fetch('http://127.0.0.1:11434/api/generate', { method: 'POST', body: JSON.stringify({ model: 'qwen3.8-27b:ud-q3_k_xl', keep_alive: 0 }) });
