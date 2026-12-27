// A scripted stub of llama-server b13016's HTTP surface, for tests only (no model, no GPU). Local 127.0.0.1 listener; synthetic text.
// Two layers: (1) a PLAN executor (events at absolute offsets: {at, r|c}), used by the C2 timing cases; (2) a default SEMANTIC behaviour that reads the request body like the
// Qwen4 template would: kwargs conflicts / unknown efforts are refused with the template's exception text, thinking length follows the effort, the per-request budget
// fields (mode S) or the control endpoint (mode C) cut thinking, /completion (method A) streams content, and a crude prompt cache sets cache_n.
import http from 'node:http';
import crypto from 'node:crypto';
import { QCLOSE } from '../config.mjs';
import { renderPrompt } from '../lib/renderer.mjs';
const tok = (t) => Math.ceil(String(t).length / 4);

const RAW_ERR = 'error: {"message":"boom"}\n\n';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const words = (s) => s.split(/(?<=\s)/);      // pieces that keep their trailing whitespace: one piece ~ one token
const VOC = 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi chi psi omega'.split(' ');
export const randomAnswer = () => { const w = () => VOC[Math.floor(Math.random() * VOC.length)]; return `${w()} ${w()} ${w()} stores entries well. ${w()} ${w()} ${w()} chains collisions too. Lookups stay fast on average.`; };
export const TEMPLATE_TEXT = 'SYNTHETIC TEMPLATE TEXT for P0, not the real one';
export const templateSha = crypto.createHash('sha256').update(TEMPLATE_TEXT).digest('hex');

