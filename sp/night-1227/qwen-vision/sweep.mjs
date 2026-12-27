// Memory sweep with Broadcast + the real-camera call page running (muted, nothing played). node sweep.mjs <name...>
// Per setting: VRAM idle / load peak / image peak, shared (paged-out) GPU memory, min available RAM, text ttft + tok/s (20 recorded prompts,
// the first 10 = the earlier set), image ttft (8 screens). Numbers only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import * as L from './lib.mjs';
import { TASKS } from './tasks.mjs';

const P = L.prompts();
const WARM = 'INTERVIEWER JUST SAID:\nWe run a service that consumes events from a message queue and writes them to a relational database. '
  + 'Messages can be delivered more than once and arrive out of order. How would you make the consumer idempotent, and what would you do about ordering?';
const texts = ['b1', 'h40d', 's50m'].flatMap((r) => Object.entries(JSON.parse(fs.readFileSync(path.join(L.HERE, `../../q4-1206/harness/data/prompts.${r}.json`), 'utf8'))).map(([id, p]) => ({ id: `${r}:${id}`, ...p })));
const step = Math.floor(texts.length / 10);
const TEXT = [...Array.from({ length: 10 }, (_, i) => texts[i * step]), ...Array.from({ length: 10 }, (_, i) => texts[i * step + 5])];
const ask = (i) => L.chat(L.cueRuleToUser(TEXT[i].system, TEXT[i].user, P.CUE_RULE));
const warmUp = () => L.chat({ ...L.cueRuleToUser(P.verbal, WARM, P.CUE_RULE), sampling: { ...L.APP_SAMPLING, max_tokens: 1 } });
export const CONFIGS = {
  base: { mmproj: false }, proj: {}, moe1: { extra: ['--n-cpu-moe', '1'] }, moe2: { extra: ['--n-cpu-moe', '2'] }, moe3: { extra: ['--n-cpu-moe', '3'] }, moe4: { extra: ['--n-cpu-moe', '4'] },
  ctx8: { ctx: '8192' }, ub512: { extra: ['-ub', '512'] },
};
CONFIGS.ctx8ub = { ctx: '8192', extra: ['-ub', '512'] };
const cpuSnap = () => os.cpus().reduce((a, c) => { const t = Object.values(c.times).reduce((x, y) => x + y, 0); return { idle: a.idle + c.times.idle, total: a.total + t }; }, { idle: 0, total: 0 });
const busy = (a, b) => Math.round(100 * (1 - (b.idle - a.idle) / (b.total - a.total)));
// other sessions run test suites on this PC: wait for a quiet CPU (<= 30% over 8 s, at most 8 min) so settings compare like with like
async function quiet() { const t0 = Date.now(); for (;;) { const a = cpuSnap(); await L.sleep(8000); const p = busy(a, cpuSnap()); if (p <= 30 || Date.now() - t0 > 180000) return p; await L.sleep(15000); } }
const LOGS = 'C:/ProgramData/NVIDIA Corporation/NVIDIA Broadcast/logs/';
const bcLog = () => { const f = fs.readdirSync(LOGS).filter((x) => /ClientCore_log.*_info/.test(x)).sort().pop(); const t = fs.readFileSync(LOGS + f, 'latin1'); return { streaming: [...t.matchAll(/active state \d --> (\d)/g)].pop()?.[1] === '1', eye: [...t.matchAll(/EffectCombinationUpdate \| end \| status=0 count=\d+ effects=\[([^\]]*)\]/g)].pop()?.[1] ?? '' }; };
// the call is real only if the page reported in the last 12 s AND Broadcast says it is streaming with the eye-contact effect
const callOk = async () => { const h = await health(), b = bcLog(); return !!h?.last && Date.now() - h.last.t < 12000 && b.streaming && /EC:1/.test(b.eye); };
let minRam = 1e12;
const ramT = setInterval(() => { minRam = Math.min(minRam, os.freemem()); }, 250); ramT.unref();
const shared = (pid) => { try { return Math.round(Number(execFileSync('powershell', ['-NoProfile', '-Command', `((Get-Counter '\\GPU Process Memory(pid_${pid}_*)\\Shared Usage').CounterSamples | Measure-Object CookedValue -Sum).Sum`], { encoding: 'utf8' }).trim()) / 1048576); } catch { return null; } };
const llamaPid = () => Number(/started llama-server pid=(\d+)/.exec(fs.readFileSync(path.join(L.HERE, 'pids.txt'), 'utf8').trim().split('\n').filter((l) => l.includes('started llama-server')).pop())[1]);

