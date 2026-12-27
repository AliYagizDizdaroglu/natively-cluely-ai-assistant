// bq-1204 informational check (user question "can Ollama run Bonsai?"): `ollama create bonsai-q2-check` from the Bonsai Q2_0 GGUF, three
// short generic prompts of our own, then unload + verify + `ollama rm`. Never ends with a model loaded; total cap 15 min. Writes
// ollama-check.json (numbers, flags and the create error text only; no answers). usage: node ollama-bonsai-check.mjs [--stop-at HH:MM]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { letterShare } from './lib/detectors.mjs';
import { parseStopAt } from './lib/plan.mjs';
import { parseSmiNumber, psEmpty } from './lib/real-helpers.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const NAME = 'bonsai-q2-check';
const GGUF = 'C:\\Users\\sotka\\natively-models\\dl-1204\\Ternary-Bonsai-2-27B-Q2_0.gguf';
const OLLAMA = 'http://127.0.0.1:11434';
export const GENERIC_PROMPTS = ['Explain in two sentences what a hash map is.', 'Write a one-line Python expression that returns the squares of the numbers 1 to 5.', 'Name three planets of the solar system and give one fact about each.'];
const MIN = 60000;

export async function runOllamaCheck({ env, stopAt, capMs = 15 * MIN }) {
  const t0 = env.now(), out = { status: 'DONE', startedAtMs: t0, create: null, prompts: [], capHit: false, unloadVerified: null, removed: false, sizeVramMB: null };
  const log = (k, kv = {}) => env.log(`${new Date(env.now()).toISOString()} ollama-check-${k}${Object.entries(kv).map(([a, b]) => ` ${a}=${typeof b === 'number' || typeof b === 'boolean' ? b : String(b).slice(0, 40).replace(/[^\w.:+\-]/g, '_')}`).join('')}`);
  let created = false, attempted = false;
  try {
    while (env.wowRunning()) { if (env.now() >= stopAt || env.now() - t0 >= capMs) { out.status = 'STOPPED-WOW'; return out; } log('wow-wait'); await env.sleep(2 * MIN); }
    const mem = env.gpuMemMB(); out.gpuMemAtStartMB = mem;
    if (!(await env.ollamaPsEmpty()) || !(mem <= 3000)) { out.status = 'STOPPED-GPU-BUSY'; log('gpu-busy', { mem }); return out; }
    const elapsed = env.now() - t0;
    if (elapsed > 10 * MIN) { out.status = 'SKIPPED-LATE'; log('skipped', { why: 'late', elapsedMin: Math.round(elapsed / MIN) }); return out; }   // the Wow wait ate the window: do not copy 7.6 GB into the night
    const createTimeout = Math.min(10 * MIN, capMs - elapsed - 3 * MIN);
    attempted = true; const c = await env.create(createTimeout); out.create = c; created = !!c.ok; log('create', { ok: !!c.ok, timedOut: !!c.timedOut });
    if (!c.ok) { out.status = 'CREATE-FAILED'; return out; }
    for (const [i, prompt] of GENERIC_PROMPTS.entries()) {
      if (env.now() - t0 + 2 * MIN >= capMs || env.now() >= stopAt) { out.capHit = true; break; }           // a prompt may take up to its 120 s timeout
      try {
        const r = await env.chat(prompt);
        out.prompts.push({ i, ok: !!r.ok, evalCount: r.evalCount, tokPerS: r.evalMs > 0 ? +(r.evalCount / (r.evalMs / 1000)).toFixed(1) : null, letterShare: +letterShare(r.text ?? '').toFixed(3), garbage: letterShare(r.text ?? '') < 0.7 });
        if (i === 0) { const ps = await env.ps(); out.sizeVramMB = Math.round(ps.sizeVram / 1048576); out.sizeMB = Math.round(ps.size / 1048576); out.fullyOnGpu = ps.size > 0 && ps.size === ps.sizeVram; }
      } catch (e) { out.prompts.push({ i, ok: false, error: String(e?.name ?? 'Error').slice(0, 30) }); }
      log('prompt', { i, ok: out.prompts.at(-1).ok });
    }
    return out;
  } finally {
    if (created) try { await env.unload(); for (let i = 0; i < 15; i++) { if (await env.ollamaPsEmpty()) { out.unloadVerified = true; break; } await env.sleep(2000); } out.unloadVerified ??= false; } catch { out.unloadVerified = false; }   // nothing of ours can be loaded unless the create succeeded
    if (attempted) { try { await env.rm(); out.removed = true; } catch { out.removed = false; } }   // also after a failed/timed-out create: it may have finished late
    out.endedAtMs = env.now(); log('end', { status: out.status, unload: !!out.unloadVerified, removed: out.removed }); env.write(out);
  }
}

