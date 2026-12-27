// Scheduled before the flight (task Natively-qwen-warm): start Ollama and load the shadow model, unless World of Warcraft is
// running (it holds VRAM; the 13 GB model would spill to CPU). Appends one line per step to qwen-warm.log beside this file.
const fs = require('fs'), path = require('path'), { execSync, spawn } = require('child_process');
const LOG = path.join(__dirname, 'qwen-warm.log');
const log = (s) => fs.appendFileSync(LOG, `${new Date().toISOString()} ${s}\n`);
const MODEL = 'qwen3.8-27b:ud-q3_k_xl';
// A copy of OPTIONS in electron/llm/qwenShadow.ts: keep them equal. Ollama reloads a loaded model when num_ctx / num_batch differ,
// so a load without them would be reloaded by the first Qwen leg.
const OPTIONS = { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, num_ctx: 16384, num_batch: 2048, num_predict: 1024 };
const OLLAMA_APP = path.join(process.env.LOCALAPPDATA || 'C:/Users/sotka/AppData/Local', 'Programs', 'Ollama', 'ollama app.exe');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
    const tl = execSync('tasklist', { encoding: 'utf8' });
    if (/^Wow\.exe/im.test(tl)) { log('SKIP: Wow.exe is running (VRAM); the first shadow call will load the model instead'); return; }
    const up = async () => { try { return (await fetch('http://127.0.0.1:11434/api/version')).ok; } catch { return false; } };
    if (!(await up())) { spawn(OLLAMA_APP, [], { detached: true, stdio: 'ignore' }).unref(); log('started ollama app'); }
    for (let i = 0; i < 60 && !(await up()); i++) await sleep(1000);
    if (!(await up())) { log('FAIL: Ollama server not up after 60 s'); return; }
    const t0 = Date.now();
    const r = await fetch('http://127.0.0.1:11434/api/generate', { method: 'POST', body: JSON.stringify({ model: MODEL, keep_alive: '30m', options: OPTIONS }) });
    log(`load ${MODEL}: HTTP ${r.status} in ${Date.now() - t0} ms`);
    const ps = await (await fetch('http://127.0.0.1:11434/api/ps')).json();
    log(`loaded: ${(ps.models || []).map((m) => `${m.name} vram=${Math.round((m.size_vram || 0) / 1e9)}GB of ${Math.round((m.size || 0) / 1e9)}GB`).join('; ') || 'none'}`);
    try { log('gpu ' + execSync('nvidia-smi --query-gpu=temperature.gpu,memory.used --format=csv,noheader', { encoding: 'utf8' }).trim()); } catch { }
})().catch((e) => log('ERROR ' + e.message));
