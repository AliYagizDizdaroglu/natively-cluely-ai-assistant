// warm-1204: does a 1-token "early read" of the exact app prompt make the later Qwen leg start in ~0.2 s? (LEDGER.md has the bars.)
// Phases: R reuse (Broadcast as found), C cancel, L load (Broadcast eye contact + 30 fps camera read). Numbers only; never prints
// prompt or answer text. Guards: waits for Wow.exe to close (max 90 min); Ollama must answer. End: camera off, Broadcast left as
// found, Qwen unloaded, Ollama left running.  node spike-warm.mjs [--dry]
import fs from 'fs';
import path from 'path';
import { spawn, spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const OUT = path.dirname(fileURLToPath(import.meta.url));
const RUN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-12-02T04-12-24-b1-final';
const MODEL = 'qwen3.8-27b:ud-q3_k_xl';
// Copied from MAIN electron/llm/qwenShadow.ts OPTIONS (the app's Qwen leg sends exactly these).
const OPTIONS = { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, num_ctx: 16384, num_batch: 2048, num_predict: 1024 };
const CHAT = 'http://127.0.0.1:11434/api/chat';
const BC = 'C:\\Program Files\\NVIDIA Corporation\\NVIDIA Broadcast\\NVIDIA Broadcast.exe';
const FF = 'C:/Users/sotka/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.0.2-full_build/bin/ffmpeg.exe';
const DRY = process.argv.includes('--dry');
const LOG = path.join(OUT, DRY ? 'dry.log' : 'run.log');
const RES = path.join(OUT, DRY ? 'dry.jsonl' : 'results.jsonl');
const log = (...a) => { const l = `[${new Date().toISOString()}] ${a.join(' ')}`; fs.appendFileSync(LOG, l + '\n'); console.log(l); };
const rec = (o) => fs.appendFileSync(RES, JSON.stringify({ t: new Date().toISOString(), ...o }) + '\n');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const running = (re) => spawnSync('tasklist', ['/fo', 'csv', '/nh'], { encoding: 'utf8' }).stdout.split('\n').some((l) => re.test(l));
const isBC = () => running(/^"NVIDIA Broadcast\.exe"/i);
const isWow = () => running(/^"Wow\.exe"/i);
const tempC = () => Number(spawnSync('nvidia-smi', ['--query-gpu=temperature.gpu', '--format=csv,noheader,nounits'], { encoding: 'utf8' }).stdout.trim());

const P = JSON.parse(fs.readFileSync(`${RUN}/interview60.prompts.json`, 'utf8'));
const ids = Object.keys(P);
if (ids.length < 40) throw new Error(`expected >= 40 captured prompts, got ${ids.length}`);
for (const id of ids) if (typeof P[id].system !== 'string' || typeof P[id].user !== 'string') throw new Error(`prompt ${id} lacks system/user strings`);
const msgs = (id) => [{ role: 'system', content: P[id].system }, { role: 'user', content: P[id].user }];

// One streamed chat exactly as the app sends it (num_predict overridable). abortAtFirst: abort at the first piece (the app aborts a
// losing leg the same way). abortAfterMs: abort after that many ms from send. Returns timings; no text kept.
async function chat(id, { np, abortAtFirst = false, abortAfterMs = null } = {}) {
  const ctl = new AbortController();
  const t0 = Date.now();
  let timer = abortAfterMs != null ? setTimeout(() => ctl.abort(), abortAfterMs) : null;
  const o = { ttftMs: null, wallMs: null, promptTok: null, promptMs: null, evalTok: null, evalMs: null, aborted: false, err: null };
  try {
    const res = await fetch(CHAT, { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODEL, stream: true, think: false, keep_alive: -1, options: np == null ? OPTIONS : { ...OPTIONS, num_predict: np }, messages: msgs(id) }) });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = '';
    outer: for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line) continue;
        const j = JSON.parse(line);
        if (j.error) throw new Error(String(j.error));
        if ((j.message?.content ?? '') && o.ttftMs == null) { o.ttftMs = Date.now() - t0; if (abortAtFirst) { o.aborted = true; ctl.abort(); break outer; } }
        if (j.done) { o.promptTok = j.prompt_eval_count ?? 0; o.promptMs = Math.round((j.prompt_eval_duration ?? 0) / 1e6); o.evalTok = j.eval_count ?? 0; o.evalMs = Math.round((j.eval_duration ?? 0) / 1e6); }
      }
    }
  } catch (e) { if (ctl.signal.aborted) o.aborted = true; else o.err = String(e.message || e).slice(0, 200); }
  finally { if (timer) clearTimeout(timer); }
  o.wallMs = Date.now() - t0;
  return o;
}
const warm = (id, extra = {}) => chat(id, { np: 1, ...extra });
async function flush(id) { return chat(id, { np: 1 }); } // reads a DIFFERENT prompt so the cache no longer holds the one under test
async function cool(to = 75, maxMs = 300000) { const t = Date.now(); let c = tempC(); while (c > to && Date.now() - t < maxMs) { await sleep(5000); c = tempC(); } return c; }
async function ps() { const j = await (await fetch('http://127.0.0.1:11434/api/ps')).json(); return (j.models || []).map((m) => ({ name: m.name, sizeMB: Math.round(m.size / 2 ** 20), vramMB: Math.round(m.size_vram / 2 ** 20) })); }
async function unload() { await (await fetch('http://127.0.0.1:11434/api/generate', { method: 'POST', body: JSON.stringify({ model: MODEL, keep_alive: 0 }) })).text(); }
async function load() { const t = Date.now(); await (await fetch(CHAT, { method: 'POST', body: JSON.stringify({ model: MODEL, stream: false, keep_alive: -1, options: OPTIONS, messages: [] }) })).text(); return Date.now() - t; }

