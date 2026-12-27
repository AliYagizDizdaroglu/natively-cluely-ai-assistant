// q4-1209 night S1-P: the harness-owned memory hog (PREREG rev1.1). A separate node process (hog-child.mjs, a thin wrapper over runHog) that
// allocates 256 MB Buffers filled with RANDOM bytes (written page by page; random data defeats Windows memory compression), at 1 s ticks, at most
// ONE block per tick, reading Available itself (os.freemem, calibrated = \Memory\Available MBytes to within 10 MB on the live machine):
//   grow one block while Available > 3,584 MB (never while Available < 2,048, while % Committed Bytes In Use >= 85, or above the 12,288 MB cap);
//   free one block while Available < 2,560; free ALL blocks at once if Available < 1,024 (someone else needs the memory).
// No page locking, no action on any other process. It ends on its parent dying, its own 20-min lifetime, or being killed; every block is dropped on exit.
// The parent kills it in `finally`; the pid file lets S0 kill a stale one of ours (checked by command line, never by pid alone).
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { S1P } from './config.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const HOG_SCRIPT = path.join(HERE, 'hog-child.mjs');
export const HOG_NODE_ARGS = ['--expose-gc', HOG_SCRIPT];

export function hogTick({ blocks, avail, commitPct }, cfg = S1P) {
  if (avail < cfg.freeAllBelowMB) return blocks > 0 ? 'free-all' : 'hold';
  if (avail < cfg.freeBelowMB) return blocks > 0 ? 'free-one' : 'hold';
  if (avail > cfg.growAboveMB && avail >= cfg.noGrowBelowMB && (blocks + 1) * cfg.blockMB <= cfg.capMB && commitPct !== null && commitPct !== undefined && commitPct < cfg.commitStopPct) return 'grow';
  return 'hold';
}

export const fillRandom = (buf) => { crypto.randomFillSync(buf); return buf; };

// Dropping the last reference to a Buffer does NOT return its memory to Windows until V8 collects it, and a process that holds little JS heap
// never collects (review finding 2: probe P2 kept 128 MB eight seconds after the drop). So every free is followed by gc() and the status reports the REAL
// held bytes (process.memoryUsage().arrayBuffers), not blocks x 256. The child is started with --expose-gc and refuses to run without it.
export async function runHog({ cfg = S1P, readAvail, readCommitPct, alloc, free, gc = () => {}, heldMB, now, sleep, parentAlive, writeStatus, onTick, maxTicks = Infinity }) {
  const blocks = [], t0 = now();
  try {
    for (let tick = 0; tick < maxTicks; tick++) {
      if (!parentAlive() || now() - t0 >= cfg.lifetimeMs) break;
      gc();   // every tick starts with a collection: one gc right after a free can leave pages behind (review round 2 A)
      const avail = readAvail(), commitPct = readCommitPct(), act = hogTick({ blocks: blocks.length, avail, commitPct }, cfg);
      if (act === 'grow') blocks.push(alloc(cfg.blockMB));
      else if (act === 'free-one') { free(blocks.pop()); gc(); }
      else if (act === 'free-all') { while (blocks.length) free(blocks.pop()); gc(); }
      writeStatus({ t: now(), sizeMB: blocks.length * cfg.blockMB, heldMB: heldMB ? Math.round(heldMB()) : blocks.length * cfg.blockMB, availMB: avail, commitPct });
      onTick?.(act);
      await sleep(cfg.loopMs);
    }
  } finally { while (blocks.length) free(blocks.pop()); gc(); }
}

// the real allocator: random-filled Buffers, a forced gc after frees, held bytes from the process itself. Refuses without --expose-gc.
export function realMemory() {
  if (typeof globalThis.gc !== 'function') throw new Error('hog: gc() is not exposed; start the hog child with node --expose-gc (a free would not return memory)');
  return {
    alloc: (mb) => fillRandom(Buffer.allocUnsafe(mb * 1048576)), free: () => {},   // the caller dropped its reference; gc() below returns the pages
    gc: () => globalThis.gc(), heldMB: () => process.memoryUsage().arrayBuffers / 1048576,
  };
}

// ---- stale hog (S0) -----------------------------------------------------------------------------------------------------------------
export async function killStaleHog({ readPidFile, cmdlineOf, kill, removePidFile, script = HOG_SCRIPT }) {
  const rec = readPidFile(); if (!rec) return false;
  let killed = false;
  const cmd = await cmdlineOf(rec.pid);
  if (cmd && String(cmd).toLowerCase().includes(script.toLowerCase())) { kill(rec.pid); killed = true; }   // a recycled pid (another command line) is never killed
  removePidFile(); return killed;
}
export const killStaleHogReal = () => killStaleHog({
  readPidFile: () => { try { return JSON.parse(fs.readFileSync(S1P.pidFile, 'utf8')); } catch { return null; } },
  cmdlineOf: (pid) => { const r = spawnSync('powershell', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`], { encoding: 'utf8', timeout: 30000 }); return (r.stdout || '').trim() || null; },
  kill: (pid) => spawnSync('taskkill', ['/F', '/T', '/PID', String(pid)]),
  removePidFile: () => { try { fs.rmSync(S1P.pidFile); } catch { /* none */ } },
});

// ---- parent side: start / read / stop ------------------------------------------------------------------------------------------------
export function startHog({ statusFile = path.join(HERE, 'out', 'hog.status.json') } = {}) {
  fs.mkdirSync(path.dirname(S1P.pidFile), { recursive: true });
  try { fs.rmSync(statusFile); } catch { /* none */ }
  const child = spawn(process.execPath, [...HOG_NODE_ARGS, '--parent', String(process.pid), '--pidfile', S1P.pidFile, '--status', statusFile], { windowsHide: true, stdio: 'ignore' });
  child.on('error', () => {});
  const kill = () => { if (child.pid) spawnSync('taskkill', ['/F', '/T', '/PID', String(child.pid)]); try { fs.rmSync(S1P.pidFile); } catch { /* none */ } };
  const onExit = () => kill(); process.on('exit', onExit);
  return {
    pid: child.pid, status: () => { try { return JSON.parse(fs.readFileSync(statusFile, 'utf8')); } catch { return null; } },
    stop: () => { process.off('exit', onExit); kill(); },
  };
}

// the child's real dependencies (used only by hog-child.mjs)
export function realHogDeps({ parent, pidFile, statusFile }) {
  fs.mkdirSync(path.dirname(pidFile), { recursive: true });
  fs.writeFileSync(pidFile, JSON.stringify({ pid: process.pid, script: HOG_SCRIPT, parent, at: new Date().toISOString() }));
  let commit = null;   // one persistent typeperf: % Committed Bytes In Use every second
  const tp = spawn('typeperf', ['\\Memory\\% Committed Bytes In Use', '-si', '1'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  let buf = ''; tp.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = /^"[^"]*","(-?[\d.]+)"/.exec(buf.slice(0, i).trim()); buf = buf.slice(i + 1); if (m) commit = Number(m[1]); } });
  process.on('exit', () => { try { tp.kill(); } catch { /* gone */ } });
  return {
    cfg: S1P, readAvail: () => os.freemem() / 1048576, readCommitPct: () => commit,
    ...realMemory(),
    now: Date.now, sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    parentAlive: () => { try { process.kill(parent, 0); return true; } catch { return false; } },
    writeStatus: (s) => { try { fs.writeFileSync(statusFile, JSON.stringify(s)); } catch { /* best effort */ } },
  };
}
