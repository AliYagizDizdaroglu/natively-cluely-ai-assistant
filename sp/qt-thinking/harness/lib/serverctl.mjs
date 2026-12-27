// Server control, memory watch, machine-gate and wait-idle wrappers, GPU sampler, listeners parser: the DECIDABLE parts of env.mjs, injectable so a fake machine tests them (B4, B5, B7, S1, S2).
// The real gate tools of n4-1215/launch (machine-gate.mjs, wait-idle.mjs) and q4-1210/night/keepawake.mjs are CALLED, not reimplemented.
import { classifyLlamaLeftovers, commitCheck } from './gates.mjs';
import { LLAMA_PORT } from '../config.mjs';
import { makeOverlap } from '../../../q4-1210/night/overlap.mjs';
import { OVERLAP } from '../../../q4-1210/night/config.mjs';

// ---- B5: a stale server of ours is killed before a load; a foreign one is never touched -------------------------------------------------------------
export async function ensureCleanStart({ procs, listeners, pidFile, kill, sleep, isAlive }) {
  const c = classifyLlamaLeftovers({ procs, listeners, pidFile });
  if (c.action === 'wait') return { ok: false, why: `foreign llama-server or listener (pids ${c.foreign.join(',')}); nothing killed`, killed: [] };
  if (c.action === 'kill-stale') {
    for (const pid of c.kill) await kill(pid);
    for (let i = 0; i < 20 && c.kill.some((p) => isAlive(p)); i++) await sleep(500);
    if (c.kill.some((p) => isAlive(p))) return { ok: false, why: `stale server ${c.kill.join(',')} did not exit`, killed: c.kill };
  }
  return { ok: true, killed: c.kill };
}

/** Spawn, then wait for /health. The listener on the port must be OUR pid (an old orphan would also answer /health), and our process must stay alive. Returns { loadMs }. */
export async function loadServerChecked({ spawnServer, health, listenerPid, exited, sleep, now = Date.now, healthMaxS = 300 }) {
  const t0 = now(), server = await spawnServer();
  for (let i = 0; i < healthMaxS; i++) {
    await sleep(1000);
    if (exited()) throw new Error('llama-server exited while loading');
    if (await health()) {
      const owner = await listenerPid(LLAMA_PORT);
      if (owner !== server.pid) throw new Error(`port ${LLAMA_PORT} is held by pid ${owner}, not our server ${server.pid}: refusing to measure an orphan`);
      return { loadMs: now() - t0, server };
    }
  }
  throw new Error(`llama-server never became healthy in ${healthMaxS} s`);
}

// the hidden watchdog: when the parent node process is gone, kill OUR server pid (a hard exit must not leave 16 GB behind)
export const watchdogPs = (parentPid, childPid) => `$ErrorActionPreference='SilentlyContinue'\nwhile (Get-Process -Id ${Number(parentPid)}) { Start-Sleep -Seconds 2 }\nStop-Process -Id ${Number(childPid)} -Force\n`;

// Get-NetTCPConnection -State Listen | Select LocalPort,OwningProcess | ConvertTo-Json
export function parseListeners(json) {
  let a; try { a = [].concat(JSON.parse(json)); } catch { return null; }
  return a.filter((x) => x && Number.isFinite(x.LocalPort)).map((x) => ({ port: x.LocalPort, pid: x.OwningProcess }));
}

