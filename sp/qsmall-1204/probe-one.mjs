// One captured prompt through llama-server (Bonsai) with reasoning_effort none: prints timings, reasoning chars, answer length and
// a crude garbage check (share of ASCII letters/spaces). Never prints the prompt; prints NO answer text either.
import fs from 'fs';
const RUN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-12-04T03-22-53-b1-final';
const P = JSON.parse(fs.readFileSync(`${RUN}/interview60.prompts.json`, 'utf8'));
const id = Object.keys(P)[Number(process.argv[2] || 0)];
const effort = process.argv[3] || 'none';
const t0 = Date.now();
const r = await fetch('http://127.0.0.1:8091/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ stream: false, reasoning_effort: effort, max_tokens: 1024, temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5,
    messages: [{ role: 'system', content: P[id].system }, { role: 'user', content: P[id].user }] }) });
const j = await r.json();
if (j.error) { console.log('ERROR', JSON.stringify(j.error).slice(0, 300)); process.exit(1); }
const m = j.choices[0].message, a = m.content || '', th = m.reasoning_content || '';
const ok = (a.match(/[A-Za-z ,.']/g) || []).length / Math.max(1, a.length);
console.log(id, 'effort', effort, 'wall', Date.now() - t0, 'ms | prompt', j.timings?.prompt_n, 'tok', Math.round(j.timings?.prompt_ms), 'ms', Math.round(j.timings?.prompt_per_second), 'tok/s | gen', j.timings?.predicted_n, 'tok', Math.round(j.timings?.predicted_per_second), 'tok/s | reasoning chars', th.length, '| answer chars', a.length, 'words', (a.match(/\S+/g) || []).length, '| letter share', ok.toFixed(2), '| finish', j.choices[0].finish_reason);
