// fix-1126 Inkling best-practice replay over the 42 captured prompts of 2026-11-25T03-37-44-b1-final (same prompts as Qwen / 11-25 Inkling).
// Raw /api/generate (Ollama's chat template stops at token 1 for this model). Vendor sampling: temperature 1.0, top_p 1.0, top_k 0, min_p 0
// (generation_config.json + Unsloth); runner num_ctx 8192 (prompts <= 6085 tokens + answer), num_batch 512 (fit probe: best GPU share).
// Prompt = template order from /api/show: system, then "Thinking effort level: 0" (effort none), then user.
// Arms:
//   nothink  : prefill <|message_model|><|content_text|> (no thinking; the 11-25 way, but vendor sampling)
//   capN     : phase 1 <|message_model|><|content_thinking|> thinks up to N tokens (stops at its own <|end_message|> or at N),
//              phase 2 = phase-1 prompt + thought + <|end_message|><|message_model|><|content_text|> -> the answer (Ollama reuses the prompt cache)
//   think    : same as capN with N = 1024 (uncapped in practice)
// Timing: ansFirst = phase-1 wall + phase-2 time to first non-space token. Prints ids, counts, timings only (never prompt/answer text).
// node replay2.mjs <arm> [model] [--limit N]   -> raw2.<arm>.<tag>.json (resumable)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const RUN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-11-25T03-37-44-b1-final';
const ARM = process.argv[2]; if (!/^(nothink|think|cap\d+)$/.test(ARM || '')) { console.log('usage: replay2.mjs nothink|think|capN [model] [--limit N]'); process.exit(2); }
const MODEL = process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3] : 'hf.co/unsloth/Inkling-2-Mini-GGUF:UD-Q3_K_XL';
const TAG = MODEL.split(':').pop().toLowerCase();
const li = process.argv.indexOf('--limit'); const LIMIT = li >= 0 ? Number(process.argv[li + 1]) : Infinity;
const OUTP = path.join(path.dirname(fileURLToPath(import.meta.url)), `raw2.${ARM}.${TAG}.json`);
const P = JSON.parse(fs.readFileSync(`${RUN}/interview60.prompts.json`, 'utf8'));
const store = fs.existsSync(OUTP) ? JSON.parse(fs.readFileSync(OUTP, 'utf8')) : {};
const OPT = { temperature: 1.0, top_p: 1.0, top_k: 0, min_p: 0.0, num_ctx: 8192, num_batch: 512 };
const ANSWER_STOP = ['<|end_message|>', '<|content_model_end_sampling|>', '<|message_user|>'];
const base = (s, u) => `<|message_system|><|content_text|>${s}<|end_message|><|message_system|><|content_text|>Thinking effort level: 0<|end_message|><|message_user|><|content_text|>${u}<|end_message|>`;
async function stream(prompt, options) {
    const t0 = Date.now();
    const res = await fetch('http://127.0.0.1:11434/api/generate', { method: 'POST', body: JSON.stringify({ model: MODEL, raw: true, stream: true, keep_alive: -1, prompt, options }) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rd = res.body.getReader(), dec = new TextDecoder(); let buf = '', text = '', first = null, meta = {};
    for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i;
        while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l) continue; const j = JSON.parse(l); if (j.error) throw new Error(j.error);
            if (j.response) { if (first === null && j.response.trim()) first = Date.now() - t0; text += j.response; }
            if (j.done) meta = { done: j.done_reason, ev: j.eval_count, ptok: j.prompt_eval_count, pms: Math.round((j.prompt_eval_duration ?? 0) / 1e6) }; } }
    return { text, first, total: Date.now() - t0, ...meta };
}
async function ask(s, u) {
    const p = base(s, u);
    if (ARM === 'nothink') { const r = await stream(p + '<|message_model|><|content_text|>', { ...OPT, num_predict: 1024, stop: ANSWER_STOP });
        return { text: r.text, ansFirstMs: r.first, totalMs: r.total, thinkTokens: 0, ansTokens: r.ev, promptTokens: r.ptok, promptMs: r.pms, done: r.done }; }
    const N = ARM === 'think' ? 1024 : Number(ARM.slice(3));
    const pre = p + '<|message_model|><|content_thinking|>';
    const a = await stream(pre, { ...OPT, num_predict: N, stop: ['<|end_message|>'] });
    const b = await stream(pre + a.text + '<|end_message|><|message_model|><|content_text|>', { ...OPT, num_predict: 1024, stop: ANSWER_STOP });
    return { text: b.text, ansFirstMs: a.total + (b.first ?? b.total), totalMs: a.total + b.total, thinkTokens: a.ev, thinkCut: a.done === 'length', ansTokens: b.ev, promptTokens: a.ptok, promptMs: a.pms, done: b.done };
}
let n = 0;
for (const id of Object.keys(P)) {
    if (store[id]?.text) continue; if (n >= LIMIT) break;
    try {
        const r = await ask(P[id].system, P[id].user); store[id] = r; n++;
        console.log(id.padEnd(5), ARM, 'ansFirst', r.ansFirstMs, 'total', r.totalMs, 'think', r.thinkTokens, r.thinkCut ? 'CUT' : '', 'ans', r.ansTokens, 'ptok', r.promptTokens, 'pms', r.promptMs, r.done, /<\|[a-z_0-9]+\|>/.test(r.text) ? 'LEAK' : 'ok', 'chars', r.text.length);
    } catch (e) { console.log(id, 'ERROR', e.message); store[id] = { error: e.message }; }
    fs.writeFileSync(OUTP, JSON.stringify(store, null, 1));
}
const vals = Object.values(store).filter((x) => x.text); const q = (a, f) => { const s = a.map(f).filter((v) => v != null).sort((x, y) => x - y); return s.length ? `p50 ${s[Math.floor(s.length * .5)]} p90 ${s[Math.min(s.length - 1, Math.floor(s.length * .9))]} max ${s.at(-1)}` : '-'; };
console.log(`SUMMARY ${ARM} ${TAG}: answered ${vals.length}/${Object.keys(P).length} | ansFirst ${q(vals, (x) => x.ansFirstMs)} | think tok ${q(vals, (x) => x.thinkTokens)} | cut ${vals.filter((x) => x.thinkCut).length} | empty ${vals.filter((x) => !x.text.trim()).length}`);