// Broadcast + camera reader (bc-1202 pattern): eye contact only works while something reads the Broadcast camera.
let camP = null, camTag = null;
const camFile = (tag) => path.join(OUT, `cam-${tag}.txt`);
function camStart(tag) {
  camP = spawn(FF, ['-hide_banner', '-loglevel', 'error', '-f', 'dshow', '-rtbufsize', '64M', '-framerate', '30', '-i', 'video=Camera (NVIDIA Broadcast)', '-f', 'null', '-', '-progress', camFile(tag)],
    { stdio: ['ignore', 'ignore', fs.openSync(path.join(OUT, `cam-${tag}.err`), 'w')], windowsHide: true });
  camTag = tag; log('camera reader started', tag, 'pid', camP.pid);
}
function camFrames() { if (!camTag) return null; try { const m = [...fs.readFileSync(camFile(camTag), 'utf8').matchAll(/^frame=(\d+)/gm)]; return m.length ? Number(m.at(-1)[1]) : 0; } catch { return null; } }
async function camStop() { if (!camP) return; camP.kill(); camP = null; camTag = null; await sleep(3000); log('camera reader stopped'); }
async function startBC() { spawn(BC, [], { detached: true, stdio: 'ignore' }).unref(); for (let i = 0; i < 30 && !isBC(); i++) await sleep(1000); await sleep(45000); log('broadcast started', isBC()); }
async function stopBC() { spawnSync('taskkill', ['/IM', 'NVIDIA Broadcast.exe']); for (let i = 0; i < 20 && isBC(); i++) await sleep(1000); if (isBC()) spawnSync('taskkill', ['/F', '/IM', 'NVIDIA Broadcast.exe']); log('broadcast stopped', !isBC()); }
// Camera fps over a window: frames delta / seconds (frame counter is written ~every 0.5 s by ffmpeg -progress).
async function fpsWindow(fn) { const f0 = camFrames(), t0 = Date.now(); const r = await fn(); const f1 = camFrames(), s = (Date.now() - t0) / 1000; return { r, fps: f0 != null && f1 != null ? +((f1 - f0) / s).toFixed(1) : null, sec: +s.toFixed(1) }; }

const pick = (n, off = 0) => Array.from({ length: n }, (_, k) => ids[(off + Math.floor((k * ids.length) / n)) % ids.length]);
const other = (id) => ids[(ids.indexOf(id) + 21) % ids.length];

async function phaseR() {
  const R = pick(10);
  log('R reuse: prompts', R.length);
  for (const id of R) {
    const c0 = await cool();
    await flush(other(id)); const cold = await chat(id); // full cold answer (tok/s baseline)
    rec({ ph: 'R', kind: 'cold', id, tempC: c0, ...cold });
    const rep = await chat(id, { abortAtFirst: true }); rec({ ph: 'R', kind: 'repeat-after-full', id, ...rep });
    for (const gap of [3000, 6000]) {
      await cool(); await flush(other(id));
      const t0 = Date.now(); const w = await warm(id); const left = gap - (Date.now() - t0); if (left > 0) await sleep(left);
      const real = await chat(id, { abortAtFirst: true });
      rec({ ph: 'R', kind: `warm-gap${gap}`, id, warmWallMs: w.wallMs, warmPromptTok: w.promptTok, warmErr: w.err, ...real });
    }
    await cool(); await flush(other(id)); // overlap: real sent 1 s after the warm started, warm still reading
    const wP = warm(id); await sleep(1000); const ov = await chat(id, { abortAtFirst: true }); const w2 = await wP;
    rec({ ph: 'R', kind: 'overlap-1s', id, warmWallMs: w2.wallMs, warmErr: w2.err, ...ov });
    log('R', id, 'cold', cold.ttftMs, 'rep', rep.ttftMs, 'overlap', ov.ttftMs);
  }
}

