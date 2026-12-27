// muse-1221 stage 1 (exploration, throwaway): speed + fit of Muse Glimmer 1.5 Q3_K_S vs Qwen4 GSQ Q2_K_XL on the SAME real app prompts,
// same setup (Broadcast eye contact via the q4-1210 camera reader; whatever else is open is logged by name), same order.
// Per arm: start llama-server on 8091, wait /health, warm-up, N b1 prompts (q4-1206 data, real captured app prompts), each streamed.
// Records: ready ms, first content token ms, think chars, eval tok/s, prompt tok/s, cached tokens; every 2 s: commit, Available RAM,
// llama private/WS, VRAM used/free. Kill at commit > 93% of the limit. Prints ids and numbers only (never prompt/answer text).
// Usage: node stage1.mjs <ARM> [N]   ARM = MUSE | QWEN4   -> out/<ARM>.json
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { FFMPEG, CAM, BC_LOGS } from '../../q4-1210/night/config.mjs';
import { effectStateFromLog, newestLog } from '../../q4-1210/night/harness.mjs';

const M = 'C:/Users/sotka/natively-models';
const PORT = 8091;
const COMMON = ['-ngl', '99', '-c', '16384', '-fa', 'on', '-b', '2048', '-ub', '1024', '-np', '1', '--cache-ram', '24576', '--jinja', '-lm', 'none', '--port', String(PORT)];
const ARMS = {
  // Qwen4 exactly as the app runs it (llamaServer.ts llamaArgs) and as the q4-1206 client calls it (thinking off).
  QWEN4: { exe: `${M}/llama.cpp/b13016/llama-server.exe`, model: `${M}/dl-1207gsq/Qwen4-35B-A3B-GSQ-RCO-Q2_K_XL-00001-of-00002.gguf`,
    body: { chat_template_kwargs: { enable_thinking: false, reasoning_effort: 'off' }, temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, min_p: 0, repeat_penalty: 1.0 } },
  // Gemma 4: model card sampling; thinking off = enable_thinking false. --swa-full keeps the shared prompt prefix reusable (sliding-window model, see fix-1126 Inkling).
  GEMMA: { exe: `${M}/llama.cpp/b13572/llama-server.exe`, model: `${M}/gemma4-26b/gemma-4-26B-A4B-it-UD-Q3_K_XL.gguf`, extra: (process.env.GX ?? '--swa-full').split(' ').filter(Boolean),
    body: { chat_template_kwargs: { enable_thinking: false }, temperature: 1.0, top_p: 0.95, top_k: 64 } },
};
const arm = process.argv[2], N = Number(process.argv[3] ?? 15), TAG = process.argv[4] ?? arm;
if (!ARMS[arm]) throw new Error(`arm must be one of ${Object.keys(ARMS)}`);
const A = ARMS[arm];
for (const f of [A.exe, A.model]) if (!fs.existsSync(f)) throw new Error(`missing ${f}`);
const all = ['b1', 'h40d', 's50m'].flatMap((r) => Object.entries(JSON.parse(fs.readFileSync(`../../q4-1206/harness/data/prompts.${r}.json`, 'utf8'))).map(([id, p]) => [`${r}:${id}`, p]));
const ids = all.map((x) => x[0]), prompts = all.map((x) => x[1]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (cmd) => execFileSync('powershell', ['-NoProfile', '-Command', cmd], { encoding: 'utf8', timeout: 30000 }).trim();
const sample = (pid) => {
  const o = ps(`$c=(Get-Counter '\\Memory\\Committed Bytes','\\Memory\\Commit Limit','\\Memory\\Available MBytes').CounterSamples; $p=Get-Process -Id ${pid} -ErrorAction SilentlyContinue; "$([math]::Round($c[0].CookedValue/1MB)) $([math]::Round($c[1].CookedValue/1MB)) $([math]::Round($c[2].CookedValue)) $(if($p){[math]::Round($p.PrivateMemorySize64/1MB)}else{-1}) $(if($p){[math]::Round($p.WorkingSet64/1MB)}else{-1})"`).split(/\s+/).map(Number);
  const [vu, vf] = execFileSync('nvidia-smi', ['--query-gpu=memory.used,memory.free', '--format=csv,noheader,nounits'], { encoding: 'utf8' }).trim().split(',').map((s) => Number(s.trim()));
  return { t: Date.now(), commit: o[0], limit: o[1], availMB: o[2], privMB: o[3], wsMB: o[4], vu, vf };
};
const effect = () => { const f = newestLog(BC_LOGS); return f ? effectStateFromLog(fs.readFileSync(f, 'utf8')) : 'unknown'; };
async function ask(system, user, maxTokens) {
  const t0 = Date.now();
  const payload = JSON.stringify({ stream: true, max_tokens: maxTokens, cache_prompt: true, timings_per_token: false, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], ...A.body });
  const res = await new Promise((ok, bad) => { const rq = http.request({ host: '127.0.0.1', port: PORT, path: '/v1/chat/completions', method: 'POST', agent: false, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) } }, ok); rq.on('error', bad); rq.end(payload); });
  const dec = new TextDecoder(); let text = ''; let buf = '', first = -1, firstThink = -1, think = 0, chars = 0, finish = null, timings = null;
  for await (const value of res) {
    buf += dec.decode(value, { stream: true });
    let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line.startsWith('data:')) continue; const d = line.slice(5).trim(); if (d === '[DONE]') continue;
      let j; try { j = JSON.parse(d); } catch { continue; } const ch = j.choices?.[0];
      const rc = ch?.delta?.reasoning_content || ''; if (rc) { think += rc.length; if (firstThink < 0) firstThink = Date.now() - t0; }
      const c = ch?.delta?.content || ''; if (c) { text += c; chars += c.length; if (first < 0 && c.trim()) first = Date.now() - t0; }
      if (ch?.finish_reason) finish = ch.finish_reason; if (j.timings) timings = j.timings; }
  }
  return { text, firstMs: first, firstThinkMs: firstThink, totalMs: Date.now() - t0, thinkChars: think, chars, finish,
    promptN: timings?.prompt_n ?? null, cacheN: timings?.cache_n ?? null, promptTps: timings ? Math.round(timings.prompt_per_second) : null, evalN: timings?.predicted_n ?? null, evalTps: timings ? Math.round(timings.predicted_per_second) : null };
}

