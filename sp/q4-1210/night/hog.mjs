// q4-1210 night step 1 (U1-P): the harness-owned COMMIT hog (PREREG 1.3). A separate node process (hog-child.mjs, a thin wrapper over runHog) that COMMITS
// memory without touching it (Buffer.allocUnsafeSlow: committed, not written, so Committed Bytes rises while Available barely moves; the calibration before U0
// proves that on the real machine, rule 8). Adapted from q4-1209/night/hog.mjs (read, not edited).
//   grow  +1,024 MB per 2-s tick while % committed < 92 AND hog < 24,576 MB AND C: free >= 15 GB
//   free ALL at % committed >= 95, Available < 1,024 MB or C: free < 10 GB; INSIDE the load window (spawn -> health 200 + 30 s) only Available < 1,024 or the
//   disk floor frees it (N10: the model's own ~16 GB commit is what is being tested)
//   WoW (any image /^wow.*\.exe$/i) appearing = free ALL at once; the hog never starts with WoW present (the parent refuses; the child checks again)
// Lifetime 20 min, parent-pid check, pid file, killed by the parent in `finally`. Frees are followed by gc() (a dropped Buffer is not returned to Windows until V8
// collects it: the q4-1209 review finding), the child is started with --expose-gc and refuses to run without it. Never signals any other process.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { HOG, FAILCLOSED } from './config.mjs';
import { parseTasklist } from './wow.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const HOG_SCRIPT = path.join(HERE, 'hog-child.mjs');
export const HOG_NODE_ARGS = ['--expose-gc', HOG_SCRIPT];

// -> { act: 'grow' | 'hold' | 'free-all', why }   d = { hogMB, commitPct, availMB, cFreeGB, wow, loadWindow }
export function hogTick(d, cfg = HOG) {
  if (d.wow) return { act: d.hogMB > 0 ? 'free-all' : 'hold', why: 'wow' };
  if (d.readAgeMs > FAILCLOSED.hogFreeMs) return { act: d.hogMB > 0 ? 'free-all' : 'hold', why: 'stale' };   // H4b: the counters that protect the machine are blind: free
  if (d.readAgeMs > FAILCLOSED.hogHoldMs) return { act: 'hold', why: 'stale' };
  if (typeof d.availMB === 'number' && d.availMB < cfg.freeAvailBelowMB) return { act: d.hogMB > 0 ? 'free-all' : 'hold', why: 'avail' };
  if (typeof d.cFreeGB === 'number' && d.cFreeGB < cfg.freeDiskBelowGB) return { act: d.hogMB > 0 ? 'free-all' : 'hold', why: 'disk' };
  if (!d.loadWindow && typeof d.commitPct === 'number' && d.commitPct >= cfg.freeCommitPct) return { act: d.hogMB > 0 ? 'free-all' : 'hold', why: 'commit' };
  if (typeof d.commitPct !== 'number' || typeof d.cFreeGB !== 'number') return { act: 'hold', why: 'no-reading' };   // a missing counter never grows the hog
  if (d.hogMB + cfg.stepMB > cfg.capMB) return { act: 'hold', why: 'cap' };
  if (d.cFreeGB < cfg.growMinDiskGB) return { act: 'hold', why: 'disk-grow' };
  if (d.commitPct >= cfg.growBelowCommitPct) return { act: 'hold', why: 'band' };
  return { act: 'grow', why: 'grow' };
}

// a hold with one of these reasons is "the hog stopped growing": the parent starts U1-P's spawn
export const GROWTH_ENDED = new Set(['cap', 'band', 'disk-grow']);

export const fillNothing = (mb) => Buffer.allocUnsafeSlow(mb * 1048576);   // committed, never written

export async function runHog({ cfg = HOG, readCommitPct, readAvail, readCFreeGB, readWow, readAgeMs, readCtl, alloc, gc = () => {}, now, sleep, parentAlive, writeStatus, onTick, maxTicks = Infinity }) {
  let blocks = [], freed = null, ended = null; const t0 = now();
  try {
    for (let tick = 0; tick < maxTicks; tick++) {
      if (!parentAlive() || now() - t0 >= cfg.lifetimeMs) break;
      gc();
      const d = { hogMB: blocks.length * cfg.stepMB, commitPct: readCommitPct(), availMB: readAvail(), cFreeGB: readCFreeGB(), wow: readWow(), readAgeMs: readAgeMs?.(), loadWindow: !!readCtl()?.loadWindow };
      const r = hogTick(d, cfg);
      if (r.act === 'grow') blocks.push(alloc(cfg.stepMB));
      else if (r.act === 'free-all') { blocks = []; gc(); freed = r.why; }
      if (r.act === 'hold' && GROWTH_ENDED.has(r.why) && !ended) ended = r.why;
      writeStatus({ t: now(), hogMB: blocks.length * cfg.stepMB, commitPct: d.commitPct, availMB: d.availMB, cFreeGB: d.cFreeGB, wow: d.wow, loadWindow: d.loadWindow, why: r.why, growthEnded: ended, freed });
      onTick?.(r, d);
      await sleep(cfg.tickMs);
    }
  } finally { blocks = []; gc(); }
}

