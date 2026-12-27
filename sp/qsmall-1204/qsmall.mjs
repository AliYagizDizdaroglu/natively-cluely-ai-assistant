// Spike 2026-11-03 (throwaway, lab only): replay r4's 43 captured app prompts (system + user, byte for byte) through a LOCAL
// Ollama model, with the app's shipped filter chain and the golden verbal checks, exactly as interview60.answers.mjs does for Gemini.
// Question: can a local 2-4B model stand in for flash-lite (TTFT, total, quality)? Quality is graded afterwards by the judge export.
//   node local-spike.mjs <ollama model tag> <arm name>
// Writes answers\interview60.answers.<arm>.json in the captured-high arm's record shape. Prints ids, timings and check names only.
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { pathToFileURL, fileURLToPath } from 'url';

const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const GOLD = `${MAIN}/electron/test/golden`;
// --run <run folder name> (2026-11-08): replay another flight's captured prompts (r6); default r4.
const RUN = `${GOLD}/interview60.runs/${(() => { const i = process.argv.indexOf('--run'); return i >= 0 ? process.argv[i + 1] : '2026-11-02T17-46-22-b1-final'; })()}`;
const require = createRequire(`${MAIN}/package.json`);
const P = require(`${MAIN}/dist-electron/electron/llm/prompts.js`);
const { filterVerbalLines, stripSuggestionBlock, stripSpokenNotation, filterCodeFences, stripCueBlock } = require(`${MAIN}/dist-electron/electron/llm/verbalStreamFilter.js`);
const { VERBAL_CHECKS } = await import(pathToFileURL(`${GOLD}/problems.verbal.mjs`).href);
const { carriesCueRule } = await import(pathToFileURL(`${GOLD}/cueArm.mjs`).href);

const [MODEL, ARM] = process.argv.slice(2);
if (!MODEL || !ARM) { console.error('usage: node local-spike.mjs <ollama model tag> <arm name> [--think low|high] [--temp n] [--restate]'); process.exit(2); }
// Second look (2026-11-03 04:15): --think low|high turns the model's thinking on at that effort (TTFT stays first ANSWER token);
// --temp overrides 0.4; --restate repeats the app's own pinned USER QUESTION immediately before the closing
// "YOUR RESPONSE AS THE CANDIDATE" line, with an instruction to answer only it (LFM answered earlier questions from CONTEXT).
const flag = (n) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : null; };
const THINK = flag('--think') ?? false;
const TEMP = flag('--temp') !== null ? Number(flag('--temp')) : 0.4;
const RESTATE = process.argv.includes('--restate');
// Officials' run (2026-11-03 05:15): --top-p / --top-k / --num-predict pass the README's sampling through; --stop-at HH:MM starts no
// new question after that local time (the 07:00 flight needs the GPU free), then unloads the model.
const TOP_P = flag('--top-p') !== null ? Number(flag('--top-p')) : undefined;
const TOP_K = flag('--top-k') !== null ? Number(flag('--top-k')) : undefined;
const NUM_PREDICT = flag('--num-predict') !== null ? Number(flag('--num-predict')) : (THINK ? 4096 : 1024);
const STOP_AT = flag('--stop-at');
// Fair-settings run (2026-11-04): --presence n (Qwen's non-thinking presence_penalty 1.5) and --batch n (num_batch; 2048 halved Qwen's prompt read).
const PRESENCE = flag('--presence') !== null ? Number(flag('--presence')) : undefined;
const BATCH = flag('--batch') !== null ? Number(flag('--batch')) : undefined;
const pastStop = () => { if (!STOP_AT) return false; const [h, m] = STOP_AT.split(':').map(Number); const d = new Date(); return d.getHours() * 60 + d.getMinutes() >= h * 60 + m; };
const restated = (user) => {
    // The current question is the LAST "[INTERVIEWER]:" line of the INTERVIEWER JUST SAID block (USER QUESTION is only a wrapper tag).
    const block = user.slice(user.lastIndexOf('INTERVIEWER JUST SAID'));
    const qs = [...block.matchAll(/^\[INTERVIEWER\]:\s*(.+)$/gm)];
    const tail = user.lastIndexOf('YOUR RESPONSE AS THE CANDIDATE');
    if (!qs.length || tail < 0) throw new Error('restate: [INTERVIEWER] line or YOUR RESPONSE label not found');
    return `${user.slice(0, tail)}ANSWER ONLY THIS LATEST QUESTION (the earlier questions and answers above are already done; do not answer or repeat them): ${qs.at(-1)[1].trim()}\n\n${user.slice(tail)}`;
};
const CAPTURED = JSON.parse(fs.readFileSync(`${RUN}/interview60.prompts.json`, 'utf8'));
const BASE = JSON.parse(fs.readFileSync(`${RUN}/interview60.answers.gemini-3.5-flash-lite_captured-high.json`, 'utf8'));
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'answers', `interview60.answers.${ARM}.json`);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const store = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};

