// llama-server speed probe: the captured prompts of 2026-11-25T03-37-44 in dispatch order via /completion (raw prompt, cache_prompt true).
// Prints per prompt: prompt tokens evaluated (prompt_n; < total means prefix reuse), cached tokens, prompt ms, tok/s, first-token wall ms,
// and a sanity check of the generated text: share of '?' characters (llama.cpp issue #32778) - never the text itself.
// node lcpp-speed.mjs <inkling|qwen> [--port 8090] [--limit N] [--np 24] [--label x]
import fs from 'fs';
const RUN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-11-25T03-37-44-b1-final';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const KIND = process.argv[2], PORT = arg('--port', '8090'), LIMIT = Number(arg('--limit', 1e9)), NP = Number(arg('--np', 24)), LABEL = arg('--label', KIND);
const P = JSON.parse(fs.readFileSync(`${RUN}/interview60.prompts.json`, 'utf8')); const ids = Object.keys(P).slice(0, LIMIT);
const tpl = {
  inkling: (s, u) => `<|message_system|><|content_text|>${s}<|end_message|><|message_system|><|content_text|>Thinking effort level: 0<|end_message|><|message_user|><|content_text|>${u}<|end_message|><|message_model|><|content_text|>`,
  qwen: (s, u) => `<|im_start|>system\n${s}<|im_end|>\n<|im_start|>user\n${u}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n`,
}[KIND];
const samp = KIND === 'inkling' ? { temperature: 1.0, top_p: 1.0, top_k: 0, min_p: 0 } : { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5 };
async function one(id) {
  const t0 = Date.now();
  const res = await fetch(`http://127.0.0.1:${PORT}/completion`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt: tpl(P[id].system, P[id].user), n_predict: NP, cache_prompt: true, stream: true, ...samp }) });
  const rd = res.body.getReader(), dec = new TextDecoder(); let buf = '', first = null, text = '', tim = {};
  for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i;
    while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l.startsWith('data:')) continue; const j = JSON.parse(l.slice(5));
      if (j.content) { if (first === null && j.content.trim()) first = Date.now() - t0; text += j.content; }
      if (j.stop) tim = { ...j.timings, cached: j.tokens_cached }; } }
  const q = text.length ? (text.match(/\?/g) || []).length / text.length : 0;
  return { id, first, prompt_n: tim.prompt_n, cache_n: tim.cache_n, prompt_ms: Math.round(tim.prompt_ms), tps: Math.round(tim.prompt_per_second), genTps: Math.round(tim.predicted_per_second), qShare: +q.toFixed(2), chars: text.length };
}
const rows = []; for (const id of ids) { const r = await one(id); rows.push(r); console.log(JSON.stringify(r)); }
const ok = rows.filter((r) => r.first != null); const qq = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
const sum = { label: LABEL, n: rows.length, firstP50: qq(ok.map((r) => r.first), .5), firstP90: qq(ok.map((r) => r.first), .9), promptNP50: qq(rows.map((r) => r.prompt_n), .5), tpsP50: qq(rows.map((r) => r.tps), .5), maxQShare: Math.max(...rows.map((r) => r.qShare)) };
console.log('SUMMARY', JSON.stringify(sum));
fs.writeFileSync(new URL(`./lcpp.${LABEL}.json`, import.meta.url), JSON.stringify({ sum, rows }, null, 1));
