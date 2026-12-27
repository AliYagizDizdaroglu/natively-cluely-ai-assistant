// fix-1130: fix-1126/inkling/replay2.mjs ported to llama-server /completion (b12854). Same 42 captured prompts, same raw template, same vendor
// sampling, same two-phase capped thinking (phase 1 <|content_thinking|> up to N tokens, stop <|end_message|>; phase 2 = phase-1 prompt +
// thought + <|end_message|><|message_model|><|content_text|>). Timing: ansFirstMs = phase-1 wall + phase-2 time to first non-space token.
// Prints ids, counts, timings only. node lcpp-replay.mjs capN|nothink [--port 8090] [--tag x]  -> raw3.<arm>.<tag>.json (resumable)
import fs from 'fs';
const RUN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-11-25T03-37-44-b1-final';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const ARM = process.argv[2]; if (!/^(nothink|cap\d+)$/.test(ARM || '')) { console.log('usage: lcpp-replay.mjs capN|nothink'); process.exit(2); }
const PORT = arg('--port', '8090'), TAG = arg('--tag', 'iq3-b12854');
const OUTP = new URL(`./raw3.${ARM}.${TAG}.json`, import.meta.url);
const P = JSON.parse(fs.readFileSync(`${RUN}/interview60.prompts.json`, 'utf8'));
const store = fs.existsSync(OUTP) ? JSON.parse(fs.readFileSync(OUTP, 'utf8')) : {};
const SAMP = { temperature: 1.0, top_p: 1.0, top_k: 0, min_p: 0.0 };
const ANSWER_STOP = ['<|end_message|>', '<|content_model_end_sampling|>', '<|message_user|>'];
const base = (s, u) => `<|message_system|><|content_text|>${s}<|end_message|><|message_system|><|content_text|>Thinking effort level: 0<|end_message|><|message_user|><|content_text|>${u}<|end_message|>`;
async function stream(prompt, n_predict, stop) {
  const t0 = Date.now();
  const res = await fetch(`http://127.0.0.1:${PORT}/completion`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt, n_predict, stop, cache_prompt: true, stream: true, ...SAMP }) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const rd = res.body.getReader(), dec = new TextDecoder(); let buf = '', text = '', first = null, meta = {};
  for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i;
    while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l.startsWith('data:')) continue; const j = JSON.parse(l.slice(5));
      if (j.content) { if (first === null && j.content.trim()) first = Date.now() - t0; text += j.content; }
      if (j.stop) meta = { ev: j.timings?.predicted_n, ptok: j.timings?.prompt_n, cache: j.timings?.cache_n, pms: Math.round(j.timings?.prompt_ms ?? 0), limit: j.stop_type === 'limit' }; } }
  return { text, first, total: Date.now() - t0, ...meta };
}
async function ask(s, u) {
  const p = base(s, u);
  if (ARM === 'nothink') { const r = await stream(p + '<|message_model|><|content_text|>', 1024, ANSWER_STOP);
    return { text: r.text, ansFirstMs: r.first, totalMs: r.total, thinkTokens: 0, ansTokens: r.ev, promptTokens: r.ptok, promptMs: r.pms }; }
  const N = Number(ARM.slice(3)), pre = p + '<|message_model|><|content_thinking|>';
  const a = await stream(pre, N, ['<|end_message|>']);
  const b = await stream(pre + a.text + '<|end_message|><|message_model|><|content_text|>', 1024, ANSWER_STOP);
  return { text: b.text, ansFirstMs: a.total + (b.first ?? b.total), totalMs: a.total + b.total, thinkTokens: a.ev, thinkCut: a.limit, ansTokens: b.ev,
    promptTokens: a.ptok, promptMs: a.pms, phase2Prompt: b.ptok, phase2Cache: b.cache };
}
for (const id of Object.keys(P)) {
  if (store[id]?.text) continue;
  try { store[id] = await ask(P[id].system, P[id].user); } catch (e) { store[id] = { error: String(e.message || e) }; }
  fs.writeFileSync(OUTP, JSON.stringify(store, null, 1));
  const r = store[id]; console.log(id, r.error ? 'ERR ' + r.error : `ans1st ${r.ansFirstMs} think ${r.thinkTokens}${r.thinkCut ? '(cut)' : ''} ans ${r.ansTokens} p1prompt ${r.promptTokens} p2prompt ${r.phase2Prompt} q?=${(((r.text || '').match(/\?/g) || []).length)}/${(r.text || '').length}`);
}
const ok = Object.values(store).filter((r) => r.ansFirstMs != null), q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
console.log('SUMMARY', ARM, TAG, 'n', ok.length, 'errors', Object.values(store).length - ok.length, 'ansFirst p50', q(ok.map((r) => r.ansFirstMs), .5), 'p90', q(ok.map((r) => r.ansFirstMs), .9), 'max', Math.max(...ok.map((r) => r.ansFirstMs)), '<=8333:', ok.filter((r) => r.ansFirstMs <= 8333).length);