// ---- stale hog (S0-style): a pid file left by a crashed night; kill only if the command line is OUR hog script ------------------------------------
export async function killStaleHog({ readPidFile, cmdlineOf, kill, removePidFile, script = HOG_SCRIPT }) {
  const rec = readPidFile(); if (!rec) return false;
  let killed = false;
  const cmd = await cmdlineOf(rec.pid);
  if (cmd && String(cmd).toLowerCase().includes(path.basename(script).toLowerCase())) { kill(rec.pid); killed = true; }   // a recycled pid (another command line) is never killed
  removePidFile(); return killed;
}
export const killStaleHogReal = (kill) => killStaleHog({
  readPidFile: () => { try { return JSON.parse(fs.readFileSync(HOG.pidFile, 'utf8')); } catch { return null; } },
  cmdlineOf: (pid) => { const r = spawnSync('powershell', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`], { encoding: 'utf8', timeout: 30000 }); return (r.stdout || '').trim() || null; },
  kill,
  removePidFile: () => { try { fs.rmSync(HOG.pidFile); } catch { /* none */ } },
});

// ---- parent side: start / read / stop ------------------------------------------------------------------------------------------------------
// `capMB` overrides the cap (the calibration commits 2,048 MB). `kill` = the harness signaler (the hog's pid is in the harness's own list).
export function startHog({ capMB, kill, statusFile = HOG.statusFile, ctlFile = HOG.ctlFile } = {}) {
  fs.mkdirSync(path.dirname(HOG.pidFile), { recursive: true });
  for (const f of [statusFile]) { try { fs.rmSync(f); } catch { /* none */ } }
  fs.writeFileSync(ctlFile, JSON.stringify({ loadWindow: false }));
  const args = [...HOG_NODE_ARGS, '--parent', String(process.pid), '--pidfile', HOG.pidFile, '--status', statusFile, '--ctl', ctlFile, ...(capMB ? ['--cap', String(capMB)] : [])];
  const child = spawn(process.execPath, args, { windowsHide: true, stdio: 'ignore' });
  child.on('error', () => {});
  const stop = () => { if (child.pid) { try { kill(child.pid); } catch { /* already gone */ } } try { fs.rmSync(HOG.pidFile); } catch { /* none */ } };
  return {
    pid: child.pid, status: () => { try { return JSON.parse(fs.readFileSync(statusFile, 'utf8')); } catch { return null; } },
    setLoadWindow: (on) => fs.writeFileSync(ctlFile, JSON.stringify({ loadWindow: !!on })),
    stop,
  };
}

// the child's real dependencies (used only by hog-child.mjs)
export function realHogDeps({ parent, pidFile, statusFile, ctlFile, capMB }) {
  if (typeof globalThis.gc !== 'function') throw new Error('hog: gc() is not exposed; start the hog child with node --expose-gc (a free would not return memory)');
  fs.mkdirSync(path.dirname(pidFile), { recursive: true });
  fs.writeFileSync(pidFile, JSON.stringify({ pid: process.pid, script: HOG_SCRIPT, parent, at: new Date().toISOString() }));
  let commit = null, avail = null, readAt = Date.now();   // one persistent typeperf: % Committed Bytes In Use and Available MBytes
  const tp = spawn('typeperf', ['\\Memory\\% Committed Bytes In Use', '\\Memory\\Available MBytes', '-si', '1'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  let buf = ''; tp.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = /^"[^"]*","(-?[\d.]+)","(-?[\d.]+)"/.exec(buf.slice(0, i).trim()); buf = buf.slice(i + 1); if (m) { commit = Number(m[1]); avail = Number(m[2]); readAt = Date.now(); } } });
  process.on('exit', () => { try { tp.kill(); } catch { /* gone */ } });   // pin-ok: the hog's own typeperf
  const wowNow = () => parseTasklist(spawnSync('tasklist', ['/fo', 'csv', '/nh'], { encoding: 'utf8', timeout: 15000 })).present;   // a failed tasklist = WoW unknown = present (H4a)
  return {
    cfg: capMB ? { ...HOG, capMB: Number(capMB) } : HOG,
    readCommitPct: () => commit, readAvail: () => avail, readAgeMs: () => Date.now() - readAt, readCFreeGB: () => { try { const s = fs.statfsSync('C:\\'); return Math.round((s.bavail * s.bsize) / 1e8) / 10; } catch { return null; } },
    readWow: wowNow, readCtl: () => { try { return JSON.parse(fs.readFileSync(ctlFile, 'utf8')); } catch { return null; } },
    alloc: fillNothing, gc: () => globalThis.gc(),
    now: Date.now, sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    parentAlive: () => { try { process.kill(parent, 0); return true; } catch { return false; } },   // signal 0 = existence check only
    writeStatus: (s) => { try { fs.writeFileSync(statusFile, JSON.stringify(s)); } catch { /* best effort */ } },
  };
}