// App settings: temperature 0.4 (the app's), thinking off. num_ctx raised so the ~5.5k-token captured prompt is never cut
// (Ollama's default context would truncate it silently); prompt_eval_count is recorded to prove it. num_predict caps a runaway.
const OPTIONS = { temperature: TEMP, num_ctx: NUM_PREDICT > 8192 ? NUM_PREDICT + 8192 : 16384, num_predict: NUM_PREDICT, ...(TOP_P !== undefined && { top_p: TOP_P }), ...(TOP_K !== undefined && { top_k: TOP_K }), ...(PRESENCE !== undefined && { presence_penalty: PRESENCE }), ...(BATCH !== undefined && { num_batch: BATCH }) };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const words = (s) => (s.trim().match(/\S+/g) || []).length;

// Thinking budget (2026-11-11, think-budget-probe.mjs proved it): --budget N streams the thought through raw ChatML on
// /api/generate, aborts after N thought chunks, then re-sends prompt + thought + Qwen's documented closing line + </think>;
// the second request reuses the cached prompt (657 ms for 5346 tokens). A thought the model closes itself before N is kept
// and answered in the same stream. TTFT = first answer token from the first request's start. Sampling = OPTIONS.
// --cool-to C: wait (max 180 s) until the GPU is at or under C degrees before each question, so arms are compared at the
// same thermal state (the probe throttled 23.6 -> ~10 tok/s at 88 C) and the laptop gets an interview-like duty cycle.
const BUDGET = flag('--budget') !== null ? Number(flag('--budget')) : null;
const COOL_TO = flag('--cool-to') !== null ? Number(flag('--cool-to')) : null;
const { execSync } = await import('child_process');
const gpuTemp = () => { try { return Number(execSync('nvidia-smi --query-gpu=temperature.gpu --format=csv,noheader').toString().trim()); } catch { return NaN; } };
async function coolDown() {
    if (COOL_TO === null) return null;
    const t0 = Date.now();
    while (gpuTemp() > COOL_TO && Date.now() - t0 < 180000) await sleep(3000);
    return { waitedMs: Date.now() - t0, startTemp: gpuTemp() };
}
const CLOSE = '\n\nConsidering the limited time by the user, I have to give the solution based on the thinking directly now.\n</think>\n\n';
const chatml = (s, u) => `<|im_start|>system\n${s}<|im_end|>\n<|im_start|>user\n${u}<|im_end|>\n<|im_start|>assistant\n<think>\n`;
async function rawStream(prompt, t0, stopAfter) {
    const ac = new AbortController();
    const res = await fetch('http://127.0.0.1:11434/api/generate', { method: 'POST', signal: ac.signal, body: JSON.stringify({ model: MODEL, raw: true, stream: true, keep_alive: '30m', prompt, options: OPTIONS }) });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = '', thought = '', answer = '', chunks = 0, ttft = null, closed = stopAfter === null, meta = {};
    try {
        for (;;) {
            const { value, done } = await reader.read(); if (done) break;
            buf += dec.decode(value, { stream: true });
            let i; while ((i = buf.indexOf('\n')) >= 0) {
                const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
                const j = JSON.parse(line); if (j.error) throw new Error(j.error);
                let tx = j.response || '';
                if (!closed) { const k = tx.indexOf('</think>'); if (k < 0) { thought += tx; if (tx) chunks++; tx = ''; } else { thought += tx.slice(0, k); closed = true; tx = tx.slice(k + 8); } }
                if (tx) { if (ttft === null && tx.trim()) ttft = Date.now() - t0; answer += tx; }
                if (j.done) meta = { finish: j.done_reason ?? 'stop', promptTokens: j.prompt_eval_count, promptMs: Math.round((j.prompt_eval_duration ?? 0) / 1e6), evalTokens: j.eval_count, evalMs: Math.round((j.eval_duration ?? 0) / 1e6) };
                if (!closed && chunks >= stopAfter) { ac.abort(); return { thought, answer, chunks, ttft, cut: true, meta }; }
            }
        }
    } catch (e) { if (e.name !== 'AbortError') throw e; }
    return { thought, answer, chunks, ttft, cut: false, meta };
}
async function askBudget(system, user) {
    const t0 = Date.now(), p1 = chatml(system, RESTATE ? restated(user) : user);
    const a = await rawStream(p1, t0, BUDGET);
    let raw = a.answer, ttft = a.ttft, meta = a.meta, p2ms = null;
    if (a.cut) { const b = await rawStream(p1 + a.thought + CLOSE, t0, null); raw = b.answer; ttft = b.ttft; meta = b.meta; p2ms = b.meta.promptMs; }
    // a stray think tag in the answer is kept in raw (the checks and graders see it), never stripped here
    return { raw, ttft, total: Date.now() - t0, finish: meta.finish, thinkChunks: a.chunks, cut: a.cut, phase2PromptMs: p2ms, ...meta };
}