export async function startFake(opts = {}) {
  const o = { tokMs: 1, promptTokens: 5000, thinkTokens: { off: 0, low: 120, high: 400, xhigh: 900 }, capMode: 'S', answer: () => randomAnswer(), plan: null, ...opts };
  const log = []; const ctl = new Set(); let seq = 0, lastKey = null; const state = { cache: true };
  const body = (req) => new Promise((res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => res(b ? JSON.parse(b) : {})); });

  const srv = http.createServer(async (req, res) => {
    const url = req.url.split('?')[0];
    if (req.method === 'GET' && url === '/health') { if (o.healthDown) { res.statusCode = 503; return res.end('{}'); } res.setHeader('content-type', 'application/json'); return res.end('{"status":"ok"}'); }
    if (req.method === 'GET' && url === '/props') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify(o.noProps ? {} : { chat_template: TEMPLATE_TEXT })); }
    const b = await body(req); log.push({ url, b });
    if (url === '/tokenize') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ tokens: Array.from({ length: Math.ceil(String(b.content).length / 4) }, (_, i) => i) })); }
    if (url === '/v1/chat/completions/control') { res.setHeader('content-type', 'application/json'); const known = o.controlWorks !== false && b.id && b.id.startsWith('chatcmpl-') && o.activeIds?.has(b.id); if (known) ctl.add(b.id); return res.end(JSON.stringify({ success: !!known })); }
    if (url === '/completion') return completion(b, res);
    if (url === '/v1/chat/completions') return chat(b, res);
    res.statusCode = 404; res.end('{}');
  });
  o.activeIds = new Set();

  function promptKey(b) { return `${b.messages?.[0]?.content}|${b.chat_template_kwargs?.reasoning_effort ?? '-'}|${b.chat_template_kwargs?.enable_thinking}`; }
  function seqEff(kw) {   // the template: effort resolution and its exceptions
    const t = kw?.enable_thinking, e = kw?.reasoning_effort;
    if (o.lenient) return { effort: e ?? (t === false ? 'off' : 'high') };
    if (e !== undefined && !['xhigh', 'high', 'low', 'off'].includes(e)) return { err: 'Unexpected reasoning effort' };
    if ((t === false && e !== undefined && e !== 'off') || (t === true && e === 'off')) return { err: 'Conflicting thinking settings' };
    return { effort: e ?? (t === false ? 'off' : 'high') };
  }
  function semanticPlan(b) {
    const r = seqEff(b.chat_template_kwargs); if (r.err) return { status: o.wrapErrors ? 500 : 400, errBody: o.wrapErrors ? '{"error":{"message":"generic failure"}}' : JSON.stringify({ error: { message: `template: ${r.err}` } }) };
    const key = promptKey(b), hit = o.noCache ? false : key === lastKey; lastKey = key;
    const P = o.promptTokens, cache = hit ? P - 20 : 0, events = []; let t = 5, nThink = o.thinkTokens[r.effort];
    const fn = o.thinkFn?.(r.effort, b); if (fn != null) nThink = fn;
    let reasoning = Array.from({ length: nThink }, (_, i) => `t${i} `);
    const cap = o.budgetWorks !== false && b.reasoning_budget_tokens != null ? b.reasoning_budget_tokens : null;
    if (cap != null && reasoning.length > cap) reasoning = [...reasoning.slice(0, cap), ...words(b.reasoning_budget_message ?? '')];
    for (const p of reasoning) events.push({ at: (t += o.tokMs), r: p, ctlSkip: true });
    const ans = words(typeof o.answer === 'function' ? o.answer(b) : o.answer); for (const p of ans) events.push({ at: (t += o.tokMs), c: p });
    const mt = b.max_tokens; let n = 0; const cut = [];
    for (const e of events) { if (n >= mt) break; cut.push(e); n++; }
    const finish = cut.length < events.length ? 'length' : 'stop';
    return { events: cut, finish, timings: { prompt_n: P - cache, cache_n: cache, prompt_ms: 50, predicted_n: cut.length, predicted_ms: cut.length * o.tokMs } };
  }
  async function chat(b, res) {
    if (b.stream === false) { const r = seqEff(b.chat_template_kwargs); res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ timings: { prompt_n: tok(renderPrompt(b.messages[0].content, b.messages[1].content, r.effort)) }, choices: [{ message: { content: 'x' } }] })); }
    const id = `chatcmpl-${++seq}`; o.activeIds.add(id);
    const plan = (o.plan && await o.plan(b, log.length)) || semanticPlan(b);   // a plan hook may return null to fall back to the semantic behaviour
    if (plan.status) { res.statusCode = plan.status; res.setHeader('content-type', 'application/json'); return res.end(plan.errBody ?? '{}'); }
    res.setHeader('content-type', 'text/event-stream'); let closed = false; res.on('close', () => { closed = true; o.activeIds.delete(id); });
    const send = (j) => res.write(`data: ${JSON.stringify({ id, ...j })}\n\n`);
    if (plan.sseError) { send({ error: { message: plan.sseError } }); return res.end(); }
    if (plan.sseRawError) { res.write(plan.sseRawError === 'nested' ? 'error: {"error":{"code":500,"message":"boom"}}\n\n' : RAW_ERR); return res.end(); }
    send({ choices: [{ index: 0, delta: { role: 'assistant', content: null } }] });
    const t0 = Date.now(); let n = 0, content = 0, reason = 0, shift = 0;
    for (const e of plan.events ?? []) {
      if (closed) return;
      if (e.ctlSkip && ctl.has(id)) { shift += o.tokMs; continue; }
      const wait = e.at - shift - (Date.now() - t0); if (wait > 0) await sleep(wait); if (closed) return;
      if (e.r != null) { send({ choices: [{ index: 0, delta: { reasoning_content: e.r } }] }); reason++; }
      if (e.c != null) { send({ choices: [{ index: 0, delta: { content: e.c } }] }); content++; }
      n++;
    }
    if (plan.hold) { await sleep(plan.hold); if (closed) return; }
    const tm = plan.timings && { ...plan.timings, ...(ctl.has(id) ? { predicted_n: reason + content } : {}) };
    send({ choices: [{ index: 0, delta: {}, finish_reason: plan.finish ?? 'stop' }], ...(tm && { timings: tm }) });
    res.write('data: [DONE]\n\n'); o.activeIds.delete(id); res.end();
  }
  async function completion(b, res) {   // method A phase 2: the prompt is the rendered template text
    if (b.stream === false) { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ timings: { prompt_n: tok(b.prompt) } })); }
    const key = `A|${String(b.prompt).slice(0, 80)}`; const hit = key === lastKey; lastKey = key;
    const P = o.promptTokens + Math.ceil(String(b.prompt).length / 40), cache = o.completionCache ? o.completionCache(b, P) : (hit ? P - 20 : 0);
    res.setHeader('content-type', 'text/event-stream'); let closed = false; res.on('close', () => { closed = true; });
    log[log.length - 1].completionPromptHasEffort = String(b.prompt).includes('Reasoning effort is set to');
    const aw = words(typeof o.answer === 'function' ? o.answer(b) : o.answer);
    for (const p of aw) { if (closed) return; await sleep(o.tokMs); res.write(`data: ${JSON.stringify({ content: p, stop: false })}\n\n`); }
    res.write(`data: ${JSON.stringify({ content: '', stop: true, timings: { prompt_n: P - cache, cache_n: cache, predicted_n: aw.length, predicted_ms: 10 } })}\n\n`); res.end();
  }

  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  return { url: `http://127.0.0.1:${port}`, log, opts: o, state, close: () => new Promise((r) => { srv.closeAllConnections?.(); srv.close(r); }) };
}
export { QCLOSE };
