// Feasibility probe 2026-11-11 (lab only): can WE cap Qwen3.8-27B's thinking? Prints counts and timings only, never text.
// Q1: does Ollama's think level (true / "low" / "high") change how much Qwen thinks? (was the 11-03 "think low" arm really low?)
// Q2: raw ChatML through /api/generate: calibration = raw with an EMPTY think block must answer like /api/chat think:false
//     (same prompt_eval_count within a few tokens, an answer of similar length, no stray think tags).
// Q3: budget = raw phase 1 streams the thought and is aborted after N chunks; phase 2 re-sends prompt + thought + a closing line
//     + </think>. Does phase 2 re-read the whole prompt (prompt_eval_count ~ full) or reuse the cache (small)? Time to first answer token.
// Q4: decode speed (tokens/s) and GPU temperature, so speed numbers are read against the thermal state.
//   node think-budget-probe.mjs [--ids RE01,RH01] [--budget 128] [--run <run folder>]
import fs from 'fs';
import { execSync } from 'child_process';

const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const flag = (n, d) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : d; };
const RUN = `${MAIN}/electron/test/golden/interview60.runs/${flag('--run', '2026-11-04T12-59-46-b1-final')}`;
const MODEL = flag('--model', 'qwen3.8-27b:ud-q3_k_xl');
const BUDGET = Number(flag('--budget', '128'));
const CAPTURED = JSON.parse(fs.readFileSync(`${RUN}/interview60.prompts.json`, 'utf8'));
const ids = flag('--ids', null)?.split(',') ?? Object.keys(CAPTURED).slice(0, 3);
// Qwen's thinking sampling (the model's own defaults); num_batch 2048 measured 2.1x faster prompt read on 11-04.
const THINK_OPTS = { temperature: 1.0, top_p: 0.95, top_k: 20, num_ctx: 16384, num_batch: 2048, num_predict: 4096 };
const OFF_OPTS = { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, num_ctx: 16384, num_batch: 2048, num_predict: 1024 };
// Qwen's documented early-exit line for a thinking budget.
const CLOSE = '\n\nConsidering the limited time by the user, I have to give the solution based on the thinking directly now.\n</think>\n\n';
const chatml = (sys, user) => `<|im_start|>system\n${sys}<|im_end|>\n<|im_start|>user\n${user}<|im_end|>\n<|im_start|>assistant\n`;
const gpu = () => { try { return execSync('nvidia-smi --query-gpu=temperature.gpu,clocks.sm --format=csv,noheader').toString().trim(); } catch { return '?'; } };
const words = (s) => (s.trim().match(/\S+/g) || []).length;
const TAG = /<\/?think>/;

