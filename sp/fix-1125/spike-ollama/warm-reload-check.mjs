// Live seam check for 2c7cfe45: does a warm-up WITHOUT the legs' options make the next leg-shaped chat reload the model (known-bad case),
// and does a warm-up WITH them not? Counts "reloading model" lines in Ollama's server.log written after each arm starts. Synthetic prompt; prints numbers only.
import fs from 'fs';
const O = 'http://127.0.0.1:11434', model = 'qwen3.8-27b:ud-q3_k_xl';
const OPTIONS = { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, num_ctx: 16384, num_batch: 2048, num_predict: 1024 };   // = qwenShadow.ts OPTIONS
const LOG = `${process.env.LOCALAPPDATA}/Ollama/server.log`;
const post = async (p, b) => (await fetch(O + p, { method: 'POST', body: JSON.stringify(b) })).text();
const reloadsSince = (off) => { const s = fs.readFileSync(LOG, 'utf8').slice(off); return (s.match(/reloading model/g) || []).length; };
async function leg() {
  const t0 = Date.now(); const ctl = new AbortController(); const dl = setTimeout(() => ctl.abort(), 8333);
  try {
    const r = await fetch(O + '/api/chat', { method: 'POST', signal: ctl.signal, body: JSON.stringify({ model, stream: true, think: false, keep_alive: -1, options: OPTIONS,
      messages: [{ role: 'system', content: 'You are a concise interview assistant.' }, { role: 'user', content: 'In two sentences, what is a hash map?' }] }) });
    const rd = r.body.getReader(); const dec = new TextDecoder(); let buf = '';
    for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true });
      for (const line of buf.split('\n').slice(0, -1)) { try { if (JSON.parse(line).message?.content) { clearTimeout(dl); ctl.abort(); return Date.now() - t0; } } catch {} } buf = buf.slice(buf.lastIndexOf('\n') + 1); }
    return -1;
  } catch { return 'deadline'; } finally { clearTimeout(dl); }
}
for (const [arm, warmBody] of [['old warm (no options)', { model, keep_alive: -1 }], ['fixed warm (legs options)', { model, keep_alive: -1, options: OPTIONS }]]) {
  await post('/api/generate', { model, keep_alive: 0 }); await new Promise((r) => setTimeout(r, 3000));
  const off = fs.statSync(LOG).size, tw = Date.now();
  await post('/api/generate', warmBody); const warmMs = Date.now() - tw;
  const ttft = await leg(); await new Promise((r) => setTimeout(r, 1500));
  console.log(JSON.stringify({ arm, warmMs, legFirstTokenMs: ttft, reloadLinesAfterWarm: reloadsSince(off) }));
}