async function phaseC() {
  const C = pick(6, 3);
  log('C cancel: pairs', C.length);
  for (const a of C) {
    const b = other(a);
    await cool(); await flush(ids[(ids.indexOf(a) + 10) % ids.length]);
    const coldB = await chat(b, { abortAtFirst: true });
    await cool(); await flush(ids[(ids.indexOf(a) + 10) % ids.length]);
    const w = await warm(a, { abortAfterMs: 1500 }); const realB = await chat(b, { abortAtFirst: true });
    rec({ ph: 'C', a, b, coldB: coldB.ttftMs, coldBPromptTok: coldB.promptTok, warmAborted: w.aborted, warmWallMs: w.wallMs, realB: realB.ttftMs, realBErr: realB.err, deltaMs: realB.ttftMs != null && coldB.ttftMs != null ? realB.ttftMs - coldB.ttftMs : null });
    log('C', a, '->', b, 'cold', coldB.ttftMs, 'after cancelled warm', realB.ttftMs);
  }
}

async function phaseL(startedBC) {
  log('L load: Broadcast first, then Qwen');
  await unload(); await sleep(5000);
  if (!isBC()) { await startBC(); startedBC.v = true; }
  camStart('L'); await sleep(30000);
  const base0 = await fpsWindow(() => sleep(30000)); rec({ ph: 'L', kind: 'camera-only', fps: base0.fps, tempC: tempC() });
  const lms = await load(); const p = await ps(); log('L qwen load ms', lms, 'ps', JSON.stringify(p)); rec({ ph: 'L', kind: 'load', loadMs: lms, ps: p });
  const base1 = await fpsWindow(() => sleep(30000)); rec({ ph: 'L', kind: 'qwen-idle', fps: base1.fps, tempC: tempC() });
  const L = pick(20, 1);
  for (let k = 0; k < L.length; k++) {
    const id = L[k], t0 = Date.now();
    const w = await fpsWindow(() => warm(id));
    const o = { ph: 'L', kind: 'warm', k, id, warmWallMs: w.r.wallMs, warmPromptTok: w.r.promptTok, warmErr: w.r.err, fps: w.fps, tempC: tempC() };
    if (k % 3 === 2) { // the stall case: the leg starts 6 s after the question and streams a whole answer
      const left = 6000 - (Date.now() - t0); if (left > 0) await sleep(left);
      const s = await fpsWindow(() => chat(id));
      Object.assign(o, { stallTtftMs: s.r.ttftMs, stallEvalTok: s.r.evalTok, stallEvalMs: s.r.evalMs, stallPromptTok: s.r.promptTok, stallErr: s.r.err, stallFps: s.fps });
    }
    rec(o); log('L', k, id, 'warm ms', w.r.wallMs, 'fps', w.fps, 'temp', o.tempC, o.stallTtftMs != null ? `stall ttft ${o.stallTtftMs}` : '');
    const left = 30000 - (Date.now() - t0); if (left > 0) await sleep(left);
  }
  rec({ ph: 'L', kind: 'ps-end', ps: await ps() });
}

async function main() {
  log('start', DRY ? 'DRY' : 'REAL', 'broadcast at start', isBC(), 'prompts', ids.length);
  const until = Date.now() + 90 * 60e3;
  while (isWow()) { if (DRY || Date.now() > until) { log('STOP: Wow.exe still running'); if (!DRY) return; break; } log('Wow.exe running; waiting 2 min'); await sleep(120000); }
  try { log('ollama ps', JSON.stringify(await ps())); } catch (e) { log('STOP: Ollama not answering', e.message); return; }
  if (DRY) { log('DRY ok: would run R, C, L'); return; }
  const stop = path.join(OUT, 'sampler.stop'); fs.rmSync(stop, { force: true });
  spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'C:/Users/sotka/natively-models/bc-1202/sampler.ps1', '-Out', path.join(OUT, 'gpu.jsonl'), '-Stop', stop], { stdio: 'ignore', windowsHide: true });
  const startedBC = { v: false };
  try {
    const lms = await load(); log('qwen load ms', lms, 'ps', JSON.stringify(await ps()));
    await phaseR(); await phaseC(); await phaseL(startedBC);
    log('DONE');
  } catch (e) { log('ERROR', String(e.stack || e).slice(0, 500)); }
  finally {
    await camStop();
    if (startedBC.v) await stopBC();
    try { await unload(); } catch {}
    fs.writeFileSync(stop, '');
    log('end state: broadcast', isBC(), 'ollama ps', JSON.stringify(await ps().catch(() => 'n/a')));
  }
}
main();