// ---- B4: the memory watch stops the server at once; a dead sampler voids ----------------------------------------------------------------------------
export function makeMemWatch({ counters, mem, stopServer, ollamaLoaded = null, ollamaEvery = 15, deadAfter = 3 }) {
  let gaps = 0, dead = false, handled = false, ticks = 0, ollamaSeen = null;
  return {
    async tick() {
      ticks++;
      let c = null; try { c = await counters(); } catch { c = null; }
      const ok = c && Number.isFinite(c.commitPct) && Number.isFinite(c.availMB);
      if (!ok) { if (++gaps >= deadAfter) dead = true; } else {
        gaps = 0; const f = mem.feed(c);
        if (f && !handled) { handled = true; await stopServer(); }   // PREREG G3: llama-server stopped at once; the in-flight fetch fails and the block voids
      }
      if (ollamaLoaded && ticks % ollamaEvery === 0 && !ollamaSeen) { const m = await ollamaLoaded(); if (m?.length) ollamaSeen = m; }
    },
    voidReason() {
      if (mem.fired) return `memory stop (commit ${Number(mem.fired.commitPct).toFixed(0)} %, avail ${mem.fired.availMB} MB)`;
      if (dead) return 'RAM sampler dead';
      if (ollamaSeen) return `ollama reappeared (${ollamaSeen.join(',')})`;
      return null;
    },
    clearOllama() { ollamaSeen = null; },   // R3: the flag is per block; called once the gates (which unload Ollama) have passed
    get stopped() { return handled; },
  };
}

// ---- B7: the real gate scripts ----------------------------------------------------------------------------------------------------------------------
// "GATE PASS|FAIL <code> <label> - <detail>" lines + GATE_ALL_PASSED | GATE_FAILED codes=..; exit = lowest failing code.
export function parseGateOutput(stdout, status) {
  const rows = [...String(stdout).matchAll(/^GATE (PASS|FAIL|SKIP|INFO)\s*(\d+)?\s*(.*)$/gm)].map((m) => ({ verdict: m[1], code: m[2] ? Number(m[2]) : null, text: m[3] }));
  const failing = [...new Set(rows.filter((r) => r.verdict === 'FAIL').map((r) => r.code))].sort((a, b) => a - b), passed = /GATE_ALL_PASSED/.test(stdout);
  return { ok: passed && status === 0 && failing.length === 0, failing, rows, status };
}
// our own server up: its process, port 8091 and its VRAM are expected (codes 23, 24 skipped); the foreign-listener rule is applied separately from real listeners (G6)
export const gateArgs = ({ serverUp, vramMaxMiB = null, peak = 0.01 }) => ['--peak', String(peak), ...(serverUp ? ['--skip', '23,24'] : vramMaxMiB != null ? ['--vram', String(vramMaxMiB)] : [])];
/** Runs machine-gate; code 26 alone (a resident Ollama model) is unloaded and the gate re-read ONCE (PREREG G5), recorded in `unloaded`. */
export async function gateWithUnload({ run, unload }) {
  let r = parseGateOutput(...(await run())), unloaded = null;
  if (!r.ok && r.failing.length === 1 && r.failing[0] === 26) { unloaded = await unload(); r = parseGateOutput(...(await run())); }
  return { ...r, unloaded, why: r.ok ? null : `gate codes ${r.failing.join(',') || 'unreadable'}` };
}
// wait-idle exit codes: 0 ready, 28 deadline reached, 29 Broadcast could not start, 2 refused
export const idleVerdict = (status) => ({ ok: status === 0, why: status === 0 ? null : status === 28 ? 'wait-idle deadline reached' : status === 29 ? 'NVIDIA Broadcast could not be started' : `wait-idle exit ${status}` });

// ---- S1: the per-block commit gate with the probe's replacement reserve R ------------------------------------------------------------------------------
export function commitGate({ counters, serverUp, privateOursMB = 0, R }) {
  const k = commitCheck({ committedMB: counters.committedMB, limitMB: counters.limitMB, phase: serverUp ? 'block' : 'load', privateOursMB, ...(R != null ? { R } : {}) });
  return k.ok ? { ok: true } : { ok: false, why: `commit ${k.pct?.toFixed?.(1) ?? 'unreadable'} %` };
}

