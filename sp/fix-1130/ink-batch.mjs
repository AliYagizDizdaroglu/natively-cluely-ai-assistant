// Inkling prompt-read speed vs num_batch (Ollama 0.40.18, UD-IQ3_XXS, ctx 8192): 6 captured prompts per batch size, num_predict 1,
// raw prompt in the fix-1126 replay2 template. Prints tokens/s per batch size. Unloads Qwen first, Inkling at the end.
import fs from 'fs';
const RUN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-11-25T03-37-44-b1-final';
const MODEL = 'hf.co/unsloth/Inkling-2-Mini-GGUF:UD-IQ3_XXS';
const P = JSON.parse(fs.readFileSync(`${RUN}/interview60.prompts.json`, 'utf8')); const ids = Object.keys(P).slice(0, 7);
const base = (s, u) => `<|message_system|><|content_text|>${s}<|end_message|><|message_system|><|content_text|>Thinking effort level: 0<|end_message|><|message_user|><|content_text|>${u}<|end_message|><|message_model|><|content_thinking|>`;
const api = (p, b) => fetch('http://127.0.0.1:11434' + p, { method: 'POST', body: JSON.stringify(b) }).then((x) => x.json());
await api('/api/generate', { model: 'qwen3.8-27b:ud-q3_k_xl', keep_alive: 0 });
for (const nb of [512, 1024, 2048]) {
  const opt = { temperature: 1.0, top_p: 1.0, top_k: 0, min_p: 0, num_ctx: 8192, num_batch: nb, num_predict: 1 };
  let tok = 0, ms = 0, err = '';
  for (let i = 0; i < ids.length; i++) {
    const r = await api('/api/generate', { model: MODEL, raw: true, stream: false, keep_alive: -1, prompt: base(P[ids[i]].system, P[ids[i]].user), options: opt });
    if (r.error) { err = r.error; break; }
    if (i === 0) continue;                    // first = load/warm
    tok += r.prompt_eval_count; ms += r.prompt_eval_duration / 1e6;
  }
  const ps = await fetch('http://127.0.0.1:11434/api/ps').then((x) => x.json());
  const m = ps.models?.[0]; const vram = m ? `${(m.size_vram / 2 ** 30).toFixed(1)}/${(m.size / 2 ** 30).toFixed(1)} GB on GPU` : '-';
  console.log(`num_batch ${nb}: ${err ? 'ERR ' + err : Math.round(tok / (ms / 1000)) + ' tok/s over ' + tok + ' tokens'}  ${vram}`);
}
await api('/api/generate', { model: MODEL, keep_alive: 0 });
