// bq-1204 vision: REAL environment (llama-server per model with --mmproj, nvidia-smi, tasklist). Not exercised by tests or --dry.
// The llama-server process is tracked by PID and by its exe path under natively-models; Ollama's runner is never touched except
// through /api/generate keep_alive:0 (reuses the real-helpers selectors). Importing this file starts nothing.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { makeLlamaClient } from './clients.mjs';
import { parseOffload, bonsaiOnGpu, parseSmiNumber, selectBonsaiPids, psEmpty } from './real-helpers.mjs';
import { runProblem } from './coding.mjs';
import { PROJECTORS, verifyProjectors, loadScreenshotPrompt, parseModelfileFrom } from './vision-core.mjs';

const LLAMA_EXE = 'C:\\Users\\sotka\\natively-models\\llama.cpp\\b12854\\llama-server.exe';
const BONSAI = 'C:\\Users\\sotka\\natively-models\\dl-1204\\Ternary-Bonsai-2-27B-Q2_0.gguf';
const DL = 'C:\\Users\\sotka\\natively-models\\dl-1205v';
const OLLAMA = 'http://127.0.0.1:11434', PORT = 8091, QWEN_TAG = 'qwen3.8-27b:ud-q3_k_xl';
const FLAGS = ['-ngl', '99', '-c', '16384', '-fa', 'on', '-b', '2048', '-ub', '1024', '-np', '1', '--cache-ram', '24576', '--jinja', '--port', String(PORT)];   // the text blocks' flags
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const smi = (q) => parseSmiNumber(spawnSync('nvidia-smi', [`--query-gpu=${q}`, '--format=csv,noheader,nounits'], { encoding: 'utf8', timeout: 15000 }).stdout);
const procList = () => { try { const r = spawnSync('powershell', ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | Select-Object ProcessId,Name,CommandLine,ExecutablePath | ConvertTo-Json -Compress'], { encoding: 'utf8', timeout: 30000 }); const j = JSON.parse(r.stdout || '[]'); return Array.isArray(j) ? j : [j]; } catch { return []; } };

export function resolveQwenBlob() {
  const r = spawnSync('ollama', ['show', '--modelfile', QWEN_TAG], { encoding: 'utf8', timeout: 60000 });
  const p = parseModelfileFrom(r.stdout); if (!fs.existsSync(p)) throw new Error(`REFUSED: Qwen blob ${p} does not exist`); return p;
}

export function makeVisionEnv({ root }) {
  const vdir = path.join(root, 'vision'); for (const d of ['raw', 'img', 'logs']) fs.mkdirSync(path.join(vdir, d), { recursive: true });
  const S = { proc: null, n: 0, qwenPath: null, imgs: new Map() };
  const client = makeLlamaClient({ base: `http://127.0.0.1:${PORT}`, firstTokenMs: 60000, totalMs: 120000 });   // screenshots prefill longer than text: 60 s / 120 s
  const env = {
    now: () => Date.now(), sleep,
    log: (l) => { fs.appendFileSync(path.join(vdir, 'run.log'), l + '\n'); console.log(l); },
    wowRunning: () => (spawnSync('tasklist', ['/fo', 'csv', '/nh'], { encoding: 'utf8' }).stdout || '').split('\n').some((l) => /^"Wow\.exe"/i.test(l)),
    gpuMemMB: () => smi('memory.used'), gpuTempC: () => smi('temperature.gpu'),
    serverRunning: () => (!!S.proc && S.proc.exitCode === null) || selectBonsaiPids(procList()).length > 0,
    unloadOllama: async () => { try { await fetch(`${OLLAMA}/api/generate`, { method: 'POST', body: JSON.stringify({ model: QWEN_TAG, keep_alive: 0 }), signal: AbortSignal.timeout(30000) }).then((r) => r.text()); } catch { /* checked below */ }
      for (let i = 0; i < 20; i++) { try { const ps = await (await fetch(`${OLLAMA}/api/ps`, { signal: AbortSignal.timeout(5000) })).json(); if (psEmpty(ps)) return; } catch { return; } await sleep(1000); } },
    stopServer: async () => { const pids = new Set(selectBonsaiPids(procList())); if (S.proc?.pid) pids.add(S.proc.pid); for (const pid of pids) spawnSync('taskkill', ['/F', '/T', '/PID', String(pid)]); S.proc = null; for (let i = 0; i < 20 && env.serverRunning(); i++) await sleep(500); },
    verifyProjectors: () => verifyProjectors({ dir: DL, logText: fs.existsSync(path.join(DL, 'dl.log')) ? fs.readFileSync(path.join(DL, 'dl.log'), 'utf8') : '', sizeOf: (f) => (fs.existsSync(f) ? fs.statSync(f).size : -1) }),
    startServer: async (model, withProjector) => {
      const t0 = Date.now(); S.qwenPath ??= resolveQwenBlob();
      const mm = PROJECTORS.find((p) => p.model === model).file;
      const args = ['-m', model === 'Q' ? S.qwenPath : BONSAI, ...FLAGS, ...(withProjector ? ['--mmproj', path.join(DL, mm)] : [])];
      const logf = path.join(vdir, 'logs', `llama-${++S.n}-${model}${withProjector ? '-mmproj' : ''}.log`), fd = fs.openSync(logf, 'w');
      const memBeforeMB = smi('memory.used');
      S.proc = spawn(LLAMA_EXE, args, { stdio: ['ignore', fd, fd], windowsHide: true });
      for (let i = 0; i < 400; i++) { if (S.proc.exitCode !== null) return { ms: Date.now() - t0, onGpu: false }; try { if ((await fetch(`http://127.0.0.1:${PORT}/health`, { signal: AbortSignal.timeout(2000) })).status === 200) break; } catch { /* starting */ } await sleep(1000); if (i === 399) return { ms: Date.now() - t0, onGpu: false }; }
      // 2026-12-05 abort2 fix: b12854 never logs "offloaded N/N layers" at default verbosity -> judge by the GPU memory rise vs the
      // model GGUF size (the projector adds on top, so the bar stays the model's 90 %). Same helper as the night (bonsaiOnGpu).
      await sleep(3000);
      const g = bonsaiOnGpu({ logText: fs.readFileSync(logf, 'utf8'), memBeforeMB, memAfterMB: smi('memory.used'), fileMB: fs.statSync(model === 'Q' ? S.qwenPath : BONSAI).size / 1048576 });
      fs.appendFileSync(path.join(vdir, 'run.log'), `${new Date().toISOString()} load-check model=${model} mm=${withProjector} ok=${g.ok} how=${g.how} rise=${g.riseMB ?? ''} need=${g.needMB ?? ''}\n`);
      return { ms: Date.now() - t0, onGpu: g.ok };
    },
    chat: (o) => client.chat(o),
    loadScreenshotPrompt: () => loadScreenshotPrompt(),
    imageFor: (id) => { if (!S.imgs.has(id)) S.imgs.set(id, `data:image/jpeg;base64,${fs.readFileSync(path.join(vdir, 'img-app', `${id}.jpg`)).toString('base64')}`); return S.imgs.get(id); },   // the app's transform, pre-converted by vision-render.mjs (lib/vision-image.mjs)
    runProblem: (x) => runProblem(x),
    writeResult: (r) => fs.appendFileSync(path.join(vdir, 'results.jsonl'), JSON.stringify(r) + '\n'),
    writeRaw: (name, text) => fs.writeFileSync(path.join(vdir, 'raw', `${name}.txt`), text),
    writeSummary: (s) => fs.writeFileSync(path.join(vdir, 'summary.json'), JSON.stringify(s, null, 1)),
  };
  return env;
}