// who listens on 8099: the call is only mine if it is the server this run spawned (another job used the port at 05:36-05:40)
const owner = () => Number(execFileSync('netstat', ['-ano', '-p', 'TCP'], { encoding: 'utf8' }).split('\n').find((l) => /127\.0\.0\.1:8099\s+\S+\s+LISTENING/.test(l))?.trim().split(/\s+/).pop() ?? 0);
const health = async () => { try { return (await (await fetch('http://127.0.0.1:8099/health')).json()); } catch { return null; } };
let call = null;
async function startCall() {
  for (let i = 0; owner(); i++) { if (i === 0) console.log('port 8099 busy, waiting'); if (i > 60) throw new Error('port 8099 stays busy'); await L.sleep(10000); }
  const env = { ...process.env }; delete env.QV_HEADED;
  call = spawn(process.execPath, [path.join(L.HERE, 'call', 'server.mjs')], { env, stdio: ['ignore', fs.openSync(path.join(L.HERE, 'call', 'call-real.log'), 'w'), 'ignore'] });
  fs.appendFileSync(path.join(L.HERE, 'pids.txt'), `call server pid=${call.pid}\n`);
  for (let i = 0; i < 80; i++) { await L.sleep(500); if ((await health())?.last?.state === 'connected') break; }
  await L.sleep(12000);
  if (owner() !== call.pid) throw new Error('port 8099 is not held by my call server');
  const h = await health();
  console.log('call', h?.last?.state, 'outFps', h?.last?.outFps, 'camera', /camera Camera \(NVIDIA Broadcast\)/.test(fs.readFileSync(path.join(L.HERE, 'call', 'call-real.log'), 'utf8')) ? 'BROADCAST' : 'OTHER');
  if (h?.last?.state !== 'connected') throw new Error('call did not connect');
}
export const stopCall = () => { if (call) { spawnSync('taskkill', ['/F', '/T', '/PID', String(call.pid)]); fs.appendFileSync(path.join(L.HERE, 'pids.txt'), `stopped call server tree pid=${call.pid}\n`); call = null; } };
process.on('exit', stopCall);

async function measure(name) {
  const c = CONFIGS[name];
  await L.stopServer(); const cpuBefore = await quiet(); await startCall(); const callStartOk = await callOk();
  const before = L.vramNow(); minRam = os.freemem(); const ramBefore = os.freemem();
  const s = L.vramSampler(); await L.sleep(500); s.take();
  let load;
  try { load = await L.startServer({ ...c, tag: `sw-${name}` }); } catch (e) { console.log(name, 'LOAD FAILED', e.message.slice(0, 80)); s.stop(); return; }
  await L.sleep(1000); const loadPeak = s.take();
  await warmUp(); await L.sleep(3000); s.take(); await L.sleep(3000); const idle = s.take();
  const cpu0 = cpuSnap(); const t = []; for (let i = 0; i < TEXT.length; i++) { const r = await ask(i); const { text, ...n } = r; t.push({ ...n, chars: text.length }); }
  const cpuText = busy(cpu0, cpuSnap()); await L.sleep(400); const textPeak = s.take();
  const img = []; if (c.mmproj !== false) for (let i = 0; i < 8; i++) { const { row } = await L.screen(TASKS[[0, 3, 10, 13, 20, 22, 23, 25][i]], P); img.push(row); }
  await L.sleep(400); const imgPeak = img.length ? s.take() : null;
  const sharedMiB = shared(llamaPid()), h = await health();
  s.stop();
  const callEndOk = await callOk() && owner() === call?.pid; stopCall(); await L.sleep(1500);
  const o = { name, at: new Date().toTimeString().slice(0, 8), cpuBefore, cpuText, callOk: callStartOk && callEndOk, before, loadMs: load.loadMs, loadPeak, idle, textPeak, imgPeak, sharedMiB, ramBeforeMB: Math.round(ramBefore / 1048576), ramMinMB: Math.round(minRam / 1048576), callFps: h?.last?.outFps,
    ttft50: L.q(t.map((r) => r.ttft), .5), ttft90: L.q(t.map((r) => r.ttft), .9), tps50: L.q(t.map((r) => r.tps), .5), empty: t.filter((r) => !r.chars).length + img.filter((r) => !r.chars).length,
    img50: L.q(img.map((r) => r.ttft), .5), img90: L.q(img.map((r) => r.ttft), .9), imgTotal50: L.q(img.map((r) => r.total), .5), imgPass: `${img.filter((r) => r.pass).length}/${img.filter((r) => r.pass !== undefined).length}` };
  L.record('sweepB.jsonl', o); for (const r of t) L.record('sweepB-text.jsonl', { name, ...r }); for (const r of img) L.record('sweepB-img.jsonl', { name, ...r });
  console.log(JSON.stringify(o));
}
console.log('== no call, vram', JSON.stringify(L.vramNow()), 'ramMB', Math.round(os.freemem() / 1048576));
for (const n of process.argv.slice(2)) await measure(n);
await L.stopServer(); stopCall();
console.log('done', new Date().toTimeString().slice(0, 8));
process.exit(0);
