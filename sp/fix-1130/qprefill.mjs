// Can a "pre-read" make Ollama reuse Qwen's (hybrid, recurrent) cache? Raw /api/generate with Qwen's chat template written by hand.
// R0: unrelated prompt (flush). R1: prefix X only, num_predict N1. R2: full prompt = X + rest. Prompt-eval ms of R2 vs a cold full read.
// node qprefill.mjs [--np 0|1]
import fs from 'fs';
const RUN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-11-26T22-07-53-b1-final';
const MODEL = 'qwen3.8-27b:ud-q3_k_xl';
const P = JSON.parse(fs.readFileSync(`${RUN}/interview60.prompts.json`, 'utf8')); const ids = Object.keys(P);
const OPT = { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, num_ctx: 16384, num_batch: 2048 };
const tpl = (s, u) => `<|im_start|>system\n${s}<|im_end|>\n<|im_start|>user\n${u}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n`;
async function gen(tag, prompt, np) {
  const t0 = Date.now();
  const r = await fetch('http://127.0.0.1:11434/api/generate', { method: 'POST', body: JSON.stringify({ model: MODEL, raw: true, stream: false, keep_alive: -1, prompt, options: { ...OPT, num_predict: np } }) }).then((x) => x.json());
  console.log(tag.padEnd(34), 'ptok', String(r.prompt_eval_count ?? '-').padStart(5), 'pms', String(Math.round((r.prompt_eval_duration ?? 0) / 1e6)).padStart(5), 'gen', r.eval_count ?? '-', 'wall', Date.now() - t0, r.error ? 'ERR ' + r.error : '');
}
const a = P[ids[5]], z = P[ids[30]];
const full = tpl(a.system, a.user);
const cut = a.system.length + 30;            // prefix = template head + the whole system part
for (const np of [1, 0]) {
  await gen('flush (other prompt)', tpl(z.system, z.user), 1);
  await gen('cold full', full, 4);
  await gen('flush (other prompt)', tpl(z.system, z.user), 1);
  await gen(`pre-read prefix (num_predict ${np})`, full.slice(0, cut), np);
  await gen('full after pre-read', full, 4);
}
