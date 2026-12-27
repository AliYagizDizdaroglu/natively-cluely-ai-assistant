// q4-1209 night: the REAL env (the only module that touches processes, the GPU, the network and the machine). Importing it starts nothing; makeRealEnv() does.
// Derived from q4-1207/night/env-g.mjs (read, not edited), with: a flags/gguf spec per load (llama-server args from flags.mjs), the Ollama arm,
// one resident-model poll for the second-model rule, the RAM sampler, the hog, keep-awake and the S0 probes. Never starts or stops anything but our
// own llama-server, `ollama serve` (S0/q38 restart-once only) and NVIDIA Broadcast (started only if absent, NEVER stopped).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { makeOllamaClient, makeLlamaClient, makeReplayer, selectOllamaRunnerPids, selectBonsaiPids, bonsaiOnGpu, psEmpty, psFullyOnGpu, effectStateFromLog, newestLog, parseSmiLine, parseSmiNumber } from './harness.mjs';
import { LLAMA_EXE, LLAMA_PORT, QWEN, OLLAMA, OLLAMA_EXE, BC_EXE, BC_LOGS, FFMPEG, WARM, PS_POLL_MS, S0 } from './config.mjs';
import { buildArgs } from './flags.mjs';
import { runItemsGuarded } from './guard.mjs';
import { startRamSampler } from './ram.mjs';
import { startHog, killStaleHogReal } from './hog.mjs';
import { startKeepAwake } from './keepawake.mjs';
import { makeGpuSampler } from './sampler.mjs';
import { makeCleanup, installExitHandlers, ourPids } from './cleanup.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tasklist = () => spawnSync('tasklist', ['/fo', 'csv', '/nh'], { encoding: 'utf8' }).stdout || '';
const running = (re) => tasklist().split('\n').some((l) => re.test(l));
const smi = (q) => parseSmiNumber(spawnSync('nvidia-smi', [`--query-gpu=${q}`, '--format=csv,noheader,nounits'], { encoding: 'utf8', timeout: 15000 }).stdout);   // NaN on any failure
const ps1 = (cmd, timeout = 30000) => spawnSync('powershell', ['-NoProfile', '-Command', cmd], { encoding: 'utf8', timeout }).stdout || '';
const procList = () => { try { const j = JSON.parse(ps1('Get-CimInstance Win32_Process | Select-Object ProcessId,Name,CommandLine,ExecutablePath | ConvertTo-Json -Compress') || '[]'); return Array.isArray(j) ? j : [j]; } catch { return []; } };
const killPids = (pids) => { for (const pid of pids) spawnSync('taskkill', ['/F', '/T', '/PID', String(pid)]); };
const getJson = async (u) => (await fetch(u, { signal: AbortSignal.timeout(10000) })).json();

