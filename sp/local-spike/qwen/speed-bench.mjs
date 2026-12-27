// Speed bench (throwaway): prompt-read (prefill) and decode rates of a Qwen GGUF under Ollama, on 4 different r4 captured prompts
// (system+user) after one unrecorded warm-up. Thinking off, Qwen's non-thinking sampling. Prints rates only, no text.
//   node speed-bench.mjs <model> <label> [--host http://127.0.0.1:11434] [--batch N] [--ctx N]
import fs from 'fs';
const [MODEL, LABEL] = process.argv.slice(2);
const flag = (n, d) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : d; };
const HOST = flag('--host', 'http://127.0.0.1:11434'), BATCH = flag('--batch'), CTX = Number(flag('--ctx', 16384));
const P = Object.values(JSON.parse(fs.readFileSync('C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/local-spike/run/2026-11-02T17-46-22-b1-final/interview60.prompts.json', 'utf8')));
const options = { temperature: 0.7, top_p: 0.8, top_k: 20, min_p: 0, presence_penalty: 1.5, num_ctx: CTX, num_predict: 128, ...(BATCH && { num_batch: Number(BATCH) }) };
const call = async (p) => {
    const r = await fetch(`${HOST}/api/chat`, { method: 'POST', body: JSON.stringify({ model: MODEL, stream: false, think: false, keep_alive: '10m', options, messages: [{ role: 'system', content: p.system }, { role: 'user', content: p.user }] }) });
    const j = await r.json(); if (j.error) throw new Error(j.error); return j;
};
await call(P[0]);
const rows = [];
for (const p of [P[5], P[12], P[20], P[33]]) {
    const j = await call(p);
    rows.push({ ptok: j.prompt_eval_count, pms: j.prompt_eval_duration / 1e6, dtok: j.eval_count, dms: j.eval_duration / 1e6 });
}
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const pre = rows.map((r) => r.ptok / r.pms * 1000), dec = rows.map((r) => r.dtok / r.dms * 1000), ttft = rows.map((r) => r.pms);
console.log(`${LABEL}: prefill ${Math.round(med(pre))} tok/s (prompt ~${rows[0].ptok} tok -> ~${Math.round(med(ttft))} ms), decode ${med(dec).toFixed(1)} tok/s  [${rows.map((r) => Math.round(r.pms)).join(', ')} ms]`);
await fetch(`${HOST}/api/generate`, { method: 'POST', body: JSON.stringify({ model: MODEL, keep_alive: 0 }) }).catch(() => {});