function realEnv() {
  const lines = [];
  const sh = (args, timeout) => new Promise((res) => { const p = spawn('ollama', args, { windowsHide: true }); let o = ''; p.stdout.on('data', (d) => (o += d)); p.stderr.on('data', (d) => (o += d)); const t = setTimeout(() => { spawnSync('taskkill', ['/F', '/T', '/PID', String(p.pid)]); res({ code: -1, timedOut: true, out: o + ' [timeout]' }); }, timeout); p.on('exit', (code) => { clearTimeout(t); res({ code, out: o }); }); p.on('error', (e) => { clearTimeout(t); res({ code: -2, out: String(e.name) }); }); });
  const ps = async () => (await fetch(`${OLLAMA}/api/ps`, { signal: AbortSignal.timeout(10000) })).json();
  return {
    now: () => Date.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    log: (l) => { fs.appendFileSync(path.join(HERE, 'ollama-check.log'), l + '\n'); console.log(l); },
    wowRunning: () => (spawnSync('tasklist', ['/fo', 'csv', '/nh'], { encoding: 'utf8' }).stdout || '').split('\n').some((l) => /^"Wow\.exe"/i.test(l)),
    gpuMemMB: () => parseSmiNumber(spawnSync('nvidia-smi', ['--query-gpu=memory.used', '--format=csv,noheader,nounits'], { encoding: 'utf8', timeout: 15000 }).stdout),
    ollamaPsEmpty: async () => { try { return psEmpty(await ps()); } catch { return false; } },
    create: async (timeoutMs) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bqoc-')); const mf = path.join(d, 'Modelfile'); fs.writeFileSync(mf, `FROM ${GGUF}\n`); const r = await sh(['create', NAME, '-f', mf], timeoutMs); return r.code === 0 ? { ok: true } : { ok: false, timedOut: !!r.timedOut, errText: r.out.replace(/\s+/g, ' ').slice(-400) }; },
    chat: async (prompt) => { const ac = new AbortController(), t = setTimeout(() => ac.abort(), 120000); try { const r = await fetch(`${OLLAMA}/api/chat`, { method: 'POST', signal: ac.signal, body: JSON.stringify({ model: NAME, stream: false, think: false, options: { num_predict: 200 }, messages: [{ role: 'user', content: prompt }] }) }); if (!r.ok) return { ok: false }; const j = await r.json(); return { ok: true, evalCount: j.eval_count, evalMs: (j.eval_duration ?? 0) / 1e6, text: j.message?.content ?? '' }; } finally { clearTimeout(t); } },
    ps: async () => { const m = (await ps()).models?.[0] ?? {}; return { size: m.size ?? 0, sizeVram: m.size_vram ?? 0 }; },
    unload: async () => { await fetch(`${OLLAMA}/api/generate`, { method: 'POST', body: JSON.stringify({ model: NAME, keep_alive: 0 }), signal: AbortSignal.timeout(30000) }).then((r) => r.text()).catch(() => {}); },
    rm: async () => { const r = await sh(['rm', NAME], 2 * MIN); if (r.code !== 0) throw new Error('rm failed'); },
    write: (j) => fs.writeFileSync(path.join(HERE, 'ollama-check.json'), JSON.stringify(j, null, 1)),
    lines,
  };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--stop-at'); const stopAt = i > 0 ? parseStopAt(process.argv[i + 1]).getTime() : Date.now() + 3 * 3600000;
  const r = await runOllamaCheck({ env: realEnv(), stopAt }); console.log(`OLLAMA-CHECK ${r.status} create=${r.create?.ok} prompts=${r.prompts.length}`);
  process.exit(r.status === 'DONE' ? 0 : 1);
}
