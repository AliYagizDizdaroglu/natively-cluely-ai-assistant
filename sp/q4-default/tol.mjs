// q4-default step 2 (2026-12-22): +N GB ballast, LOADS x (start llama-server, warm-up, K real app prompts), eye contact on.
// Reuses the calibrated muse-1221 approach (sampler in its own process, node:http agent:false). Prints ids/numbers only.
// Usage: node tol.mjs <ballastGB> <loads> <promptsPerLoad>  -> tol.<GB>.json
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { FFMPEG, CAM, BC_LOGS } from '../q4-1210/night/config.mjs';
import { effectStateFromLog, newestLog } from '../q4-1210/night/harness.mjs';
const [GB, LOADS, K] = process.argv.slice(2).map(Number);
const M = 'C:/Users/sotka/natively-models', PORT = 8091;
const EXE = `${M}/llama.cpp/b13016/llama-server.exe`, MODEL = `${M}/dl-1207gsq/Qwen4-35B-A3B-GSQ-RCO-Q2_K_XL-00001-of-00002.gguf`;
const ARGS = ['-m', MODEL, '-ngl', '99', '-c', '16384', '-fa', 'on', '-b', '2048', '-ub', '1024', '-np', '1', '--cache-ram', '24576', '--jinja', '-lm', 'none', '--port', String(PORT)];
const BODY = { chat_template_kwargs: { enable_thinking: false, reasoning_effort: 'off' }, temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, min_p: 0, repeat_penalty: 1.0 };
const P = Object.entries(JSON.parse(fs.readFileSync('../q4-1206/harness/data/prompts.b1.json', 'utf8')));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const eye = () => { const f = newestLog(BC_LOGS); return f ? effectStateFromLog(fs.readFileSync(f, 'utf8')) : 'unknown'; };
async function ask(system, user, max) {
  const t0 = Date.now(), payload = JSON.stringify({ stream: true, max_tokens: max, cache_prompt: true, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], ...BODY });
  const res = await new Promise((ok, bad) => { const rq = http.request({ host: '127.0.0.1', port: PORT, path: '/v1/chat/completions', method: 'POST', agent: false, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) } }, ok); rq.on('error', bad); rq.end(payload); });
  const dec = new TextDecoder(); let buf = '', first = -1, chars = 0, tm = null;
  for await (const v of res) { buf += dec.decode(v, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l.startsWith('data:') || l.includes('[DONE]')) continue; let j; try { j = JSON.parse(l.slice(5)); } catch { continue; } const c = j.choices?.[0]?.delta?.content || ''; if (c) { chars += c.length; if (first < 0 && c.trim()) first = Date.now() - t0; } if (j.timings) tm = j.timings; } }
  return { firstMs: first, chars, cacheN: tm?.cache_n, evalTps: tm ? Math.round(tm.predicted_per_second) : null };
}
const frames = []; // [t, frame]
const cam = spawn(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-nostats', '-progress', 'pipe:1', '-f', 'dshow', '-rtbufsize', '64M', '-framerate', '30', '-i', `video=${CAM.device}`, '-f', 'null', '-'], { stdio: ['ignore', 'pipe', 'ignore'] });
cam.stdout.on('data', (d) => { for (const m of String(d).matchAll(/frame=\s*(\d+)/g)) frames.push([Date.now(), Number(m[1])]); });
let ballast = null;
if (GB) { ballast = spawn(process.execPath, ['ballast.mjs', String(GB)], { stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise((ok, bad) => { ballast.stdout.once('data', ok); ballast.once('exit', () => bad(new Error('ballast died'))); }); }
await sleep(8000);
const loads = []; let at = 0;
for (let n = 1; n <= LOADS; n++) {
  const R = `tol.${GB}.${n}.rows.jsonl`; fs.writeFileSync(R, '');
  const p = spawn(EXE, ARGS, { stdio: 'ignore' }), smp = spawn(process.execPath, ['../muse-1221/sampler.mjs', String(p.pid), R], { stdio: 'ignore' });
  const rows = () => fs.readFileSync(R, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  let killed = ''; const w = setInterval(() => { const r = rows().at(-1); if (r && r.commit > 0.93 * r.limit && !killed) { killed = `commit ${r.commit}`; p.kill(); } }, 2000);
  const t0 = Date.now(); let ready = -1;
  while (Date.now() - t0 < 240000 && !killed && p.exitCode === null) { try { if ((await fetch(`http://127.0.0.1:${PORT}/health`)).ok) { ready = Date.now() - t0; break; } } catch { /* not up */ } await sleep(500); }
  const reqs = []; let tw = Date.now();
  if (ready >= 0) { await ask(P[0][1].system, 'Say OK.', 16); tw = Date.now(); for (let k = 0; k < K; k++) { const [id, x] = P[at++ % P.length]; try { reqs.push({ id, ...(await ask(x.system, x.user, 1024)) }); } catch (e) { reqs.push({ id, err: String(e.code ?? e.message) }); } } }
  const f = frames.filter(([t]) => t >= tw), fps = f.length > 2 ? (1000 * (f.at(-1)[1] - f[0][1]) / (f.at(-1)[0] - f[0][0])) : null;
  clearInterval(w); p.kill(); smp.kill(); const rs = rows(); const mx = (k) => Math.max(...rs.map((r) => r[k])), mn = (k) => Math.min(...rs.map((r) => r[k]));
  const L = { n, ready, killed, samples: rs.length, errors: reqs.filter((r) => r.err).length, empty: reqs.filter((r) => !r.err && !r.chars).length, commitPeak: mx('commit'), pct: +(100 * mx('commit') / rs[0].limit).toFixed(1), limit: rs.at(-1).limit, availLow: mn('availMB'), vramFreeLow: mn('vf'), fps: fps && +fps.toFixed(1), eye: eye(), firsts: reqs.map((r) => r.firstMs), tps: reqs.map((r) => r.evalTps) };
  loads.push({ ...L, reqs }); console.log(JSON.stringify(L)); await sleep(6000);
}
cam.kill(); ballast?.kill();
const a = loads.flatMap((l) => l.reqs).filter((r) => r.firstMs >= 0).map((r) => r.firstMs).sort((x, y) => x - y), q = (f) => a[Math.ceil(f * a.length) - 1];
const sum = { GB, ready: loads.filter((l) => l.ready >= 0).length + '/' + LOADS, n: a.length, p50: q(0.5), p90: q(0.9), max: a.at(-1), pctMax: Math.max(...loads.map((l) => l.pct)), vramFreeLow: Math.min(...loads.map((l) => l.vramFreeLow)), fpsMin: Math.min(...loads.map((l) => l.fps ?? 0)) };
fs.writeFileSync(`tol.${GB}.json`, JSON.stringify({ sum, loads }, null, 1)); console.log('SUMMARY', JSON.stringify(sum)); process.exit(0);