export function makeRealEnv({ outDir, rosters, prompts, chain, logFile }) {
  fs.mkdirSync(outDir, { recursive: true });
  const S = { proc: null, psModels: { models: [] }, samples: [], smi: null, cpu: 0, cam: null, camTag: null, loadN: 0, timers: [], awake: null };
  const clients = { Q: makeOllamaClient({ model: QWEN }), B: makeLlamaClient({ base: `http://127.0.0.1:${LLAMA_PORT}` }) };
  const clock = { now: () => Date.now(), sleep };
  const gpu = makeGpuSampler({ spawn: () => spawn('nvidia-smi', ['--query-gpu=timestamp,memory.used,temperature.gpu', '--format=csv,noheader,nounits', '-l', '1'], { windowsHide: true }), onSample: (s) => fs.appendFileSync(path.join(outDir, 'gpu.jsonl'), JSON.stringify(s) + '\n') });
  // crash / Ctrl+C / normal exit: kill our llama-server and the camera reader by pid, tree and all (the hog and keep-awake end with their parent)
  // live pids only (a dead pid could be reused by an unrelated process); a q38 run in progress is also unloaded from Ollama (synchronously, best effort)
  const live = (c) => (c && c.exitCode === null && c.signalCode === null ? c.pid : null);
  installExitHandlers(makeCleanup({ pids: () => ourPids({ proc: live(S.proc), cam: live(S.cam), gpu: gpu.pid(), ram: S.ram?.pids?.(), bonsai: selectBonsaiPids(procList()) }), qwenActive: () => S.qwenRun }));
  const refreshPs = async () => { try { S.psModels = await getJson(`${OLLAMA}/api/ps`); } catch { /* keep last */ } };
  S.timers.push(setInterval(refreshPs, PS_POLL_MS));
  let prev = os.cpus(); S.timers.push(setInterval(() => { const c = os.cpus(); let idle = 0, tot = 0; c.forEach((x, i) => { for (const k of Object.keys(x.times)) { const d = x.times[k] - prev[i].times[k]; tot += d; if (k === 'idle') idle += d; } }); S.cpu = tot ? Math.round(100 * (1 - idle / tot)) : 0; prev = c; }, 1000));
  for (const t of S.timers) t.unref();
  const residentNames = () => (S.psModels.models ?? []).map((m) => m.name ?? m.model).filter(Boolean);

  const env = {
    now: () => Date.now(), sleep,
    log: (l) => { if (logFile) fs.appendFileSync(logFile, l + '\n'); console.log(l); },
    writeEvent: (e) => fs.appendFileSync(path.join(outDir, 'events.jsonl'), JSON.stringify({ at: new Date().toISOString(), ...e }) + '\n'),
    wowRunning: () => running(/^"Wow\.exe"/i),
    broadcastAlive: () => running(/^"NVIDIA Broadcast\.exe"/i),
    startBroadcast: async () => { spawn(BC_EXE, [], { detached: true, stdio: 'ignore' }).unref(); for (let i = 0; i < 30 && !env.broadcastAlive(); i++) await sleep(1000); if (!env.broadcastAlive()) return false; await sleep(45000); return true; },   // there is no stopBroadcast: Broadcast is never stopped by us
    cameraStart: async () => { S.camTag = `${Date.now()}`; S.cam = spawn(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-f', 'dshow', '-rtbufsize', '64M', '-framerate', '30', '-i', 'video=Camera (NVIDIA Broadcast)', '-f', 'null', '-', '-progress', path.join(outDir, `cam-${S.camTag}.txt`)], { stdio: ['ignore', 'ignore', fs.openSync(path.join(outDir, `cam-${S.camTag}.err`), 'w')], windowsHide: true }); await sleep(5000); },
    cameraStop: async () => { if (S.cam) { S.cam.kill(); S.cam = null; S.camTag = null; await sleep(3000); } },
    cameraAlive: () => !!S.cam && S.cam.exitCode === null,
    effectState: () => { const f = newestLog(BC_LOGS); if (!f) return 'unknown'; try { const st = fs.statSync(f), n = Math.min(st.size, 64 * 1048576)   /* amend2: whole log (a 400 KB tail lost the last EffectCombinationUpdate after ~2 h with no state change) */, fd = fs.openSync(f, 'r'), b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, st.size - n); fs.closeSync(fd); return effectStateFromLog(b.toString('utf8')); } catch { return 'unknown'; } },
    gpuMemMB: () => smi('memory.used'), gpuTempC: () => smi('temperature.gpu'), cpuPct: () => S.cpu,
    // GPU sampler: one long-running nvidia-smi -l 1 (idempotent; stopSampler kills it); every sample to out/gpu.jsonl and memory
    // (sampler.mjs tracks its running state explicitly; units never stop it, only shutdown does - review 1)
    startSampler: () => gpu.start(), stopSampler: () => gpu.stop(),
    gpuPeakMB: (since) => gpu.peak(since),   // null = the sampler logged nothing (never 0)
    // second-model rule: /api/ps is polled every 2 s above; names only
    ollamaModels: () => residentNames(),
    ollamaVersion: async () => (await getJson(`${OLLAMA}/api/version`)).version,
    ollamaPsEmpty: async () => { await refreshPs(); return psEmpty(S.psModels); },
    startOllama: async () => { spawn(OLLAMA_EXE, ['serve'], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); },
    // unload everything resident in Ollama (any name); returns the names that were NOT qwen3.8 (the caller records them)
    unloadOllama: async () => {
      await refreshPs(); const names = residentNames();
      for (const model of names) { try { await fetch(`${OLLAMA}/api/generate`, { method: 'POST', body: JSON.stringify({ model, keep_alive: 0 }), signal: AbortSignal.timeout(30000) }).then((r) => r.text()); } catch { /* verified below */ } }
      for (let i = 0; i < 20; i++) { await refreshPs(); if (psEmpty(S.psModels)) break; await sleep(1000); }
      if (psEmpty(S.psModels)) S.qwenRun = false;   // nothing of ours left in Ollama: the exit handler has nothing to unload
      return names.filter((n) => n !== QWEN);
    },
    qwenLoaded: () => residentNames().includes(QWEN),
    bonsaiRunning: () => (!!S.proc && S.proc.exitCode === null) || selectBonsaiPids(procList()).length > 0,   // by handle / path under natively-models, never by image name
    stopBonsai: async () => { const pids = new Set(selectBonsaiPids(procList())); if (S.proc?.pid) pids.add(S.proc.pid); killPids([...pids]); S.proc = null; for (let i = 0; i < 20 && env.bonsaiRunning(); i++) await sleep(500); },
    forceKillAll: async () => { const ps = procList(); killPids([...selectBonsaiPids(ps), ...selectOllamaRunnerPids(ps)]); S.proc = null; await env.unloadOllama(); await sleep(3000); },   // Ollama's runner by command line; never `ollama serve`
    // 'Q' = Ollama q38 (existing OPTIONS in clients.mjs); 'B' = our llama-server with spec.flags on spec.gguf, the load check against spec.fileBytes
    loadModel: async (m, spec) => {
      const t0 = Date.now();
      if (m === 'Q') {
        S.qwenRun = true;   // from here until unloadOllama confirms empty, an exit/crash sends keep_alive 0 for qwen3.8
        const r = await fetch(`${OLLAMA}/api/chat`, { method: 'POST', body: JSON.stringify({ model: QWEN, stream: false, keep_alive: -1, options: { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, num_ctx: 16384, num_batch: 2048, num_predict: 1024 }, messages: [] }), signal: AbortSignal.timeout(300000) });
        await r.text(); await refreshPs(); return { ms: Date.now() - t0, onGpu: psFullyOnGpu(S.psModels) };
      }
      if (!spec?.gguf || !spec?.flags) throw new Error('REFUSED: loadModel("B") needs a spec { gguf, flags, fileBytes }');
      const logf = path.join(outDir, `llama-${++S.loadN}.log`), fd = fs.openSync(logf, 'w'), memBeforeMB = smi('memory.used');
      S.proc = spawn(LLAMA_EXE, buildArgs({ gguf: spec.gguf, flags: spec.flags }), { stdio: ['ignore', fd, fd], windowsHide: true });
      for (let i = 0; i < 300; i++) { if (S.proc.exitCode !== null) throw new Error('llama-server exited'); try { if ((await fetch(`http://127.0.0.1:${LLAMA_PORT}/health`, { signal: AbortSignal.timeout(2000) })).status === 200) break; } catch { /* not up yet */ } await sleep(1000); if (i === 299) throw new Error('llama-server health timeout'); }
      await sleep(3000);   // let the allocation settle before reading memory
      const g = bonsaiOnGpu({ logText: fs.readFileSync(logf, 'utf8'), memBeforeMB, memAfterMB: smi('memory.used'), fileMB: spec.fileBytes / 1048576 });
      env.writeEvent({ type: 'bonsai-load-check', name: spec.name ?? null, ...g });
      return { ms: Date.now() - t0, onGpu: g.ok };
    },
    warmup: async (m) => { const r = await clients[m].chat({ ...WARM, maxTokens: 16 }); return r.ttft ?? r.total ?? 0; },
    runItems: async (m, items, ctx) => runItemsGuarded({ replayer: makeReplayer({ client: clients[m], prompts, rosters, post: chain.post, checks: chain.checks, clock }), items, ctx, clock }),
    startRam: (file) => { const h = startRamSampler({ file }); S.ram = h; return { rows: h.rows, stop: () => { S.ram = null; return h.stop(); } }; },   // S.ram only while running (exit kill list)
    startHog: () => startHog({ statusFile: path.join(outDir, 'hog.status.json') }),
    killStaleHog: () => killStaleHogReal(),
    keepAwake: async () => { if (!S.awake) S.awake = startKeepAwake(process.pid); return !!S.awake.pid; },
    portListeners: async (port) => ps1(`Get-NetTCPConnection -LocalPort ${Number(port)} -State Listen -ErrorAction SilentlyContinue | ForEach-Object { $p = Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue; '{0}|{1}' -f $_.OwningProcess, $p.Path }`)
      .split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const [pid, ...p] = l.split('|'); return { pid: Number(pid), path: p.join('|') }; }),
    diskFreeGB: () => { try { const s = fs.statfsSync(`${S0.drive}\\`); return Math.round((s.bavail * s.bsize) / 1e8) / 10; } catch { return NaN; } },
    fileSize: (p) => { try { return fs.statSync(p).size; } catch { return null; } },
    topProcesses: () => ps1('Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 10 | ForEach-Object { "{0}|{1}" -f $_.ProcessName, [int]($_.WorkingSet64/1MB) }')
      .split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const [name, mb] = l.split('|'); return { name, mb: Number(mb) }; }),
    ramAvailMB: () => Math.round(os.freemem() / 1048576),   // verified equal to \Memory\Available MBytes
    // end of the night (also after a failed one): nothing of ours stays resident. Broadcast itself is never stopped.
    shutdown: async () => {
      for (const step of [() => env.stopBonsai(), () => env.unloadOllama(), () => env.cameraStop()]) { try { await step(); } catch { /* best effort; the exit handler kills by pid */ } }
      gpu.stop(); for (const t of S.timers) clearInterval(t); S.awake?.stop();
    },
  };
  return env;
}
