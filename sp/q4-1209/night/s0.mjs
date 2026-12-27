// q4-1209 night S0 preflight (PREREG rev1.1 S0). Any failure: wait 10 min, retry once; a second failure = STOP (no GPU step runs, reported INFRA).
// Checks: Broadcast running + eye contact 'on' (night-q2 camera reader; Broadcast started only if absent, NEVER stopped), Ollama /api/version (`ollama serve`
// hidden once if down) + nothing resident, nothing foreign on port 8091 (ours is stopped by path; a foreign one is NEVER killed), the model files at their
// exact sizes, free disk >= 10 GB, a stale hog of ours killed, keep-awake requested. Records names + MB only (GPU MiB vs 8 Dec's 1,029, available RAM, top 10).
import fs from 'node:fs';
import path from 'node:path';
import { S0, LLAMA_PORT } from './config.mjs';
import { ensureEyeContact } from './eye.mjs';
import { ensureOllama } from './runs.mjs';

const isOurs = (p) => String(p ?? '').replace(/\\/g, '/').toLowerCase().includes('/natively-models/');

async function attempt(env) {
  const reasons = [], rec = {};
  rec.keepAwake = await env.keepAwake?.() ?? false;
  rec.staleHogKilled = await env.killStaleHog?.() ?? false;
  // Ollama first: Broadcast must come up with nothing resident (the reverse order is unproven, review 8)
  try { rec.ollamaVersion = await ensureOllama(env); const foreign = await env.unloadOllama(); if (foreign?.length) rec.unloadedModels = foreign; if (!(await env.ollamaPsEmpty())) reasons.push('Ollama still has a model resident after unload'); }
  catch (e) { reasons.push(`Ollama not answering /api/version after one restart (${String(e.message).slice(0, 80)})`); }
  const eye = await ensureEyeContact(env, { unit: 's0' });
  rec.eye = eye; if (!eye.ok) reasons.push(`Broadcast eye contact not on: ${eye.reason}`);
  const ls = await env.portListeners(LLAMA_PORT), foreign = ls.filter((l) => !isOurs(l.path));
  if (foreign.length) reasons.push(`foreign process on port ${LLAMA_PORT} (pid ${foreign.map((l) => l.pid).join(',')}); never killed`);
  else if (ls.length) await env.stopBonsai();   // ours: stopped by path
  rec.files = S0.files.map((f) => { const bytes = env.fileSize(f.path); if (bytes !== f.bytes) reasons.push(`model file ${f.path.split('\\').pop()}: ${bytes ?? 'missing'} B, expected ${f.bytes}`); return { name: f.path.split('\\').pop(), bytes }; });
  const disk = env.diskFreeGB(); rec.diskFreeGB = disk;
  if (!(disk >= S0.diskMinGB)) reasons.push(`free disk ${disk} GB < ${S0.diskMinGB} GB`);
  rec.gpuMiB = env.gpuMemMB(); rec.gpuVs8DecMiB = rec.gpuMiB - S0.gpuBaseline8DecMiB; rec.ramAvailMB = env.ramAvailMB();
  rec.top = env.topProcesses().slice(0, S0.topN).map((p) => ({ name: p.name, mb: p.mb }));
  return { ok: reasons.length === 0, reasons, record: rec };
}

export async function runS0({ env, outFile }) {
  const attempts = [];
  for (let i = 0; i < 2; i++) {
    const a = await attempt(env); attempts.push({ ok: a.ok, reasons: a.reasons });
    env.log?.(`${new Date(env.now()).toISOString()} s0 attempt ${i + 1} ${a.ok ? 'PASS' : 'FAIL ' + a.reasons.join('; ')}`);
    if (a.ok) { const r = { status: 'PASS', attempts, reasons: [], record: a.record, at: new Date(env.now()).toISOString() }; write(outFile, r); return r; }
    if (i === 0) await env.sleep(S0.retryWaitMs);
    else { const r = { status: 'STOP', attempts, reasons: a.reasons, record: a.record, at: new Date(env.now()).toISOString() }; write(outFile, r); return r; }
  }
}
const write = (f, r) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(r, null, 1)); };
