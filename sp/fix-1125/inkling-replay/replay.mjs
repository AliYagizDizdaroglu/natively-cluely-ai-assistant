// 2026-11-25 lab only: replay the flight's captured prompts through Inkling 2 Mini via /api/generate raw (chat endpoint is broken for it).
// Template order (from /api/show): system messages first, then "Thinking effort level: 0" (0.0 renders as "0") before the first non-system message, then user, then <|message_model|><|content_text|>.
// node replay.mjs [--limit N] [--stop-at HH:MM]   -> inkling-raw.json (resumable). Prints ids, counts, timings only.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const RUN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-11-25T03-37-44-b1-final';
const MODEL = 'hf.co/unsloth/Inkling-2-Mini-GGUF:UD-Q3_K_XL';
const OUTP = path.join(path.dirname(fileURLToPath(import.meta.url)), 'inkling-raw.json');
const li = process.argv.indexOf('--limit'); const LIMIT = li >= 0 ? Number(process.argv[li + 1]) : Infinity;
const sa = process.argv.indexOf('--stop-at'); const STOP = sa >= 0 ? process.argv[sa + 1] : null;
const P = JSON.parse(fs.readFileSync(`${RUN}/interview60.prompts.json`, 'utf8'));
const store = fs.existsSync(OUTP) ? JSON.parse(fs.readFileSync(OUTP, 'utf8')) : {};
// Qwen's fair settings (qwenShadow.ts OPTIONS), num_predict 1024 = the app's shadow cap.
const OPTIONS = { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, num_ctx: 16384, num_batch: 2048, num_predict: 1024, stop: ['<|end_message|>'] };
const build = (s, u) => `<|message_system|><|content_text|>${s}<|end_message|><|message_system|><|content_text|>Thinking effort level: 0<|end_message|><|message_user|><|content_text|>${u}<|end_message|><|message_model|><|content_text|>`;
async function ask(s, u) {
    const t0 = Date.now();
    const res = await fetch('http://127.0.0.1:11434/api/generate', { method: 'POST', body: JSON.stringify({ model: MODEL, raw: true, stream: true, keep_alive: -1, prompt: build(s, u), options: OPTIONS }) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rd = res.body.getReader(), dec = new TextDecoder(); let buf = '', text = '', ttft = null, meta = {};
    for (;;) {
        const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i;
        while ((i = buf.indexOf('\n')) >= 0) {
            const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l) continue; const j = JSON.parse(l); if (j.error) throw new Error(j.error);
            if (j.response) { if (ttft === null && j.response.trim()) ttft = Date.now() - t0; text += j.response; }
            if (j.done) meta = { doneReason: j.done_reason, evalCount: j.eval_count, promptTokens: j.prompt_eval_count, promptMs: Math.round((j.prompt_eval_duration ?? 0) / 1e6) };
        }
    }
    return { text, ttftMs: ttft, totalMs: Date.now() - t0, ...meta };
}
let n = 0;
for (const id of Object.keys(P)) {
    if (store[id]?.text) continue; if (n >= LIMIT) break;
    if (STOP) { const [h, m] = STOP.split(':').map(Number); const d = new Date(); if (d.getHours() * 60 + d.getMinutes() >= h * 60 + m) { console.log('STOP-AT reached before', id); break; } }
    try {
        const r = await ask(P[id].system, P[id].user); store[id] = r; n++;
        const leak = /<\|[a-z_0-9]+\|>/.test(r.text);
        console.log(id.padEnd(5), 'chars', r.text.length, 'ttft', r.ttftMs, 'total', r.totalMs, 'eval', r.evalCount, 'ptok', r.promptTokens, r.doneReason, leak ? 'LEAK' : 'ok');
    } catch (e) { console.log(id, 'ERROR', e.message); store[id] = { error: e.message }; }
    fs.writeFileSync(OUTP, JSON.stringify(store, null, 1));
}
