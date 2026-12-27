// q4-default §5 (2026-12-19, throwaway): measure what llama-server REALLY costs per load-mode variant in the user's setup
// (Chrome open + NVIDIA Broadcast eye contact with the q4-1210 camera reader running). No app. Port 8091 (not the app's).
// Per variant: start, wait /health (240 s cap), 5 short chat requests (first token ms), sample every 2 s: system commit, Available RAM,
// VRAM used/free, llama-server private bytes + working set. Safety: kill at once if commit passes 93% of the limit.
// Usage: node m5.mjs V0 V1 ...   (variants below). Writes m5.<variant>.json. Prints names and numbers only.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { FFMPEG, CAM, BC_LOGS } from '../q4-1210/night/config.mjs';
import { effectStateFromLog, newestLog } from '../q4-1210/night/harness.mjs';

const HOME = 'C:/Users/sotka';
const EXE = `${HOME}/natively-models/llama.cpp/b13016/llama-server.exe`;
const MODEL = `${HOME}/natively-models/dl-1207gsq/Qwen4-35B-A3B-GSQ-RCO-Q2_K_XL-00001-of-00002.gguf`;
const PORT = 8091;
const BASE = ['-m', MODEL, '-ngl', '99', '-c', '16384', '-fa', 'on', '-b', '2048', '-ub', '1024', '-np', '1', '--jinja', '--port', String(PORT)];
const V = {
  V0: [...BASE, '--cache-ram', '24576', '-lm', 'none'],             // today's app args (llamaServer.ts llamaArgs)
  V1: [...BASE, '--cache-ram', '24576', '-lm', 'none', '--no-host'],
  V2: [...BASE, '--cache-ram', '24576', '-lm', 'dio'],
  V3: [...BASE, '--cache-ram', '24576', '-lm', 'mmap'],
  V4: [...BASE, '--cache-ram', '0', '-lm', 'none'],
  V5: [...BASE, '--cache-ram', '24576', '-lm', 'mmap', '--lazy-mode', 'on'],
  V6: [...BASE, '--cache-ram', '24576', '-lm', 'none', '--lazy-mode', 'on'],
  V7: [...BASE, '--cache-ram', '24576', '-lm', 'mmap', '--lazy-mode', 'off'],
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (cmd) => execFileSync('powershell', ['-NoProfile', '-Command', cmd], { encoding: 'utf8', timeout: 30000 }).trim();
const sample = (pid) => {
  const o = ps(`$c=(Get-Counter '\\Memory\\Committed Bytes','\\Memory\\Commit Limit','\\Memory\\Available MBytes').CounterSamples; $p=Get-Process -Id ${pid} -ErrorAction SilentlyContinue; "$([math]::Round($c[0].CookedValue/1MB)) $([math]::Round($c[1].CookedValue/1MB)) $([math]::Round($c[2].CookedValue)) $(if($p){[math]::Round($p.PrivateMemorySize64/1MB)}else{-1}) $(if($p){[math]::Round($p.WorkingSet64/1MB)}else{-1})"`).split(/\s+/).map(Number);
  const [vu, vf] = execFileSync('nvidia-smi', ['--query-gpu=memory.used,memory.free', '--format=csv,noheader,nounits'], { encoding: 'utf8' }).trim().split(',').map((s) => Number(s.trim()));
  return { t: Date.now(), commit: o[0], limit: o[1], availMB: o[2], privMB: o[3], wsMB: o[4], vu, vf };
};
async function firstToken(q) {
  const t0 = Date.now();
  const r = await fetch(`http://127.0.0.1:${PORT}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: q }], stream: true, max_tokens: 60, chat_template_kwargs: { enable_thinking: false } }) });
  const rd = r.body.getReader(); let first = -1, n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (first < 0 && /"content":"[^"]/.test(new TextDecoder().decode(value))) first = Date.now() - t0; }
  return { firstMs: first, totalMs: Date.now() - t0, bytes: n };
}
const effect = () => { const f = newestLog(BC_LOGS); return f ? effectStateFromLog(fs.readFileSync(f, 'utf8')) : 'unknown'; };

const cam = spawn(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-f', 'dshow', '-rtbufsize', '64M', '-framerate', '30', '-i', `video=${CAM.device}`, '-f', 'null', '-'], { stdio: 'ignore' });
await sleep(8000);
console.log('eye contact:', effect());
for (const name of process.argv.slice(2)) {
  if (!V[name]) { console.log(`unknown variant ${name}`); continue; }
  const before = sample(process.pid);
  const p = spawn(EXE, V[name], { stdio: 'ignore' });
  const rows = []; let ready = -1, killed = '';
  const t0 = Date.now();
  const watch = setInterval(() => { try { const s = sample(p.pid); rows.push(s); if (s.commit > 0.93 * s.limit && !killed) { killed = `commit ${s.commit} > 93%`; p.kill(); } } catch { /* sample failed */ } }, 2000);
  while (Date.now() - t0 < 240000 && !killed) { try { const h = await fetch(`http://127.0.0.1:${PORT}/health`); if (h.ok) { ready = Date.now() - t0; break; } } catch { /* not up */ } await sleep(1000); }
  const reqs = [];
  if (ready >= 0) for (const q of ['Say hello.', 'What is a hash map?', 'Name three sorting algorithms.', 'What is TCP?', 'Define recursion.']) { try { reqs.push(await firstToken(q)); } catch (e) { reqs.push({ firstMs: -1, err: String(e.cause?.code ?? e.message), alive: p.exitCode === null }); } }
  await sleep(4000);
  clearInterval(watch); p.kill(); await sleep(15000);
  const after = sample(process.pid);
  const peak = (k) => Math.max(...rows.map((r) => r[k])), low = (k) => Math.min(...rows.map((r) => r[k]));
  const out = { name, args: V[name].filter((a) => a !== MODEL), before, after, readyMs: ready, killed, reqs, commitPeak: peak('commit'), commitDelta: peak('commit') - before.commit, privPeak: peak('privMB'), wsPeak: peak('wsMB'), availLow: low('availMB'), vramUsedPeak: peak('vu'), vramFreeLow: low('vf'), effect: effect(), samples: rows.length };
  fs.writeFileSync(`m5.${name}.json`, JSON.stringify({ ...out, rows }, null, 1));
  console.log(`${name}: ready ${ready} ms ${killed ? 'KILLED ' + killed : ''} | commit before ${before.commit} peak ${out.commitPeak} (+${out.commitDelta}) of ${before.limit} | llama priv ${out.privPeak} ws ${out.wsPeak} MB | avail low ${out.availLow} MB | vram peak ${out.vramUsedPeak} free low ${out.vramFreeLow} | first token ${reqs.map((r) => r.firstMs).join('/')} ms | eye ${out.effect}`);
}
cam.kill();
