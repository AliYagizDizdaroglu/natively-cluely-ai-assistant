// Probe (throwaway): one r4 captured prompt to Groq's qwen/qwen3.8-27b, to learn which reasoning params it accepts, the latency, and
// the usage/rate-limit headers. Key GROQ_API_KEY read in-process (node --env-file), never printed. Prints status, timings, header values
// for x-ratelimit-*, token counts and answer length only.   node --env-file=<MAIN>/.env groq-probe.mjs [reasoning_effort]
import fs from 'fs';
const P = Object.values(JSON.parse(fs.readFileSync('C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/local-spike/run/2026-11-02T17-46-22-b1-final/interview60.prompts.json', 'utf8')))[5];
const effort = process.argv[2];
const body = { model: 'qwen/qwen3.8-27b', stream: true, stream_options: { include_usage: true }, max_completion_tokens: 4096,
    messages: [{ role: 'system', content: P.system }, { role: 'user', content: P.user }], ...(effort && { reasoning_effort: effort }), reasoning_format: 'parsed' };
const t0 = Date.now();
const r = await fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const rl = [...r.headers].filter(([k]) => k.startsWith('x-ratelimit')).map(([k, v]) => `${k.replace('x-ratelimit-', '')}=${v}`).join(' ');
if (!r.ok) { console.log('HTTP', r.status, (await r.text()).slice(0, 300), '|', rl); process.exit(1); }
const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '', ttft = null, firstReason = null, text = '', reason = '', usage = null;
for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i;
    while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l.startsWith('data:') || l === 'data: [DONE]') continue;
        const j = JSON.parse(l.slice(5)); const d = j.choices?.[0]?.delta ?? {};
        if (d.reasoning) { if (firstReason === null) firstReason = Date.now() - t0; reason += d.reasoning; }
        if (d.content) { if (ttft === null) ttft = Date.now() - t0; text += d.content; }
        if (j.usage || j.x_groq?.usage) usage = j.usage ?? j.x_groq.usage; } }
console.log(`effort=${effort ?? '(unset)'} HTTP 200 first-reasoning ${firstReason} ms, first-answer ${ttft} ms, total ${Date.now() - t0} ms, reasoning ${reason.length} chars, answer ${text.length} chars, usage ${JSON.stringify(usage)} | ${rl}`);