// qsmall-1204: --llamacpp <port> sends the same messages to llama-server's OpenAI endpoint (Bonsai 2 Q2_0 on stock b12854).
// Thinking off = reasoning_effort "none" with the server at --reasoning auto (Bonsai KNOWN_ISSUES: a budget of 0 does NOT turn it
// off). Same sampling as OPTIONS. Any reasoning_content received is counted (thoughts) so "off" is proven per answer, not assumed.
const LLAMACPP = flag('--llamacpp');
async function askLlamaCpp(system, user) {
    const t0 = Date.now();
    const res = await fetch(`http://127.0.0.1:${LLAMACPP}/v1/chat/completions`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(360000),
        body: JSON.stringify({ stream: true, reasoning_effort: 'none', messages: [{ role: 'system', content: system }, { role: 'user', content: RESTATE ? restated(user) : user }],
            temperature: OPTIONS.temperature, max_tokens: OPTIONS.num_predict, ...(OPTIONS.top_p !== undefined && { top_p: OPTIONS.top_p }), ...(OPTIONS.top_k !== undefined && { top_k: OPTIONS.top_k }), ...(OPTIONS.presence_penalty !== undefined && { presence_penalty: OPTIONS.presence_penalty }), timings_per_token: false }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = '', raw = '', ttft = null, finish = null, thinkChars = 0, meta = {};
    for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
            if (!line.startsWith('data:')) continue;
            const data = line.slice(5).trim();
            if (data === '[DONE]') continue;
            const j = JSON.parse(data);
            if (j.error) throw new Error(JSON.stringify(j.error).slice(0, 200));
            const ch = j.choices?.[0];
            const piece = ch?.delta?.content || '';
            thinkChars += (ch?.delta?.reasoning_content || '').length;
            if (piece) { if (ttft === null) ttft = Date.now() - t0; raw += piece; }
            if (ch?.finish_reason) finish = ch.finish_reason;
            if (j.timings) meta = { promptTokens: j.timings.prompt_n, promptMs: Math.round(j.timings.prompt_ms ?? 0), cachedTokens: j.timings.cache_n, evalTokens: j.timings.predicted_n, evalMs: Math.round(j.timings.predicted_ms ?? 0) };
        }
    }
    const total = Date.now() - t0;
    async function* gen() { for (const ch of raw) yield ch; }
    let spoken = '', offers = null, cues = [];
    for await (const p of stripSpokenNotation(stripSuggestionBlock(filterVerbalLines(filterCodeFences(stripCueBlock(gen(), (c) => { cues = c; }))), (o) => { offers = o; }))) spoken += p;
    spoken = spoken.trim();
    return { spoken, offers, cues, words: words(spoken), ttft, total, finish, rawLen: raw.length, raw, thoughts: thinkChars ? `${thinkChars} chars` : 0, ...meta };
}

