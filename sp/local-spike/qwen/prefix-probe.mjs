// Probe 2026-11-11 (lab only): does the cached SYSTEM prompt carry over between DIFFERENT questions on this hybrid model?
// The app's verbal prompt = the same ~4k-token system + a per-question user block. Pairs: question A then question B
// (same system, different user). If B's prompt read is ~ (B's user tokens) the cache is reused; if ~ the whole prompt, not.
// Calibration (known answer): B == A repeated must read ~0 ms (proved reuse of an identical prompt in the budget probe).
// Thinking off, Qwen's non-thinking sampling, num_predict 8 (only the prompt read matters). Prints numbers only.
//   node prefix-probe.mjs [--model tag] [--run folder] [--raw]   (--raw: send ChatML through /api/generate raw)
import fs from 'fs';
import { execSync } from 'child_process';
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const flag = (n, d) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : d; };
const MODEL = flag('--model', 'qwen3.8-27b:ud-q3_k_xl'), RAW = process.argv.includes('--raw');
const C = JSON.parse(fs.readFileSync(`${MAIN}/electron/test/golden/interview60.runs/${flag('--run', '2026-11-04T12-59-46-b1-final')}/interview60.prompts.json`, 'utf8'));
const ids = Object.keys(C);
const opts = { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, num_ctx: 16384, num_batch: 2048, num_predict: 8 };
const gpu = () => { try { return execSync('nvidia-smi --query-gpu=temperature.gpu,clocks.sm --format=csv,noheader').toString().trim(); } catch { return '?'; } };
const chatml = (s, u) => `<|im_start|>system\n${s}<|im_end|>\n<|im_start|>user\n${u}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n`;
async function call(id) {
    const { system, user } = C[id];
    const body = RAW ? { model: MODEL, raw: true, stream: false, prompt: chatml(system, user), keep_alive: '30m', options: opts }
        : { model: MODEL, stream: false, think: false, keep_alive: '30m', options: opts, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] };
    const t0 = Date.now();
    const j = await (await fetch(`http://127.0.0.1:11434/api/${RAW ? 'generate' : 'chat'}`, { method: 'POST', body: JSON.stringify(body) })).json();
    if (j.error) throw new Error(j.error);
    return { id, ptok: j.prompt_eval_count, pms: Math.round(j.prompt_eval_duration / 1e6), wall: Date.now() - t0, sysSame: null };
}
console.log(`PREFIX PROBE model=${MODEL} raw=${RAW} gpu=${gpu()}`);
const sys0 = C[ids[0]].system;
console.log(`system prompts identical across ids: ${ids.filter((i) => C[i].system === sys0).length}/${ids.length}`);
const show = (tag, r) => console.log(`  ${tag.padEnd(28)} ${r.id} prompt ${r.ptok} tok in ${r.pms} ms (wall ${r.wall} ms) gpu=${gpu()}`);
show('warm-up (cold)', await call(ids[0]));
show('calib: same prompt again', await call(ids[0]));
for (const [a, b] of [[ids[1], ids[2]], [ids[3], ids[4]], [ids[5], ids[6]]]) {
    show('A', await call(a));
    show('B (same system, new user)', await call(b));
}