// ---- S2: a GPU sampler log (nvidia-smi -l 2): the peak since t0 is the max of what was SEEN ---------------------------------------------------------------------
export function makeGpuLog() {
  const s = [];
  return { feed(t, vramMiB) { if (Number.isFinite(vramMiB)) s.push({ t, v: vramMiB }); }, maxSince(t0) { const v = s.filter((x) => x.t >= t0).map((x) => x.v); return v.length ? Math.max(...v) : null; }, get n() { return s.length; } };
}
export const parseSmiMem = (line) => { const p = String(line ?? '').split(',').map((x) => x.trim()); const n = Number(p[1]); return p.length >= 2 && Number.isFinite(n) ? n : null; };   // "timestamp, memory.used"

// ---- G4: Broadcast alive and eye contact 'on'; restore ONCE (start it, wait <= waitMs), still off = not ok (STOP). We never stop Broadcast. -----------------------------------
export async function ensureBroadcast({ alive, effectState, restore, sleep, now = Date.now, waitMs = 60000 }) {
  const read = async () => { if (!(await alive())) return 'not running'; const s = await effectState(); return s === 'on' ? 'on' : `eye contact ${s}`; };
  let s = await read(); if (s === 'on') return { ok: true, restored: false };
  await restore();   // starts Broadcast only if it is absent (wait-idle --start-broadcast); never stops it
  const t0 = now(); for (;;) { s = await read(); if (s === 'on') return { ok: true, restored: true }; if (now() - t0 >= waitMs) return { ok: false, restored: true, why: `Broadcast restore failed: ${s}` }; await sleep(2000); }
}

// R1: the nvidia-smi sampler as an object, so stop (called by stopServer) kills the child and the node event loop can end.
export function makeGpuSampler({ spawnFn, gpuLog, now = Date.now }) {
  let proc = null;
  return {
    start() {
      if (proc) return; const p = proc = spawnFn(); let buf = '';
      p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { gpuLog.feed(now(), parseSmiMem(buf.slice(0, i))); buf = buf.slice(i + 1); } });
      p.on?.('error', () => {});
    },
    stop() { if (proc) { const p = proc; proc = null; try { p.kill(); } catch { /* already gone */ } } },
  };
}

// R4 (PREREG G1): no foreign node/tsc/vitest/esbuild/claude work in the window. Reuses q4-1210/night/overlap.mjs (makeOverlap, its burst threshold and descendant rules): two process
// snapshots `gapMs` apart; a foreign process of those names that used >= the burst CPU between them (or is new and has used that much) refuses the gate. Ours and the app's descendants are excluded.
export async function foreignWork({ snapshot, sleep, ours = () => [], app = () => [], gapMs = 10000, cfg = OVERLAP }) {
  const a = await snapshot(); if (!a) return { ok: false, why: 'process snapshot unreadable (foreign-work check)' };
  await sleep(gapMs); const b = await snapshot(); if (!b) return { ok: false, why: 'process snapshot unreadable (foreign-work check)' };
  const o = makeOverlap({ ours, app, cfg }); o.observe({ t: 0, procs: a }); o.observe({ t: gapMs, procs: b });
  return o.foreign() ? { ok: false, why: `foreign work in the window: ${o.hits.map((h) => `${h.name} pid ${h.pid} (${h.why})`).join(', ')}` } : { ok: true };
}

// The start gate: our own leftover server is cleaned FIRST (machine-gate code 24 would otherwise refuse our own orphan), then the idle wait, then the gates.
export async function startGateFlow({ clean, wait, check }) {
  const c = await clean(); if (!c.ok) return { ok: false, why: c.why };
  const w = await wait(); if (!w.ok) return { ok: false, why: w.why };
  return check();
}

// Round 3: after a gate has passed, Ollama is unloaded and re-read BEFORE its per-block flag is cleared (a model that is still loaded keeps the flag, so the block voids instead of hiding it).
export async function clearOllamaAfterGate({ ok, unload, loaded, clear }) {
  if (!ok) return { cleared: false };
  await unload(); const still = (await loaded()) ?? []; if (still.length) return { cleared: false, still };
  clear(); return { cleared: true };
}
