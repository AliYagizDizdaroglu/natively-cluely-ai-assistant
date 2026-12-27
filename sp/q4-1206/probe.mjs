// q4-1206 probe: start llama-server with the harness flags, read GPU rise + memory breakdown, one non-thinking chat, stop.
import fs from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
const EXE = 'C:\\Users\\sotka\\natively-models\\llama.cpp\\b13016\\llama-server.exe';
const GGUF = 'C:\\Users\\sotka\\natively-models\\dl-1206q4\\Qwen4-35B-A3B-UD-IQ2_XS-00001-of-00002.gguf';
const ARGS = ['-m', GGUF, '-ngl', '99', '-c', '16384', '-fa', 'on', '-b', '2048', '-ub', '1024', '-np', '1', '--cache-ram', '24576', '--jinja', '--port', '8091'];
const LOG = new URL('./probe-llama.log', import.meta.url);
const smi = () => Number(spawnSync('nvidia-smi', ['--query-gpu=memory.used', '--format=csv,noheader,nounits'], { encoding: 'utf8' }).stdout.trim());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const before = smi(); const t0 = Date.now();
const fd = fs.openSync(LOG, 'w');
const p = spawn(EXE, ARGS, { stdio: ['ignore', fd, fd], windowsHide: true });
let up = false;
for (let i = 0; i < 600; i++) {
  if (p.exitCode !== null) break;
  try { if ((await fetch('http://127.0.0.1:8091/health', { signal: AbortSignal.timeout(2000) })).status === 200) { up = true; break; } } catch {}
  await sleep(1000);
}
const loadMs = Date.now() - t0;
if (!up) { console.log(JSON.stringify({ up, exit: p.exitCode, loadMs, before })); p.kill(); process.exit(1); }
await sleep(3000);
const after = smi();
const body = { stream: false, chat_template_kwargs: { enable_thinking: false, reasoning_effort: 'off' }, temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, min_p: 0, repeat_penalty: 1.0, max_tokens: 200,
  messages: [{ role: 'system', content: 'You are a helpful assistant.' }, { role: 'user', content: 'In two sentences, what is a hash map?' }] };
const c0 = Date.now();
const j = await (await fetch('http://127.0.0.1:8091/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
const m = j.choices?.[0]?.message ?? {};
console.log(JSON.stringify({ up, loadMs, gpuBeforeMB: before, gpuAfterMB: after, riseMB: after - before, shard1MB: Math.round(fs.statSync(GGUF).size / 1048576),
  chatMs: Date.now() - c0, content: m.content, reasoningChars: (m.reasoning_content ?? '').length, thinkTag: /<think>/i.test(m.content ?? ''), usage: j.usage, timings: j.timings }, null, 1));
spawnSync('taskkill', ['/F', '/T', '/PID', String(p.pid)]);
