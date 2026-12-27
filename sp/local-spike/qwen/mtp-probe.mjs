// Probe 2026-11-11 (lab only): does options.draft_num_predict switch on Qwen's built-in MTP head in Ollama 0.40.13?
// Calibration built in: greedy (temperature 0) on the same prompt must give IDENTICAL text with and without a draft
// (speculative decoding is lossless), so a speed gain with the same text = MTP working; a different text = something else
// changed. Decode tok/s and the server log's draft lines are the evidence. Prints numbers and an equality flag only.
import fs from 'fs';
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const C = JSON.parse(fs.readFileSync(`${MAIN}/electron/test/golden/interview60.runs/2026-11-04T12-59-46-b1-final/interview60.prompts.json`, 'utf8'));
const MODEL = process.argv[2] ?? 'qwen3.8-27b:ud-q3_k_xl';
const base = { temperature: 0, top_k: 1, num_ctx: 16384, num_batch: 2048, num_predict: 200 };
async function run(id, extra) {
    const { system, user } = C[id];
    const j = await (await fetch('http://127.0.0.1:11434/api/chat', { method: 'POST', body: JSON.stringify({ model: MODEL, stream: false, think: false, keep_alive: '10m', options: { ...base, ...extra }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }) })).json();
    if (j.error) return { error: j.error };
    return { text: j.message.content, n: j.eval_count, tps: +(j.eval_count / (j.eval_duration / 1e9)).toFixed(1) };
}
for (const id of ['RE01', 'RH01']) {
    const a = await run(id, {});
    for (const d of [2, 3]) {
        const b = await run(id, { draft_num_predict: d });
        console.log(`${id} base ${a.n} tok @ ${a.tps} tok/s | draft_num_predict=${d}: ${b.error ? 'ERROR ' + b.error : `${b.n} tok @ ${b.tps} tok/s, identical text ${a.text === b.text}`}`);
    }
}
