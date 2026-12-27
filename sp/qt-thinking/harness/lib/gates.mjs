// Pure gate logic (PREREG section 7: G1-G8, thermal log, cooling). The real machine reads live in env.mjs; everything decidable is decided here, so a fake env tests it.
import { COMMIT, THERMAL, GATE_WAIT, LLAMA_PORT, LLAMA_FOREIGN_PORT } from '../config.mjs';

// nvidia-smi --query-gpu=temperature.gpu,clocks.sm,clocks_throttle_reasons.sw_thermal_slowdown,power.draw,memory.used --format=csv,noheader,nounits
// The flag must match "Active" EXACTLY (the 11-11 regex matched "Not Active"). Anything else unreadable = null (never false).
export function parseThermalLine(line) {
  const p = String(line ?? '').split(',').map((s) => s.trim()); if (p.length < 5) return null;
  const [t, sm, flag, pw, mem] = p, n = (x) => (x !== '' && Number.isFinite(Number(x)) ? Number(x) : null);
  const tempC = n(t); if (tempC === null) return null;
  return { tempC, smClockMHz: n(sm), swThermalSlowdown: flag === 'Active' ? true : flag === 'Not Active' ? false : null, powerW: n(pw), vramMiB: n(mem) };
}

// G2. load: (committed + R) < 90 % of the limit. block: (committed - private_ours + max(private_ours + 1,024, R)) < 90 %.
export function commitCheck({ committedMB, limitMB, phase, privateOursMB = 0, R = COMMIT.blockReserveMB }) {
  if (![committedMB, limitMB].every(Number.isFinite)) return { ok: false, why: 'commit unreadable' };
  const reserveMB = phase === 'load' ? COMMIT.loadReserveMB : Math.max(privateOursMB + COMMIT.privateMarginMB, R);
  const usedMB = phase === 'load' ? committedMB + reserveMB : committedMB - privateOursMB + reserveMB;
  const pct = (usedMB / limitMB) * 100;
  return { ok: pct < COMMIT.pct, pct, usedMB, reserveMB };
}

// G6. procs [{pid,name,path}], listeners [{port,pid}], pidFile {pid,path} (ours from the last run). A foreign llama-server or a foreign listener on 8091/8092 = wait, nothing killed.
export function classifyLlamaLeftovers({ procs, listeners, pidFile }) {
  const llamas = procs.filter((p) => /^llama-server(\.exe)?$/i.test(p.name));
  const isOurs = (pid, p) => !!pidFile && pid === pidFile.pid && (!p || String(p.path).toLowerCase() === String(pidFile.path).toLowerCase());
  const foreign = [], stale = [];
  for (const p of llamas) (isOurs(p.pid, p) ? stale : foreign).push(p.pid);
  for (const l of listeners) if ([LLAMA_PORT, LLAMA_FOREIGN_PORT].includes(l.port) && !isOurs(l.pid, null) && !foreign.includes(l.pid)) foreign.push(l.pid);
  if (foreign.length) return { action: 'wait', kill: [], foreign };
  return stale.length ? { action: 'kill-stale', kill: stale, foreign: [] } : { action: 'ok', kill: [], foreign: [] };
}
export const ollamaAction = (ps) => { const m = (ps?.models ?? []).map((x) => x.name ?? x.model); return m.length ? { action: 'unload', unload: m } : { action: 'ok', unload: [] }; };
export const hashPrefixOk = (sha, prefix) => String(sha).toUpperCase().startsWith(String(prefix).toUpperCase());

// wait 10 min up to 6 times between checks, then STOP (the check returns {ok, why})
export async function waitForGate({ check, sleep, waitMs = GATE_WAIT.waitMs, tries = GATE_WAIT.tries }) {
  let last = null;
  for (let i = 1; i <= tries; i++) {
    last = await check(); if (last.ok) return { ok: true, tries: i, last };
    if (i < tries) await sleep(waitMs);
  }
  return { ok: false, tries, last };
}

// cooling before every measured request: wait until <= 75 C (poll 3 s, cap 180 s, then go on with cooled:false). >= 90 C: wait up to 300 s; still >= 90 = the block is void.
export async function coolBeforeRequest({ env, sleep, now }) {
  const t0 = now(); let tempC = await env.gpuTempC();
  if (tempC >= THERMAL.voidAtC) {
    while (tempC >= THERMAL.voidAtC && now() - t0 < THERMAL.voidWaitMaxMs) { await sleep(THERMAL.pollMs); tempC = await env.gpuTempC(); }
    if (tempC >= THERMAL.voidAtC) return { cooled: false, void: true, tempC, waitedMs: now() - t0 };
  }
  const c0 = now();
  while (tempC > THERMAL.waitAboveC && now() - c0 < THERMAL.waitMaxMs) { await sleep(THERMAL.pollMs); tempC = await env.gpuTempC(); }
  return { cooled: tempC <= THERMAL.waitAboveC, void: false, tempC, waitedMs: now() - t0 };
}
