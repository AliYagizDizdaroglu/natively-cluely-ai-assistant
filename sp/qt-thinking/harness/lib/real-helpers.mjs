// bq-1204 pure helpers for the real environment (parsing only; testable without a GPU).
import fs from 'node:fs';
import path from 'node:path';
import { median } from './stats.mjs';

export function parseOffload(logText) {
  const m = [...String(logText).matchAll(/offloaded (\d+)\/(\d+) layers to GPU/g)].at(-1);
  if (!m) return { offloaded: 0, total: 0, ok: false };
  return { offloaded: +m[1], total: +m[2], ok: +m[1] === +m[2] };
}
// 2026-12-05 abort1 fix: llama-server b12854 at default verbosity never prints "offloaded N/N layers", so parseOffload alone failed every
// Bonsai load. An explicit offload line still decides; otherwise the GPU memory rise across the load must reach 90 % of the GGUF size.
export function bonsaiOnGpu({ logText, memBeforeMB, memAfterMB, fileMB }) {
  const o = parseOffload(logText);
  if (o.total > 0) return { ok: o.ok, how: 'log', ...o };
  const rise = memAfterMB - memBeforeMB;
  return { ok: Number.isFinite(rise) && rise >= 0.9 * fileMB, how: 'mem', riseMB: rise, needMB: Math.round(0.9 * fileMB) };
}
export const psEmpty =(ps) => (ps?.models ?? []).length === 0;
export const psFullyOnGpu = (ps) => { const m = ps?.models ?? []; return m.length === 1 && m[0].size > 0 && m[0].size === m[0].size_vram; };

// Broadcast client-core log (PREREG r3.1 1.4): the last EffectCombinationUpdate end line; eye contact is "EC:" among the effects
// (ASSUMPTION: EC = eye contact, as in the 12-02/12-04 logs), count = 0 means the effects were idled down. Values only: on|off|unknown.
export function effectStateFromLog(text) {
  if (!text) return 'unknown';
  const m = [...String(text).matchAll(/EffectCombinationUpdate \| end \| status=\d+ count=(\d+) effects=\[([^\]]*)\]/g)].at(-1);
  if (!m) return 'unknown';
  return +m[1] >= 1 && /\bEC:/.test(m[2]) ? 'on' : 'off';
}
export function newestLog(dir) {
  if (!fs.existsSync(dir)) return null;
  const f = fs.readdirSync(dir).filter((n) => /^NvBroadcastClientCore_log_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}_info\.txt$/.test(n)).sort().at(-1);
  return f ? path.join(dir, f) : null;
}
export function parseSmiLine(line) {
  const p = String(line).split(',').map((s) => s.trim()); if (p.length < 3) return null;
  const memMB = Number(p[1]), tempC = Number(p[2]); return Number.isFinite(memMB) && Number.isFinite(tempC) ? { memMB, tempC } : null;
}
// PREREG 1.8: 1.5 pair identical and 0 different -> applied; all three identical -> ignored; 1.5 pair different -> undecided.
export function classifyPresence({ p1, p2, p0 }) {
  const same = (a, b) => a.sha === b.sha && a.eval === b.eval;
  if (!same(p1, p2)) return 'probe undecided (seed not deterministic)';
  return same(p1, p0) ? 'Ollama ignores presence_penalty' : 'applied';
}
// samples = [[tMs, frameCount], ...]: median of per-second fps over consecutive samples.
export function medianPerSecondFps(samples) {
  const v = []; for (let i = 1; i < samples.length; i++) { const dt = (samples[i][0] - samples[i - 1][0]) / 1000; if (dt > 0) v.push((samples[i][1] - samples[i - 1][1]) / dt); }
  return v.length ? +median(v).toFixed(1) : null;
}

// nvidia-smi output -> number; a missing/garbage stdout is NaN (memOk then fails: the safe direction), never a throw.
export function parseSmiNumber(stdout) { const t = String(stdout ?? '').trim(); const n = Number(t.split('\n')[0]); return t !== '' && Number.isFinite(n) ? n : NaN; }

// Process selection by command line / path, never by image name (Ollama 0.40.18 ships its own lib\ollama\llama-server.exe and runs
// models as `ollama.exe runner ...`). procs = [{ProcessId, Name, CommandLine, ExecutablePath}] from Win32_Process.
const lc = (x) => String(x ?? '').toLowerCase();
const posix = (x) => lc(x).split(String.fromCharCode(92)).join('/');
export function selectOllamaRunnerPids(procs) {
  return procs.filter((p) => (lc(p.Name) === 'ollama.exe' && /\brunner\b/.test(lc(p.CommandLine))) || (lc(p.Name) === 'llama-server.exe' && posix(p.ExecutablePath).includes('/lib/ollama/'))).map((p) => p.ProcessId);
}
export function selectBonsaiPids(procs) { return procs.filter((p) => lc(p.Name) === 'llama-server.exe' && posix(p.ExecutablePath).includes('/natively-models/')).map((p) => p.ProcessId); }