async function ask(system, user) {
    if (BUDGET !== null) {
        const r = await askBudget(system, user);
        async function* g() { for (const ch of r.raw) yield ch; }
        let spoken = '', offers = null, cues = [];
        for await (const p of stripSpokenNotation(stripSuggestionBlock(filterVerbalLines(filterCodeFences(stripCueBlock(g(), (c) => { cues = c; }))), (o) => { offers = o; }))) spoken += p;
        spoken = spoken.trim();
        return { spoken, offers, cues, words: words(spoken), rawLen: r.raw.length, thoughts: `${r.thinkChunks} chunks${r.cut ? ' (cut)' : ''}`, ...r };
    }
    if (LLAMACPP) return askLlamaCpp(system, user);
    const t0 = Date.now();
    const res = await fetch('http://127.0.0.1:11434/api/chat', {
        method: 'POST', headers: { 'content-type': 'application/json' }, ...(STOP_AT && { signal: AbortSignal.timeout(360000) }),
        body: JSON.stringify({ model: MODEL, stream: true, think: THINK, keep_alive: '30m', options: OPTIONS, messages: [{ role: 'system', content: system }, { role: 'user', content: RESTATE ? restated(user) : user }] }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = '', raw = '', ttft = null, finish = null, thinkChars = 0, meta = {};
    for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
            if (!line) continue;
            const j = JSON.parse(line);
            if (j.error) throw new Error(j.error);
            const piece = j.message?.content || '';
            thinkChars += (j.message?.thinking || '').length;
            if (piece) { if (ttft === null) ttft = Date.now() - t0; raw += piece; }
            if (j.done) { finish = j.done_reason ?? 'stop'; meta = { promptTokens: j.prompt_eval_count, promptMs: Math.round((j.prompt_eval_duration ?? 0) / 1e6), loadMs: Math.round((j.load_duration ?? 0) / 1e6), evalTokens: j.eval_count, evalMs: Math.round((j.eval_duration ?? 0) / 1e6) }; }
        }
    }
    const total = Date.now() - t0;
    async function* gen() { for (const ch of raw) yield ch; }
    let spoken = '', offers = null, cues = [];
    for await (const p of stripSpokenNotation(stripSuggestionBlock(filterVerbalLines(filterCodeFences(stripCueBlock(gen(), (c) => { cues = c; }))), (o) => { offers = o; }))) spoken += p;
    spoken = spoken.trim();
    return { spoken, offers, cues, words: words(spoken), ttft, total, finish, rawLen: raw.length, raw, thoughts: thinkChars ? `${thinkChars} chars` : 0, ...meta };
}

const ids = Object.keys(BASE);
console.log(`LOCAL SPIKE model=${MODEL} arm=${ARM} ${ids.length} captured prompts, options ${JSON.stringify(OPTIONS)}, think=${THINK}, restate=${RESTATE}`);
// Warm-up (not recorded): loads the weights, as a session-long app would have them loaded already.
{ const w = await ask(CAPTURED[ids[0]].system, CAPTURED[ids[0]].user); console.log(`  warm-up  ttft ${w.ttft}ms total ${w.total}ms load ${w.loadMs}ms promptTokens ${w.promptTokens}`); }
for (const id of ids) {
    if (store[id]?.spoken) continue;
    if (pastStop()) { console.log(`  STOP-AT ${STOP_AT} reached before ${id}: no further questions`); break; }
    const c = CAPTURED[id], b = BASE[id];
    let r;
    const cool = await coolDown();
    try { r = await ask(c.system, c.user); if (cool) r.cool = cool; } catch (e) { console.log(`  ${id.padEnd(4)} ERROR ${e.message}`); store[id] = { id, q: b.q, model: ARM, transientError: e.message }; continue; }
    const expectCues = carriesCueRule(c.system, P.CUE_RULE);
    const ctx = { spoken: r.spoken, offers: r.offers, cues: r.cues, sentinel: P.SUGGESTIONS_SENTINEL, cuesSentinel: P.CUES_SENTINEL, cueMaxLines: P.CUE_MAX_LINES, cueMaxWords: P.CUE_MAX_WORDS, budget: P.SPOKEN_WORD_BUDGET, wordCount: r.words };
    const checks = Object.fromEntries(Object.entries(VERBAL_CHECKS).filter(([n]) => expectCues || !n.startsWith('cues_')).map(([n, f]) => [n, f(ctx).ok]));
    store[id] = { id: b.id, q: b.q, gapMs: b.gapMs, route: b.route, class: b.class, level: b.level, topic: b.topic, model: ARM, ...r, checks };
    const bad = Object.entries(checks).filter(([, ok]) => !ok).map(([n]) => n);
    console.log(`  ${id.padEnd(4)} ${String(r.words).padStart(3)}w  ttft ${String(r.ttft).padStart(5)}ms  total ${String(r.total).padStart(5)}ms  ptok ${r.promptTokens} pms ${r.promptMs}  ${r.finish}${BUDGET !== null ? `  think ${r.thoughts}` : ''}${r.cool ? `  gpu ${r.cool.startTemp}C waited ${r.cool.waitedMs}ms` : ''}  ${bad.length ? 'FAIL ' + bad.join(',') : 'ok'}`);
    fs.writeFileSync(OUT, JSON.stringify(store, null, 1));
    await sleep(500);
}
if (STOP_AT) await fetch('http://127.0.0.1:11434/api/generate', { method: 'POST', body: JSON.stringify({ model: MODEL, keep_alive: 0 }) }).catch(() => {});
const done = Object.values(store).filter((v) => v.spoken);
const pct = (a, p) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
const T = done.map((v) => v.ttft), TT = done.map((v) => v.total), W = done.map((v) => v.words);
console.log(`\n  answered ${done.length}/${ids.length}  empty-after-filter ${ids.filter((id) => store[id] && !store[id].spoken && !store[id].transientError).length}`);
if (done.length) {
    console.log(`  TTFT   p50 ${pct(T, .5)}ms  p90 ${pct(T, .9)}ms  max ${Math.max(...T)}ms`);
    console.log(`  TOTAL  p50 ${pct(TT, .5)}ms  p90 ${pct(TT, .9)}ms  max ${Math.max(...TT)}ms`);
    console.log(`  words  median ${pct(W, .5)}  max ${Math.max(...W)}  prompt tokens max ${Math.max(...done.map((v) => v.promptTokens ?? 0))}`);
    for (const n of Object.keys(done[0].checks)) console.log(`  ${n.padEnd(18)} ${done.filter((v) => v.checks[n]).length}/${done.length}`);
}
