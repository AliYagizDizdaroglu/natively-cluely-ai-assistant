// Does Ollama reuse Qwen's KV cache at all? A then A (identical), then A' = A with only the last 200 chars of the user part changed,
// then B (next captured prompt). Prints prompt tokens evaluated + first-token ms. node qreuse.mjs [--port 11434] [--model M]
import fs from 'fs';
const RUN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-11-25T03-37-44-b1-final';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const PORT = arg('--port', '11434'), MODEL = arg('--model', 'qwen3.8-27b:ud-q3_k_xl');
const OPT = { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, num_ctx: 16384, num_batch: 2048, num_predict: 8 };
const P = JSON.parse(fs.readFileSync(`${RUN}/interview60.prompts.json`, 'utf8')); const ids = Object.keys(P);
async function one(tag, s, u) {
  const t0 = Date.now();
  const r = await fetch(`http://127.0.0.1:${PORT}/api/chat`, { method: 'POST', body: JSON.stringify({ model: MODEL, stream: false, think: false, keep_alive: -1, options: OPT,
    messages: [{ role: 'system', content: s }, { role: 'user', content: u }] }) }).then((x) => x.json());
  console.log(tag.padEnd(28), 'ptok', String(r.prompt_eval_count).padStart(5), 'pms', String(Math.round(r.prompt_eval_duration / 1e6)).padStart(5), 'wall', Date.now() - t0);
}
const a = P[ids[10]], b = P[ids[11]];
await one('A (cold-ish)', a.system, a.user);
await one('A again (identical)', a.system, a.user);
await one("A' (tail of user changed)", a.system, a.user.slice(0, -200) + 'x'.repeat(200));
await one('A again', a.system, a.user);
await one('A with user tail appended', a.system, a.user + '\nAnd one more line.');
await one('B (next prompt)', b.system, b.user);
