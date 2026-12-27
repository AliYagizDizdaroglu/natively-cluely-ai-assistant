// fix-1126 Inkling best-practice probe (lab only; synthetic prompts written here, no captured prompt).
// Part 1 (fit): load at each runner setting, read /api/ps size_vram/size, time a ~5.5k-token prompt read.
// Part 2 (thinking): with the best fit, compare answer modes on 4 short interview questions:
//   prefill  = old 11-25 way: prompt ends <|message_model|><|content_text|> (no thinking), given sampling
//   think-E  = prompt ends after the effort line (template's own end, model writes its turn header itself), effort E
// Sampling: "qwen" = 11-25 settings; "ink" = Unsloth/vendor 1.0 / 1.0 / top_k 0 / min_p 0.
// Prints counts and timings only, plus the special-token SHAPE of the raw output (token names, not text).
// node probe.mjs fit | node probe.mjs think <num_ctx> <num_batch>
const MODEL = process.env.INK_MODEL || 'hf.co/unsloth/Inkling-2-Mini-GGUF:UD-Q3_K_XL', URL = 'http://127.0.0.1:11434';
const QWEN = { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5 };
const INK = { temperature: 1.0, top_p: 1.0, top_k: 0, min_p: 0.0 };
const para = 'You are an interview assistant. Answer the interviewer briefly in the first person, as the candidate, in plain spoken sentences without markdown. Keep the answer focused on what was asked, give one concrete example where it helps, and do not invent employers or numbers. ';
const LONG_SYS = para.repeat(110);                        // ~5.5k tokens, like the app's captured prompts (5260-6085)
const QS = ['How would you explain the difference between a process and a thread?', 'Tell me about a time you disagreed with a teammate.', 'What is the time complexity of binary search and why?', 'How do you decide when to add an index to a database table?'];
const msg = (role, s) => `<|message_${role}|><|content_text|>${s}<|end_message|>`;
const eff = (e) => `<|message_system|><|content_text|>Thinking effort level: ${e === 0 ? '0' : e}<|end_message|>`;
const post = async (p, b) => { const r = await fetch(URL + p, { method: 'POST', body: JSON.stringify(b) }); if (!r.ok) throw new Error(`${p} HTTP ${r.status} ${await r.text()}`); return r; };
const shape = (t) => (t.match(/<\|[a-z_0-9]+\|>/g) || []).join(' ');
async function gen(prompt, options, prefilled = true) {
    const t0 = Date.now(); const res = await post('/api/generate', { model: MODEL, raw: true, stream: true, keep_alive: -1, prompt, options });
    const rd = res.body.getReader(), dec = new TextDecoder(); let buf = '', text = '', first = null, ansFirst = null, meta = {};
    for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i;
        while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l) continue; const j = JSON.parse(l); if (j.error) throw new Error(j.error);
            if (j.response) { if (first === null && j.response.trim()) first = Date.now() - t0; text += j.response;
                if (ansFirst === null && split(text, prefilled).answer.trim()) ansFirst = Date.now() - t0; }
            if (j.done) meta = { done: j.done_reason, ev: j.eval_count, ptok: j.prompt_eval_count, pms: Math.round((j.prompt_eval_duration ?? 0) / 1e6), evms: Math.round((j.eval_duration ?? 0) / 1e6) }; } }
    return { text, first, ansFirst, total: Date.now() - t0, ...meta };
}
// Split raw output into thinking / answer by the template's content markers; the answer starts after the LAST <|content_text|>.
function split(text, prefilled) {
    if (prefilled) return { think: '', answer: text.split('<|end_message|>')[0] };
    const k = text.lastIndexOf('<|content_text|>'); const th = text.indexOf('<|content_thinking|>');
    const think = th >= 0 ? text.slice(th + 20, k > th ? text.lastIndexOf('<|end_message|>', k) : undefined) : '';
    const answer = k >= 0 ? text.slice(k + 16).split('<|end_message|>')[0] : '';
    return { think, answer };
}
const words = (s) => (s.trim().match(/\S+/g) || []).length;
async function ps() { const j = await (await fetch(URL + '/api/ps')).json(); const m = (j.models || []).find((x) => x.name === MODEL); return m ? `vram ${(m.size_vram / 1e9).toFixed(1)} of ${(m.size / 1e9).toFixed(1)} GB` : 'not loaded'; }
const mode = process.argv[2];
if (mode === 'fit') {
    for (const [ctx, b] of [[16384, 2048], [8192, 2048], [8192, 512]]) {
        await post('/api/generate', { model: MODEL, keep_alive: 0 }).then((r) => r.text()); await new Promise((r) => setTimeout(r, 3000));
        const o = { ...INK, num_ctx: ctx, num_batch: b, num_predict: 8 };
        const warm = await gen(msg('system', 'hi') + eff(0) + msg('user', 'Say ok.') + '<|message_model|><|content_text|>', o);
        const r = await gen(msg('system', LONG_SYS) + eff(0) + msg('user', QS[0]) + '<|message_model|><|content_text|>', o);
        console.log(`ctx ${ctx} batch ${b}: load ${warm.total} ms, ${await ps()}, prompt ${r.ptok} tok in ${r.pms} ms = ${Math.round(r.ptok / (r.pms / 1000))} tok/s, first ${r.first} ms`);
    }
} else if (mode === 'think') {
    const ctx = Number(process.argv[3] || 8192), b = Number(process.argv[4] || 2048);
    const arms = [['prefill', 'qwen', null], ['prefill', 'ink', null], ['think', 'ink', 0], ['think', 'ink', 0.1], ['think', 'ink', 0.2]];
    for (const [kind, samp, e] of arms) {
        const o = { ...(samp === 'qwen' ? QWEN : INK), num_ctx: ctx, num_batch: b, num_predict: 1024, stop: ['<|content_model_end_sampling|>', '<|message_user|>'] };
        const rows = [];
        for (const q of QS) {
            const p = msg('system', LONG_SYS) + eff(e ?? 0) + msg('user', q) + (kind === 'prefill' ? '<|message_model|><|content_text|>' : '');
            const r = await gen(p, o, kind === 'prefill'); const s = split(r.text, kind === 'prefill');
            rows.push({ first: r.first, ansFirst: r.ansFirst, total: r.total, ev: r.ev, tps: Math.round(r.ev / (r.evms / 1000)), thinkW: words(s.think), ansW: words(s.answer), done: r.done, shape: shape(r.text).slice(0, 160) });
        }
        console.log(`\n== ${kind} sampling=${samp} effort=${e ?? 'n/a'} ctx ${ctx} batch ${b}`);
        for (const x of rows) console.log(JSON.stringify(x));
    }
    console.log('\n' + (await ps()));
} else if (mode === 'cap') {
    // Emulated thinking cap: let the model think (effort E) for at most N streamed pieces, abort, close the thinking block ourselves and
    // ask for the answer in a second request whose prompt = first prompt + what the model wrote + `<|end_message|><|message_model|><|content_text|>`.
    // Time to first answer word = phase-1 wall time + phase-2 time to first token. If the model reaches its answer before N, phase 2 is skipped.
    const ctx = Number(process.argv[3] || 8192), b = Number(process.argv[4] || 2048), E = Number(process.argv[5] ?? 0.1);
    for (const N of [32, 64, 128]) {
        const rows = [];
        for (const q of QS) {
            const o = { ...INK, num_ctx: ctx, num_batch: b, stop: ['<|content_model_end_sampling|>', '<|message_user|>'] };
            const p = msg('system', LONG_SYS) + eff(E) + msg('user', q);
            const t0 = Date.now(), ac = new AbortController();
            const res = await fetch(URL + '/api/generate', { method: 'POST', signal: ac.signal, body: JSON.stringify({ model: MODEL, raw: true, stream: true, keep_alive: -1, prompt: p, options: { ...o, num_predict: 1024 } }) });
            const rd = res.body.getReader(), dec = new TextDecoder(); let buf = '', text = '', pieces = 0, reached = false;
            try { for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i;
                while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l) continue; const j = JSON.parse(l);
                    if (j.response) { text += j.response; pieces++; }
                    if (split(text, false).answer.trim()) { reached = true; }
                    if (reached || pieces >= N) throw new Error('stop'); } } } catch (e) { if (e.message !== 'stop') throw e; ac.abort(); }
            const p1 = Date.now() - t0;
            let ansFirst, ansW, p2text = '';
            if (reached) { ansFirst = p1; const r = await gen(p + text, { ...o, num_predict: 1024 }, true); p2text = split(text, false).answer + r.text; }
            else { const th = text.lastIndexOf('<|end_message|>') > text.indexOf('<|content_thinking|>') ? text : text + '<|end_message|>';
                const r = await gen(p + th + '<|message_model|><|content_text|>', { ...o, num_predict: 1024 }, true); ansFirst = p1 + (r.first ?? r.total); p2text = r.text.split('<|end_message|>')[0]; }
            ansW = words(p2text);
            rows.push({ cap: N, effort: E, thinkPieces: pieces, reachedAnswerUncut: reached, p1, ansFirst, ansW, shape1: shape(text).slice(0, 80) });
        }
        console.log(`\n== cap ${N} effort ${E} ctx ${ctx} batch ${b}`); for (const x of rows) console.log(JSON.stringify(x));
    }
    console.log('\n' + (await ps()));
} else console.log('usage: probe.mjs fit | think <ctx> <batch> | cap <ctx> <batch> <effort>');
