// REAL machine environment. NEVER RUN by the builder: it is the only file that touches the machine. Every decision it feeds lives in lib/serverctl.mjs and lib/gates.mjs and is tested with a fake machine;
// the gate checks themselves are the n4-1215 tools (machine-gate.mjs, wait-idle.mjs), CALLED here; keep-awake is q4-1210/night/keepawake.mjs. Reads no .env and no credentials.
import { execFile, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { SP, LLAMA_EXE, LLAMA_ARGS, LLAMA_PORT, HEALTH_MAX_S, MEM_STOP } from './config.mjs';
import { parseThermalLine } from './lib/gates.mjs';
import { makeMemStop } from './lib/memstop.mjs';
import { effectStateFromLog, newestLog } from './lib/real-helpers.mjs';
import { ensureCleanStart, loadServerChecked, watchdogPs, parseListeners, makeMemWatch, gateArgs, gateWithUnload, idleVerdict, commitGate, makeGpuLog, makeGpuSampler, foreignWork, clearOllamaAfterGate, startGateFlow, ensureBroadcast } from './lib/serverctl.mjs';

const LAUNCH = `${SP}/n4-1215/launch`, BC_LOGS = 'C:\\ProgramData\\NVIDIA Corporation\\NVIDIA Broadcast\\logs';
const run = (exe, args, timeout = 30000) => new Promise((res) => execFile(exe, args, { encoding: 'utf8', timeout, windowsHide: true }, (error, stdout) => res({ error, stdout: stdout ?? '', status: error ? (typeof error.code === 'number' ? error.code : 1) : 0 })));   // async: spawnSync starves the samplers (q4-1210 12-11)
const ps = async (cmd) => (await run('powershell.exe', ['-NoProfile', '-Command', cmd])).stdout.trim();
const SMI = ['--query-gpu=temperature.gpu,clocks.sm,clocks_throttle_reasons.sw_thermal_slowdown,power.draw,memory.used', '--format=csv,noheader,nounits'];

export function makeRealEnv({ outDir, R = null, log = () => {} }) {
  let server = null, exited = false, watch = null, timer = null, vramBaselineMiB = null; const gpuLog = makeGpuLog();
  const gpuSampler = makeGpuSampler({ spawnFn: () => spawn('nvidia-smi', ['--query-gpu=timestamp,memory.used', '--format=csv,noheader,nounits', '-l', '2'], { windowsHide: true }), gpuLog });
  const counters = async () => {
    const o = await ps("$c=Get-Counter '\\Memory\\Committed Bytes','\\Memory\\Commit Limit','\\Memory\\Available MBytes'; ($c.CounterSamples|%{$_.CookedValue}) -join ','");
    const [cb, lim, avail] = o.split(',').map(Number); return { committedMB: cb / 1048576, limitMB: lim / 1048576, availMB: avail, commitPct: (cb / lim) * 100 };
  };
  const procs = async () => { const o = await ps('Get-CimInstance Win32_Process | Select-Object ProcessId,Name,ExecutablePath | ConvertTo-Json -Compress'); try { return [].concat(JSON.parse(o)).map((p) => ({ pid: p.ProcessId, name: p.Name, path: p.ExecutablePath })); } catch { return null; } };
  const procSnap = async () => { const o = await ps('Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine,KernelModeTime,UserModeTime | ConvertTo-Json -Compress'); try { return [].concat(JSON.parse(o)).map((p) => ({ pid: p.ProcessId, ppid: p.ParentProcessId, name: p.Name, cmd: p.CommandLine ?? '', cpuS: ((p.KernelModeTime ?? 0) + (p.UserModeTime ?? 0)) / 1e7 })); } catch { return null; } };
  const listeners = async () => parseListeners(await ps('Get-NetTCPConnection -State Listen | Select-Object LocalPort,OwningProcess | ConvertTo-Json -Compress'));
  const listenerPid = async (port) => (await listeners())?.find((l) => l.port === port)?.pid ?? null;
  const smi = async () => parseThermalLine((await run('nvidia-smi', SMI)).stdout.split('\n')[0]);
  const pidFile = path.join(outDir, 'llama.pid.json'), readPidFile = () => { try { return JSON.parse(fs.readFileSync(pidFile, 'utf8')); } catch { return null; } };
  const kill = async (pid) => { const f = readPidFile(); if (f && f.pid === pid) await run('taskkill', ['/F', '/T', '/PID', String(pid)]); else if (server?.pid === pid) await run('taskkill', ['/F', '/T', '/PID', String(pid)]); };   // ONLY our own pid
  const isAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
  const ollamaLoaded = async () => { try { return ((await (await fetch('http://127.0.0.1:11434/api/ps')).json()).models ?? []).map((m) => m.name); } catch { return []; } };
  const unloadOllama = async () => { const names = await ollamaLoaded(); for (const model of names) await fetch('http://127.0.0.1:11434/api/generate', { method: 'POST', body: JSON.stringify({ model, keep_alive: 0 }) }).catch(() => {}); return names; };
  const effectState = () => { const f = newestLog(BC_LOGS); if (!f) return 'unknown'; try { const st = fs.statSync(f), n = Math.min(st.size, 8 * 1048576), fd = fs.openSync(f, 'r'), b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, st.size - n); fs.closeSync(fd); return effectStateFromLog(b.toString('utf8')); } catch { return 'unknown'; } };
  const broadcastAlive = async () => (await procs())?.some((p) => /^nvidia broadcast\.exe$/i.test(p.name)) ?? false;
  const node = (script, args) => run(process.execPath, [`${LAUNCH}/${script}`, ...args], 600000);
  const stopServer = async () => { if (timer) clearInterval(timer); timer = null; gpuSampler.stop();   // R1: the sampler child must not outlive the run
     if (server?.pid) await run('taskkill', ['/F', '/T', '/PID', String(server.pid)]); server = null; try { fs.rmSync(pidFile, { force: true }); } catch { /* none */ } };
  process.on('exit', () => { if (server?.pid) spawnSync('taskkill', ['/F', '/T', '/PID', String(server.pid)]); });   // a normal or thrown exit never leaves our server behind

  const env = {
    gpuTempC: async () => (await smi())?.tempC ?? NaN, thermal: smi,
    privateMB: async () => { if (!server?.pid) return null; const n = Number(await ps(`(Get-Process -Id ${server.pid}).PrivateMemorySize64`)); return Number.isFinite(n) ? n / 1048576 : null; },
    vramPeakMiB: async (t0) => gpuLog.maxSince(t0),   // S2: the max of the 2-s samples since t0; null when none (never an idle reading)
    voidReason: () => watch?.voidReason() ?? (exited ? 'llama-server exited' : null),
    get vramBaselineMiB() { return vramBaselineMiB; },
  };
  const checkAll = async ({ serverUp }) => {
    const g = await gateWithUnload({ run: () => node('machine-gate.mjs', gateArgs({ serverUp })).then((r) => [r.stdout, r.status]), unload: unloadOllama });
    if (!g.ok) return { ok: false, why: `${g.why} (n4 machine-gate)` };
    const pr = await procs(), ls = await listeners(); if (!pr || !ls) return { ok: false, why: 'process or listener list unreadable' };
    const lo = (await import('./lib/gates.mjs')).classifyLlamaLeftovers({ procs: pr, listeners: ls, pidFile: readPidFile() }); if (lo.action === 'wait') return { ok: false, why: `foreign llama-server or listener on 8091/8092 (pids ${lo.foreign.join(',')})` };
    const bc = await ensureBroadcast({ alive: broadcastAlive, effectState, restore: () => node('wait-idle.mjs', ['--start-broadcast', '--idle-min', '0', '--interval-s', '1']), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) }); if (!bc.ok) return { ok: false, why: bc.why };
    const fwk = await foreignWork({ snapshot: procSnap, sleep: (ms) => new Promise((r) => setTimeout(r, ms)), ours: () => [process.pid, server?.pid].filter(Boolean) }); if (!fwk.ok) return fwk;   // R4 / PREREG G1
    const c = await counters(); return commitGate({ counters: c, serverUp, privateOursMB: (await env.privateMB()) ?? 0, R });
  };
  const cleanStart = async () => ensureCleanStart({ procs: (await procs()) ?? [], listeners: (await listeners()) ?? [], pidFile: readPidFile(), kill, sleep: (ms) => new Promise((r) => setTimeout(r, ms)), isAlive });
  const gates = {
    start: () => startGateFlow({ clean: cleanStart, wait: async () => idleVerdict((await node('wait-idle.mjs', ['--idle-min', '10', '--start-broadcast'])).status), check: () => checkAll({ serverUp: false }) }),   // our leftover server is killed before machine-gate code 24 can refuse it
    async round() { const r = await checkAll({ serverUp: !!server }); if (r.ok) watch?.clearOllama(); return r; },   // R3: the gate unloaded Ollama; the flag is per block
    async block(privMB) { const c = await counters(); const r = commitGate({ counters: c, serverUp: !!server, privateOursMB: privMB ?? 0, R }); await clearOllamaAfterGate({ ok: r.ok, unload: unloadOllama, loaded: ollamaLoaded, clear: () => watch?.clearOllama() }); return r; },   // round 3: unload, re-read, then clear
  };
  async function loadServer() {
    if (server) return { loadMs: null };
    const clean = await cleanStart(); if (!clean.ok) throw new Error(`REFUSED: ${clean.why}`);
    vramBaselineMiB = (await smi())?.vramMiB ?? null;   // G7: the VRAM baseline before the load
    gpuSampler.start();
    const r = await loadServerChecked({
      spawnServer: async () => { exited = false; server = spawn(LLAMA_EXE, LLAMA_ARGS, { windowsHide: true, stdio: ['ignore', fs.openSync(path.join(outDir, 'llama.log'), 'a'), fs.openSync(path.join(outDir, 'llama.err.log'), 'a')] }); server.on('exit', () => { exited = true; }); fs.writeFileSync(pidFile, JSON.stringify({ pid: server.pid, path: LLAMA_EXE })); return server; },
      health: async () => { try { return (await fetch(`http://127.0.0.1:${LLAMA_PORT}/health`)).ok; } catch { return false; } }, listenerPid, exited: () => exited, sleep: (ms) => new Promise((x) => setTimeout(x, ms)), healthMaxS: HEALTH_MAX_S,
    });
    const wd = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', watchdogPs(process.pid, server.pid)], { windowsHide: true, stdio: 'ignore', detached: true }); wd.on('error', () => {}); wd.unref();   // a hard node exit still kills our server
    watch = makeMemWatch({ counters, mem: makeMemStop(), stopServer, ollamaLoaded }); timer = setInterval(() => { watch.tick().catch(() => {}); }, MEM_STOP.sampleMs);
    return { loadMs: r.loadMs, vramBaselineMiB };
  }
  async function reloadServer() { await stopServer(); return loadServer(); }
  void log; return { env, gates, loadServer, reloadServer, stopServer, effectState };
}
