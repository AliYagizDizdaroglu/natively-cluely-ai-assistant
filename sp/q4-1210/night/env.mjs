// q4-1210 night: the REAL env, the only module that touches processes, the GPU, the network and the machine. Importing it starts nothing; makeRealEnv() does.
// NOT exercised by the build (no model, server, Broadcast, Gemini call or app may run during the build): its contract is pinned by the fake env the unit and run tests use.
// The harness signals ONLY pids in its own list (llama-server, the hog, typeperf and its pollers, the ffmpeg reader, nvidia-smi): every kill goes through `signal`
// (makeSignaler), which refuses any other pid. WoW, the user's Chrome, Claude, Broadcast and the app are never signalled; Broadcast is started if absent, never stopped.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { makeLlamaClient, effectStateFromLog, newestLog, parseSmiNumber } from './harness.mjs';
import { LLAMA_EXE, LLAMA_PORT, GGUF, BC_EXE, BC_LOGS, FFMPEG, WARM, HEALTH_MAX_S, OLLAMA, CAM, STEP1, MAX_TOKENS, LLAMA_PIDFILE, WATCHDOG_MS } from './config.mjs';
import { waitHealthy } from './load.mjs';
import { pickWatched, appPidsOf } from './watch.mjs';
import { staleLlamaPids } from './stale.mjs';
import { parseGpuProcMem } from './ram.mjs';
import { fileURLToPath } from 'node:url';
import { buildArgs } from './flags.mjs';
import { startRamSampler, parseSmiLine4 } from './ram.mjs';
import { startHog, killStaleHogReal } from './hog.mjs';
import { startKeepAwake } from './keepawake.mjs';
import { makeGpuSampler } from './sampler.mjs';
import { makeCleanup, installExitHandlers } from './cleanup.mjs';
import { makeSignaler, parseTasklist } from './wow.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// live 12-11: every probe used inside a unit is ASYNC; spawnSync froze the event loop 1.5-2.1 s per call (10.2 s stacked) and starved the RAM sampler's timer.
// Resolves like spawnSync's result ({ status, stdout, error }); a timeout kills our own child and resolves with error set.
const runAsync = (cmd, args, timeout = 30000) => new Promise((resolve) => {
  let out = '', done = false; const c = spawn(cmd, args, { windowsHide: true }); c.stdout.setEncoding('utf8'); c.stdout.on('data', (d) => { out += d; }); c.stderr.resume();
  const fin = (r) => { if (!done) { done = true; clearTimeout(k); resolve(r); } };
  const k = setTimeout(() => { try { c.kill(); } catch { /* gone */ } fin({ status: null, stdout: out, error: new Error('timeout') }); }, timeout);   // pin-ok: our own child
  c.on('error', (err) => fin({ status: null, stdout: out, error: err })); c.on('close', (code) => fin({ status: code, stdout: out, error: null }));
});
const ps1 = async (cmd, timeout = 30000) => (await runAsync('powershell', ['-NoProfile', '-Command', cmd], timeout)).stdout || '';
const smi = (q) => parseSmiNumber(spawnSync('nvidia-smi', [`--query-gpu=${q}`, '--format=csv,noheader,nounits'], { encoding: 'utf8', timeout: 15000 }).stdout);   // NaN on any failure
const getJson = async (u) => (await fetch(u, { signal: AbortSignal.timeout(10000) })).json();
const jsonList = (s) => { try { const j = JSON.parse(s || '[]'); return Array.isArray(j) ? j : [j]; } catch { return []; } };