// Streams one request; stopAfter = abort once that many THOUGHT chunks arrived (raw: chunks before </think>; chat: message.thinking).
async function stream(url, body, { stopAfter = Infinity, raw = false } = {}) {
    const ac = new AbortController(); const t0 = Date.now();
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ac.signal });
    if (!res.ok) return { error: `HTTP ${res.status} ${(await res.text()).slice(0, 120)}` };
    let buf = '', thought = '', answer = '', thoughtChunks = 0, firstAnswerMs = null, meta = {}, aborted = false, closed = !raw || body.prompt.endsWith('</think>\n\n');
    const reader = res.body.getReader(); const dec = new TextDecoder();
    try {
        for (;;) {
            const { value, done } = await reader.read(); if (done) break;
            buf += dec.decode(value, { stream: true });
            let nl; while ((nl = buf.indexOf('\n')) >= 0) {
                const line = buf.slice(0, nl); buf = buf.slice(nl + 1); if (!line.trim()) continue;
                const j = JSON.parse(line);
                if (j.error) return { error: j.error };
                const th = raw ? '' : (j.message?.thinking || ''); let tx = raw ? (j.response || '') : (j.message?.content || '');
                if (raw && !closed) { const k = tx.indexOf('</think>'); if (k < 0) { thought += tx; if (tx) thoughtChunks++; tx = ''; } else { thought += tx.slice(0, k); closed = true; tx = tx.slice(k + 8); } }
                if (th) { thought += th; thoughtChunks++; }
                if (tx) { if (firstAnswerMs === null && tx.trim()) firstAnswerMs = Date.now() - t0; answer += tx; }
                if (j.done) meta = { prompt_eval_count: j.prompt_eval_count, prompt_ms: Math.round((j.prompt_eval_duration || 0) / 1e6), eval_count: j.eval_count, tok_s: j.eval_duration ? +(j.eval_count / (j.eval_duration / 1e9)).toFixed(1) : null, done_reason: j.done_reason };
                if (thoughtChunks >= stopAfter && !closed) { aborted = true; ac.abort(); throw new Error('budget'); }
            }
        }
    } catch (e) { if (!aborted) return { error: String(e).slice(0, 120) }; }
    return { thought, answer, thoughtChunks, firstAnswerMs, totalMs: Date.now() - t0, aborted, ...meta };
}
const show = (label, r) => r.error ? console.log(`  ${label}: ERROR ${r.error}`) :
    console.log(`  ${label}: thought ${r.thoughtChunks} chunks, answer ${words(r.answer)} words${TAG.test(r.answer) ? ' STRAY-TAG' : ''}, first answer ${r.firstAnswerMs ?? '-'} ms, total ${r.totalMs} ms, prompt_eval ${r.prompt_eval_count ?? '-'} (${r.prompt_ms ?? '-'} ms), eval ${r.eval_count ?? '-'} @ ${r.tok_s ?? '-'} tok/s${r.aborted ? ', ABORTED at budget' : ''}${r.done_reason ? `, ${r.done_reason}` : ''}`);

console.log(`THINK-BUDGET PROBE model=${MODEL} budget=${BUDGET} ids=${ids.join(',')} gpu(temp,clock)=${gpu()}`);
const CHAT = 'http://127.0.0.1:11434/api/chat', GEN = 'http://127.0.0.1:11434/api/generate';
await stream(GEN, { model: MODEL, prompt: 'hi', raw: true, stream: true, keep_alive: '30m', options: { num_predict: 1 } }); // load
for (const id of ids) {
    const { system, user } = CAPTURED[id]; const msgs = [{ role: 'system', content: system }, { role: 'user', content: user }];
    console.log(`${id} gpu=${gpu()}`);
    show('chat think=false        ', await stream(CHAT, { model: MODEL, messages: msgs, think: false, stream: true, options: OFF_OPTS }));
    show('raw empty-think (calib) ', await stream(GEN, { model: MODEL, raw: true, stream: true, prompt: chatml(system, user) + '<think>\n\n</think>\n\n', options: OFF_OPTS }, { raw: true }));
    for (const think of [true, 'low', 'high']) show(`chat think=${String(think).padEnd(5)}      `, await stream(CHAT, { model: MODEL, messages: msgs, think, stream: true, options: THINK_OPTS }));
    const p1prompt = chatml(system, user) + '<think>\n';
    const p1 = await stream(GEN, { model: MODEL, raw: true, stream: true, prompt: p1prompt, options: THINK_OPTS }, { raw: true, stopAfter: BUDGET });
    show(`raw budget phase 1 (${BUDGET})`, p1);
    if (!p1.error) {
        const p2 = await stream(GEN, { model: MODEL, raw: true, stream: true, prompt: p1prompt + p1.thought + (p1.aborted ? CLOSE : '\n</think>\n\n'), options: OFF_OPTS }, { raw: true });
        show('raw budget phase 2      ', p2);
        if (!p2.error) console.log(`  budget first-answer from phase-1 start: ${p1.totalMs + (p2.firstAnswerMs ?? NaN)} ms`);
    }
}
console.log(`end gpu=${gpu()}`);
