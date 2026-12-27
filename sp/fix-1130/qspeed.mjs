// fix-1130 Qwen speed probe: the 42 captured prompts of 2026-11-25T03-37-44 in dispatch order, sent exactly like qwenLocal.ts
// (/api/chat, think:false, keep_alive -1, the shadow OPTIONS) except num_predict 24 (we only time the first token; num_predict is not a
// runner option, so no reload). Records first-token ms, prompt tokens Ollama actually evaluated (ptok; < full means prefix reuse) and
// prompt-eval ms. Never prints prompt or answer text.
// node qspeed.mjs <label> [--port 11434] [--model M] [--ctx N] [--batch N] [--limit N] [--shuffle]
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const RUN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-11-25T03-37-44-b1-final';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const LABEL = process.argv[2]; if (!LABEL || LABEL.startsWith('--')) { console.log('usage: qspeed.mjs <label> [...]'); process.exit(2); }
const PORT = arg('--port', '11434'), MODEL = arg('--model', 'qwen3.8-27b:ud-q3_k_xl');
const OPT = { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, num_ctx: Number(arg('--ctx', 16384)), num_batch: Number(arg('--batch', 2048)), num_predict: 24 };
const LIMIT = Number(arg('--limit', 1e9));
const P = JSON.parse(fs.readFileSync(`${RUN}/interview60.prompts.json`, 'utf8'));
let ids = Object.keys(P).slice(0, LIMIT);
if (process.argv.includes('--shuffle')) { let s = 7; ids = ids.map((v) => [((s = (s * 9301 + 49297) % 233280) / 233280), v]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); }
async function one(id) {
  const t0 = Date.now();
  const res = await fetch(`http://127.0.0.1:${PORT}/api/chat`, { method: 'POST', body: JSON.stringify({ model: MODEL, stream: true, think: false, keep_alive: -1, options: OPT,
    messages: [{ role: 'system', content: P[id].system }, { role: 'user', content: P[id].user }] }) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const rd = res.body.getReader(), dec = new TextDecoder(); let buf = '', first = null, meta = {};
  for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i;
    while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l) continue; const j = JSON.parse(l); if (j.error) throw new Error(j.error);
      if (first === null && j.message?.content?.trim()) first = Date.now() - t0;
      if (j.done) meta = { ptok: j.prompt_eval_count, pms: Math.round((j.prompt_eval_duration ?? 0) / 1e6), load: Math.round((j.load_duration ?? 0) / 1e6) }; } }
  return { id, first, ...meta };
}
// warm: load the model with these exact options (not timed)
await one(ids[ids.length - 1]);
const rows = [];
for (const id of ids) { try { rows.push(await one(id)); } catch (e) { rows.push({ id, err: String(e.message || e) }); } }
const ok = rows.filter((r) => r.first != null), q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
const out = { label: LABEL, port: PORT, model: MODEL, opt: OPT, n: rows.length, errors: rows.length - ok.length,
  firstP50: q(ok.map((r) => r.first), .5), firstP90: q(ok.map((r) => r.first), .9), firstMax: Math.max(...ok.map((r) => r.first)),
  ptokP50: q(ok.map((r) => r.ptok), .5), ptokSum: ok.reduce((a, r) => a + r.ptok, 0), pmsP50: q(ok.map((r) => r.pms), .5),
  tokPerS: Math.round(ok.reduce((a, r) => a + r.ptok, 0) / (ok.reduce((a, r) => a + r.pms, 0) / 1000)), maxLoadMs: Math.max(...ok.map((r) => r.load || 0)), rows };
fs.writeFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), `qspeed.${LABEL}.json`), JSON.stringify(out, null, 1));
const { rows: _r, ...summary } = out; console.log(JSON.stringify(summary));