// camera: 'both' (step 1, PREREG 0 + 1.1: the ffmpeg reader AND the controller's cam.html page: alive = reader alive AND a fresh heartbeat), 'ffmpeg' (step 3: the reader
// of PREREG 3 / q4-1209 env-q4) or 'page' (heartbeat only; no longer used by an entry point)
export const cameraHealthy = (mode, { reader, beat }) => (mode === 'both' ? !!reader && !!beat : mode === 'ffmpeg' ? !!reader : !!beat);
const WATCHDOG = fileURLToPath(new URL('./watchdog.mjs', import.meta.url));
export function makeRealEnv({ outDir, logFile, camera = 'ffmpeg', prompts, chain, gemClient = null }) {
  fs.mkdirSync(outDir, { recursive: true });
  const S = { extra: new Set(), proc: null, cam: null, ram: null, hog: null, awake: null, loadN: 0, lastLog: null, procs: [], timers: [] };
  const killable = () => new Set([S.proc?.pid, S.cam?.pid, gpu.pid(), S.hog?.pid, ...(S.ram?.pids?.() ?? []), S.awake?.pid, ...S.extra].filter(Boolean));   // L2: never the harness's own pid
  const ours = () => new Set([process.pid, ...killable()]);   // the overlap rule's "ours" (descendants included)
  const signal = makeSignaler({ ours: killable, kill: (pid) => spawnSync('taskkill', ['/F', '/T', '/PID', String(pid)]) });   // pin-ok: the only taskkill; makeSignaler refuses a pid that is not ours
  const gpu = makeGpuSampler({ spawn: () => spawn('nvidia-smi', ['--query-gpu=timestamp,memory.used,memory.total,temperature.gpu', '--format=csv,noheader,nounits', '-l', '2'], { windowsHide: true }), parseLine: parseSmiLine4 });
  const live = (c) => (c && c.exitCode === null && c.signalCode === null ? c.pid : null);
  installExitHandlers(makeCleanup({ pids: () => [live(S.proc), live(S.cam), gpu.pid(), S.hog?.pid, ...(S.ram?.pids?.() ?? [])] }));   // the exit-time kill list: OUR pids only
  const llama = makeLlamaClient({ base: `http://127.0.0.1:${LLAMA_PORT}` });

  const procList = async () => {   // one CIM call; names, pids and CPU seconds (kernel+user, 100 ns units); command lines are kept in memory only, for the overlap rule
    const out = await ps1('Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine,KernelModeTime,UserModeTime,WorkingSetSize,PrivatePageCount | ConvertTo-Json -Compress', 60000);
    const list = jsonList(out).map((p) => ({ pid: p.ProcessId, ppid: p.ParentProcessId, name: p.Name, cmd: p.CommandLine ?? '', cpuS: ((p.KernelModeTime ?? 0) + (p.UserModeTime ?? 0)) / 1e7, wsMB: Math.round((p.WorkingSetSize ?? 0) / 1048576), privMB: Math.round((p.PrivatePageCount ?? 0) / 1048576) }));
    if (list.length) S.procs = list; return list.length ? list : S.procs;   // a failed CIM call keeps the last good list
  };

  const env = {
    now: () => Date.now(), sleep, prompts, chain, client: llama, gemClient,
    log: (l) => { if (logFile) fs.appendFileSync(logFile, l + '\n'); console.log(l); },
    writeEvent: (e) => fs.appendFileSync(path.join(outDir, 'events.jsonl'), JSON.stringify({ at: new Date().toISOString(), ...e }) + '\n'),
    wowNow: async () => parseTasklist(await runAsync('tasklist', ['/fo', 'csv', '/nh'], 20000)),   // a failed tasklist = WoW unknown = present (H4a)
    procs: procList,
    vramApps: async () => parseGpuProcMem((await runAsync('typeperf', ['\\GPU Process Memory(*)\\Dedicated Usage', '-sc', '1'], 20000)).stdout),   // M3: nvidia-smi gives [N/A] per process on WDDM
    pagefile: async () => { const j = jsonList(await ps1('Get-CimInstance Win32_PageFileUsage | Select-Object AllocatedBaseSize,CurrentUsage | ConvertTo-Json -Compress')); return j.length ? { allocMB: j.reduce((a, x) => a + (x.AllocatedBaseSize ?? 0), 0), usedMB: j.reduce((a, x) => a + (x.CurrentUsage ?? 0), 0) } : null; },
    cFreeGB: async () => { try { const s = fs.statfsSync('C:\\'); return Math.round((s.bavail * s.bsize) / 1e8) / 10; } catch { return null; } },
    ollamaResident: async () => { try { return ((await getJson(`${OLLAMA}/api/ps`)).models ?? []).map((m) => m.name ?? m.model).filter(Boolean); } catch { return []; } },   // Ollama down = nothing resident
    portListeners: async (port) => (await ps1(`Get-NetTCPConnection -LocalPort ${Number(port)} -State Listen -ErrorAction SilentlyContinue | ForEach-Object { $p = Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue; '{0}|{1}' -f $_.OwningProcess, $p.Path }`)).split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const [pid, ...p] = l.split('|'); return { pid: Number(pid), path: p.join('|') }; }),
    gpuTempC: () => smi('temperature.gpu'),
    broadcastAlive: () => (spawnSync('tasklist', ['/fo', 'csv', '/nh'], { encoding: 'utf8', timeout: 20000 }).stdout || '').split('\n').some((l) => /^"NVIDIA Broadcast\.exe"/i.test(l)),
    startBroadcast: async () => { spawn(BC_EXE, [], { detached: true, stdio: 'ignore' }).unref(); for (let i = 0; i < 30 && !env.broadcastAlive(); i++) await sleep(1000); if (!env.broadcastAlive()) return false; await sleep(45000); return true; },   // there is no stopBroadcast
    cameraStart: async () => { if (camera === 'page') return; const tag = `${Date.now()}`; S.cam = spawn(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-f', 'dshow', '-rtbufsize', '64M', '-framerate', '30', '-i', `video=${CAM.device}`, '-f', 'null', '-', '-progress', path.join(outDir, `cam-${tag}.txt`)], { stdio: ['ignore', 'ignore', fs.openSync(path.join(outDir, `cam-${tag}.err`), 'w')], windowsHide: true }); await sleep(5000); },
    cameraStop: async () => { if (S.cam) { signal(S.cam.pid); S.cam = null; await sleep(3000); } },
    cameraAlive: () => cameraHealthy(camera, { reader: !!S.cam && S.cam.exitCode === null, beat: camera === 'ffmpeg' ? false : env.heartbeatFresh() }),
    heartbeatFresh: () => { const last = env.readHeartbeats().trim().split('\n').filter(Boolean).at(-1); try { return Date.now() - JSON.parse(last).rx < STEP1.heartbeat.maxAgeMs; } catch { return false; } },
    effectState: () => { const f = newestLog(BC_LOGS); if (!f) return 'unknown'; try { const st = fs.statSync(f), n = Math.min(st.size, 64 * 1048576), fd = fs.openSync(f, 'r'), b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, st.size - n); fs.closeSync(fd); return effectStateFromLog(b.toString('utf8')); } catch { return 'unknown'; } },   // the whole log (amend2)
    readHeartbeats: () => { try { return fs.readFileSync(CAM.file, 'utf8'); } catch { return ''; } },
    startRam: (file) => { gpu.start(); const h = startRamSampler({ file, gpuLatest: () => gpu.samples.at(-1) ?? null }); S.ram = h; return { rows: h.rows, stop: () => { S.ram = null; return h.stop(); } }; },
    stopRam: () => { if (S.ram) { const r = S.ram.stop(); S.ram = null; return r; } return null; },
    latestRow: () => S.ram?.latest?.() ?? null,
    loadModel: async ({ flags, name }) => {
      const t0 = Date.now(), logf = path.join(outDir, `llama-${name}-${++S.loadN}.log`), fd = fs.openSync(logf, 'w'); S.lastLog = logf;
      const proc = spawn(LLAMA_EXE, buildArgs({ gguf: GGUF, flags }), { stdio: ['ignore', fd, fd], windowsHide: true }); S.proc = proc;
      try { fs.writeFileSync(LLAMA_PIDFILE, JSON.stringify({ pid: proc.pid, at: new Date().toISOString() })); } catch { /* the sweep then relies on the port */ }
      try { spawn(process.execPath, [WATCHDOG, String(process.pid), String(proc.pid), String(WATCHDOG_MS)], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); } catch { /* the exit handler still kills it */ }   // H3: kills llama-server if this process dies hard
      const r = await waitHealthy({ proc, isCurrent: () => S.proc === proc, health: async () => (await fetch(`http://127.0.0.1:${LLAMA_PORT}/health`, { signal: AbortSignal.timeout(2000) })).status, sleep, now: Date.now, maxMs: HEALTH_MAX_S * 1000 });   // B1: a stop during the load is a result, not a throw
      return { ms: Date.now() - t0, ...r };
    },
    warmup: async () => { const r = await llama.chat({ ...WARM, maxTokens: 16 }); return r.ttft ?? r.total ?? 0; },
    stopLlama: async () => { const p = S.proc; if (!p) return; if (p.exitCode === null) { try { signal(p.pid); } catch { /* already gone */ } for (let i = 0; i < 30 && p.exitCode === null; i++) await sleep(500); } S.proc = null; try { fs.rmSync(LLAMA_PIDFILE); } catch { /* none */ } },
    killStaleLlama: async () => {   // H3: at every entry point: an orphan of OUR llama-server (our gguf in its command line) on the port or in the pid file
      const list = await procList(); let rec = null; try { rec = JSON.parse(fs.readFileSync(LLAMA_PIDFILE, 'utf8')); } catch { /* none */ }
      const pids = staleLlamaPids({ listeners: await env.portListeners(LLAMA_PORT), procs: list, pidRec: rec });
      for (const pid of pids) { S.extra.add(pid); signal(pid); env.writeEvent({ type: 'stale-llama-killed', pid }); }
      try { fs.rmSync(LLAMA_PIDFILE); } catch { /* none */ } return pids;
    },
    llamaAlive: () => !!S.proc && S.proc.exitCode === null,
    llamaLog: () => { try { return S.lastLog ? fs.readFileSync(S.lastLog, 'utf8') : ''; } catch { return ''; } },
    // PowerShell: event 2004 (Resource Exhaustion Detector) with a count, 1000 / 1001 (app crash / WER) with the faulting process NAME only (never the message)
    eventsBetween: async (from, to) => {
      const iso = (t) => new Date(t).toISOString();
      const out = await ps1(`$s=[datetime]'${iso(from)}'; $e=[datetime]'${iso(to)}'; Get-WinEvent -FilterHashtable @{LogName='Application','System'; Id=1000,1001,2004; StartTime=$s; EndTime=$e} -ErrorAction SilentlyContinue | ForEach-Object { $n=''; $re=$null; if ($_.Id -eq 1000) { $re='(?i)Faulting application name:?\\s*([\\w\\.\\-]+)' } elseif ($_.Id -eq 1001) { $re='(?i)\\bP1:?\\s*([\\w\\.\\-]+)' }; if ($re -and $_.Message -match $re) { $n=$Matches[1] }; '{0}|{1}' -f $_.Id,$n }`, 90000);
      const rows = out.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const [id, proc] = l.split('|'); return { id: Number(id), proc: proc || '' }; });
      return { e2004: rows.filter((r) => r.id === 2004).length, events: rows.filter((r) => r.id === 1000 || r.id === 1001) };
    },
    watched: async () => pickWatched(await procList()),   // B2: reads the list itself (it was empty until procs() had run); the app is electron.exe, found by its worktree path
    pidAlive: (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; } },   // L1: EPERM = exists but not ours to open (an elevated process)   // pin-ok: signal 0 = existence check only, nothing is signalled
    exitCode: () => null,   // the exit code of a process that is not our child cannot be read: crash evidence comes from events 1000/1001 only
    ourPids: () => [...ours()], appPids: () => appPidsOf(S.procs),
    startHog: ({ capMB } = {}) => { const h = startHog({ capMB, kill: signal }); S.hog = h; return h; },
    killStaleHog: () => killStaleHogReal((pid) => { S.extra.add(pid); signal(pid); }),   // only a pid whose command line is OUR hog script reaches here
    keepAwake: async () => { if (!S.awake) S.awake = startKeepAwake(process.pid); return !!S.awake.pid; },
    startRecord: async () => {   // PREREG 1.1 start record (M6): RAM total, pagefile, top-10 by private bytes, watched pids (the commit limit is in every RAM row)
      const list = await procList(), ramB = Number((await ps1('(Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory')).trim());
      return { at: new Date().toISOString(), node: process.version, wow: (await env.wowNow()).names, ollamaResident: await env.ollamaResident(), pagefile: await env.pagefile(), cFreeGB: await env.cFreeGB(), gpuTempC: env.gpuTempC(), broadcast: env.broadcastAlive(), effect: env.effectState(),
        ramTotalMB: Number.isFinite(ramB) ? Math.round(ramB / 1048576) : null, top10: [...list].sort((a, b) => b.privMB - a.privMB).slice(0, 10).map((p) => ({ name: p.name, pid: p.pid, privMB: p.privMB })), watched: pickWatched(list) };
    },
    shutdown: async () => { for (const step of [() => env.stopLlama(), () => env.cameraStop()]) { try { await step(); } catch { /* best effort; the exit handler kills by pid */ } } try { S.hog?.stop(); } catch { /* gone */ } try { env.stopRam(); } catch { /* gone */ } gpu.stop(); S.awake?.stop(); },
    maxTokens: MAX_TOKENS,
  };
  return env;
}