fs.mkdirSync('out', { recursive: true });
const open = ps("Get-Process | ? { $_.MainWindowTitle } | % ProcessName | Sort-Object -Unique").split(/\s+/).filter(Boolean);
const cam = spawn(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-f', 'dshow', '-rtbufsize', '64M', '-framerate', '30', '-i', `video=${CAM.device}`, '-f', 'null', '-'], { stdio: 'ignore' });
await sleep(8000);
const before = sample(process.pid), eyeBefore = effect();
const log = fs.openSync(`out/${TAG}.server.log`, 'w');
const p = spawn(A.exe, ['-m', A.model, ...COMMON, ...(A.extra ?? [])], { stdio: ['ignore', log, log] });
let killed = ''; const RJ = `out/${TAG}.rows.jsonl`; fs.writeFileSync(RJ, '');
const smp = spawn(process.execPath, ['sampler.mjs', String(p.pid), RJ], { stdio: 'ignore' });
const readRows = () => fs.readFileSync(RJ, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const watch = setInterval(() => { const r = readRows().at(-1); if (r && r.commit > 0.93 * r.limit && !killed) { killed = `commit ${r.commit} > 93%`; p.kill(); } }, 2000);
const t0 = Date.now(); let ready = -1;
while (Date.now() - t0 < 300000 && !killed && p.exitCode === null) { try { if ((await fetch(`http://127.0.0.1:${PORT}/health`)).ok) { ready = Date.now() - t0; break; } } catch { /* not up */ } await sleep(1000); }
const reqs = [];
if (ready >= 0) {
  try { reqs.push({ id: 'warm', ...(await ask('You are a helpful assistant.', 'Say OK.', 16)) }); } catch (e) { reqs.push({ id: 'warm', err: String(e.cause?.code ?? e.message) }); }
  for (let k = 0; k < Math.min(N, prompts.length); k++) {
    try { reqs.push({ id: ids[k], ...(await ask(prompts[k].system, prompts[k].user, 1024)) }); } catch (e) { reqs.push({ id: ids[k], err: String(e.cause?.code ?? e.message), alive: p.exitCode === null }); }
    const r = reqs.at(-1); console.log(`${arm} ${r.id}: first ${r.firstMs} ms, think ${r.thinkChars} ch, out ${r.chars} ch, eval ${r.evalTps} tok/s, prompt ${r.promptTps} tok/s (n ${r.promptN}, cached ${r.cacheN}) ${r.finish ?? r.err ?? ''}`);
  }
}
const eyeDuring = effect();
clearInterval(watch); p.kill(); cam.kill(); smp.kill(); await sleep(10000); const rows = readRows();
const after = sample(process.pid);
const pk = (k) => Math.max(...rows.map((r) => r[k])), lo = (k) => Math.min(...rows.map((r) => r[k]));
const qs = reqs.filter((r) => r.id !== 'warm' && r.firstMs >= 0).map((r) => r.firstMs).sort((a, b) => a - b);
const q = (f) => qs.length ? qs[Math.min(qs.length - 1, Math.ceil(f * qs.length) - 1)] : null;
const sum = { arm, n: qs.length, errors: reqs.filter((r) => r.err).length, empty: reqs.filter((r) => r.id !== 'warm' && !r.err && r.chars === 0).length, readyMs: ready, killed,
  firstP50: q(0.5), firstP90: q(0.9), evalTpsMed: (() => { const e = reqs.filter((r) => r.id !== 'warm' && r.evalTps).map((r) => r.evalTps).sort((a, b) => a - b); return e.length ? e[Math.floor(e.length / 2)] : null; })(),
  thinkCharsTotal: reqs.reduce((s, r) => s + (r.thinkChars || 0), 0), commitBefore: before.commit, commitPeak: pk('commit'), commitDelta: pk('commit') - before.commit, limit: before.limit,
  privPeak: pk('privMB'), availLow: lo('availMB'), vramUsedPeak: pk('vu'), vramFreeLow: lo('vf'), eyeBefore, eyeDuring, openApps: open, commitAfter: after.commit };
fs.writeFileSync(`out/${TAG}.json`, JSON.stringify({ sum, reqs, rows }, null, 1));
console.log('SUMMARY', JSON.stringify(sum));
