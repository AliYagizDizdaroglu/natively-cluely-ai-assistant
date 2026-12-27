// bq-1204 overnight entry point: ollama-bonsai-check.mjs (cap 15 min) -> night.mjs --stop-at 08:00 -> vision.mjs --stop-at 08:40
// (only if vision/READY exists AND the local time is before 08:30; the controller creates READY after review) -> chain.done.
// A failing step never prevents the next. A step that times out is killed with its whole process TREE (taskkill /T), the night's timeout
// is the next 08:30 (absolute). night.mjs keeps its own Wow.exe wait and frozen-hash check. Each exit code goes to chain.log.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { visionWindow, msUntilLocal } from './lib/vision-core.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// exit code, or -1 on timeout (after killing the child and everything it started) / spawn failure
export function runStepTree(scriptPath, args, { timeoutMs, cwd }) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [scriptPath, ...args], { cwd, stdio: 'inherit' });
    const t = setTimeout(() => { spawnSync('taskkill', ['/F', '/T', '/PID', String(p.pid)]); resolve(-1); }, timeoutMs);
    p.on('exit', (code) => { clearTimeout(t); resolve(code ?? -1); }); p.on('error', () => { clearTimeout(t); resolve(-1); });
  });
}
const defaultRun = (script, args, o) => runStepTree(path.join(HERE, script), args, o);
// REVIEW2-vision (a): whatever happened, leave the GPU empty for the day: unload every Ollama model (keep_alive 0) and stop any
// llama-server started from natively-models (never Ollama's own runner). Best effort; each part logs its outcome.
export async function defaultCleanup(line) {
  try {
    const ps = await (await fetch('http://127.0.0.1:11434/api/ps', { signal: AbortSignal.timeout(10000) })).json();
    for (const m of ps.models ?? []) {
      await fetch('http://127.0.0.1:11434/api/generate', { method: 'POST', body: JSON.stringify({ model: m.name, keep_alive: 0 }), signal: AbortSignal.timeout(30000) });
      line(`cleanup unload ${m.name}`);
    }
  } catch (e) { line(`cleanup ollama error ${String(e?.message ?? e).slice(0, 80)}`); }
  const r = spawnSync('powershell', ['-NoProfile', '-Command', "Get-Process llama-server -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*natively-models*' } | ForEach-Object { Stop-Process -Id $_.Id -Force; $_.Id }"], { encoding: 'utf8' });
  line(`cleanup llama-server stopped=[${(r.stdout || '').trim().split(/\s+/).filter(Boolean).join(',')}]`);
}

export async function runChain({ root = HERE, runStep = defaultRun, now = () => new Date(), cleanup = defaultCleanup } = {}) {
  const steps = [], line = (s) => fs.appendFileSync(path.join(root, 'chain.log'), `${new Date().toISOString()} ${s}\n`);
  line('chain start');
  const run = async (name, args, timeoutMs) => {
    const t0 = Date.now(); let exit;
    try { exit = await runStep(name, args, { timeoutMs, cwd: root }); } catch { exit = -1; }
    steps.push({ name, exit, durMin: +((Date.now() - t0) / 60000).toFixed(1) }); line(`step=${name} exit=${exit} durMin=${steps.at(-1).durMin}`);
  };
  try {
    await run('ollama-bonsai-check.mjs', ['--stop-at', '08:00'], 20 * 60000);          // the script caps itself (15 min, no create after minute 10); the rest only kills a hang
    await run('night.mjs', ['--stop-at', '08:00'], msUntilLocal(now(), 8, 30));          // absolute bound: the next 08:30
    const w = visionWindow(now());
    if (!fs.existsSync(path.join(root, 'vision', 'READY'))) { steps.push({ name: 'vision.mjs', exit: null, skipped: 'no-READY' }); line('step=vision.mjs skipped=no-READY'); }
    else if (!w.ok) { steps.push({ name: 'vision.mjs', exit: null, skipped: 'late' }); line('step=vision.mjs skipped=late'); }
    else await run('vision.mjs', ['--stop-at', '08:40'], w.stopAt.getTime() - now().getTime() + 2 * 60000);
  } finally {
    try { await cleanup(line); } catch (e) { line(`cleanup threw ${String(e?.message ?? e).slice(0, 80)}`); }
    fs.writeFileSync(path.join(root, 'chain.done'), JSON.stringify({ at: new Date().toISOString(), steps }, null, 1)); line('chain done');
  }
  return steps;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) { await runChain(); }
