// qt-thinking llama client (C2, C4, C5). Derived from q4-1210/night/lib/clients.mjs (the llama leg only; the Ollama client is dropped).
// chat({system,user,spec,M,seed,limits}) never throws: it resolves a result with status ok | hang | error | runaway, the three times (t_any, t_content, chunks for the first word),
// reasoning counts and text (out files only), token accounting (timings), the arm's body hash, and the cap mechanism log.
//   hang    = no SSE data at all for silenceMs (30 s), or an OFF arm with no content by firstContentMs / total past totalMs: infrastructure, retried once by ask.mjs
//   runaway = a thinking arm with data flowing but no content by firstContentMs (60 s), or total past totalMs (90 s): a RESULT, never retried
// Cap enforcement in the PREREG's order: S (server fields in the body), C (POST /v1/chat/completions/control at N reasoning deltas), A (abort at N deltas, then /completion
// with the rendered prompt + thought + closing line). Error text from a server is never serialized (it can echo the prompt): a record carries a class like "HTTP 500" and match flags (P1); the decoded text and raw body
// ride on NON-ENUMERABLE errText/errBody for P0 (A1.1) and the saved V bodies, in memory only.
import crypto from 'node:crypto';
import { buildBody, canon } from './body.mjs';
import { phase2Prompt } from './renderer.mjs';
import { QCLOSE, CAP_TAIL, SAMPLING } from '../config.mjs';

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 12);
const matchAll = (text, matchers = []) => Object.fromEntries(matchers.map((m) => [m, String(text).includes(m)]));

export function makeLlamaClient({ base = 'http://127.0.0.1:8091', now = Date.now } = {}) {
  const post = (path, obj, signal) => fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(obj), signal });

  async function control(id, action = 'reasoning_end') {
    try { const r = await post('/v1/chat/completions/control', { id, action }); if (!r.ok) { await r.arrayBuffer().catch(() => {}); return { success: false, httpStatus: r.status }; } const j = await r.json().catch(() => ({})); return { success: j.success === true }; }
    catch { return { success: false, httpStatus: null }; }
  }

  // body: the JSON object to send. cap: {method:'S'|'C'|'A'|'none', N} or null. render: {system,user,effort,sampling} (method A). lim: timeouts + matchers.
  async function run({ body, spec, cap = null, render = null, lim = {}, kind = spec?.kind ?? 'think' }) {
    const t0 = now(), T = { silenceMs: 30000, firstContentMs: 60000, totalMs: 90000, ...(spec?.timeouts ?? {}), ...lim };
    const st = { id: null, tAny: null, tContent: null, tReasonFirst: null, tReasonLast: null, nReasoning: 0, nContent: 0, reasoning: '', chunks: [], raw: '', finish: null, meta: {}, errMatch: null, err: null, ctl: null, capAbort: false, tAbort: null, phase2: null };
    let ac = new AbortController(), why = null, sawAny = false; const timers = {};
    const abort = (w) => { why = why ?? w; ac.abort(); };
    const clr = (k) => { clearTimeout(timers[k]); delete timers[k]; };
    const armT = (k, ms, w) => { clr(k); timers[k] = setTimeout(() => abort(w), ms); };
    const kick = () => armT('silence', T.silenceMs, 'silence');
    armT('first', T.firstContentMs, 'first'); armT('total', T.totalMs, 'total'); kick();
    // A1.1: a server error's decoded message (errText) and raw body (errBody) are kept IN MEMORY for P0 and the saved V bodies. Non-enumerable: they never reach JSON.stringify,
    // a record, a spread copy or a log by accident. Never printed.
    const keepErr = (raw, fn) => { st.errBody = raw; try { const m = fn(); st.errText = typeof m === 'string' ? m : null; } catch { st.errText = null; } };
    const errMsg = (j) => (typeof j?.error === 'string' ? j.error : j?.error?.message ?? j?.message);
    const result = (status, errClass = null) => {
      for (const k of Object.keys(timers)) clr(k);
      const total = now() - t0;
      return Object.defineProperties({
        status, errClass, errMatch: st.errMatch, timeoutWhy: why, total, id: st.id, tAny: st.tAny, tContent: st.tContent, tReasonFirst: st.tReasonFirst, tReasonLast: st.tReasonLast,
        nReasoning: st.nReasoning, nContent: st.nContent, reasoning: st.reasoning, thinkChars: st.reasoning.length, chunks: st.chunks, raw: st.raw, finish: st.finish ?? (status === 'ok' ? 'stop' : null),
        promptTokens: st.meta.prompt_n ?? null, cachedTokens: st.meta.cache_n ?? null, promptMs: st.meta.prompt_ms != null ? Math.round(st.meta.prompt_ms) : null,
        evalTokens: st.meta.predicted_n ?? null, evalMs: st.meta.predicted_ms != null ? Math.round(st.meta.predicted_ms) : null,
        seed: body?.seed ?? null, bodySha: body ? sha(canon(body)) : null, cap: cap ? { method: cap.method, N: cap.N, ctl: st.ctl, aborted: st.capAbort, tAbort: st.tAbort, phase2: st.phase2 } : null,
      }, { errText: { value: st.errText ?? null, enumerable: false }, errBody: { value: st.errBody ?? null, enumerable: false } });
    };
    const timeoutStatus = () => {   // map the timer that fired
      if (why === 'silence') return 'hang';
      if (kind === 'off') return why === 'total' && st.nContent > 0 ? 'ok' : 'hang';   // an OFF answer over the total limit is a result (cut60 grades what was released by 60 s), not infra
      return sawAny ? 'runaway' : 'hang';
    };
    const piece = (t, s, isReasoning) => {
      if (!s) return;
      sawAny = true; if (st.tAny === null) st.tAny = t;
      if (isReasoning) { st.nReasoning++; st.reasoning += s; if (st.tReasonFirst === null) st.tReasonFirst = t; st.tReasonLast = t; }
      else { st.nContent++; if (st.tContent === null) { st.tContent = t; clr('first'); } st.raw += s; st.chunks.push({ t, s }); }
    };
    function handleChatLine(line) {   // returns 'stop' to leave the loop
      if (line.startsWith('error:')) { kick(); st.err = 'server-error'; st.errMatch = matchAll(line, lim.matchers); keepErr(line, () => errMsg(JSON.parse(line.slice(6).trim()))); return 'stop'; }   // S5: llama.cpp streams a mid-stream failure as an `error:` event
      if (!line.startsWith('data:')) return; kick();
      const d = line.slice(5).trim(); if (d === '[DONE]') return;
      let j; try { j = JSON.parse(d); } catch { st.err = 'bad-json'; return 'stop'; }
      if (j.error) { st.err = 'server-error'; st.errMatch = matchAll(JSON.stringify(j.error), lim.matchers); keepErr(line, () => errMsg(j)); return 'stop'; }
      if (j.id && !st.id) st.id = j.id;
      const ch = j.choices?.[0], t = now() - t0;
      piece(t, ch?.delta?.reasoning_content || '', true); piece(t, ch?.delta?.content || '', false);
      if (ch?.finish_reason) st.finish = ch.finish_reason;
      if (j.timings) st.meta = { ...st.meta, ...j.timings };
      if (cap?.method === 'C' && st.nReasoning >= cap.N && !st.ctl) { st.ctl = { sentAtDeltas: st.nReasoning, tSent: t, success: null, tResp: null, pending: control(st.id).then((r) => { st.ctl.success = r.success; st.ctl.tResp = now() - t0; }) }; }
      if (cap?.method === 'A' && st.nReasoning >= cap.N && st.nContent === 0) { st.capAbort = true; st.tAbort = t; return 'stop'; }
    }
    async function readLines(res, onLine) {
      const reader = res.body.getReader(), dec = new TextDecoder(); let buf = '';
      for (;;) {
        const { value, done } = await reader.read(); if (done) return;
        buf += dec.decode(value, { stream: true }); let i;
        while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue; if (onLine(line) === 'stop') { try { await reader.cancel(); } catch { /* gone */ } return; } }
      }
    }
    try {
      const res = await post('/v1/chat/completions', body, ac.signal);
      if (!res.ok) { const text = await res.text().catch(() => ''); st.errMatch = matchAll(text, lim.matchers); keepErr(text, () => JSON.parse(text).error.message); return result('error', `HTTP ${res.status}`); }
      await readLines(res, handleChatLine);
      if (st.err) return result('error', st.err);
      if (st.ctl?.pending) await st.ctl.pending;
      if (st.capAbort && render) {   // method A, phase 2
        ac.abort(); ac = new AbortController(); kick();   // the phase-1 stream is gone; the same timers (first-content, total) keep running
        const prompt = phase2Prompt(render.system, render.user, render.effort, st.reasoning, QCLOSE);
        const r2 = await post('/completion', { prompt, stream: true, cache_prompt: true, n_predict: CAP_TAIL, ...SAMPLING[render.sampling] }, ac.signal);
        if (!r2.ok) { await r2.text().catch(() => ''); return result('error', `HTTP ${r2.status} (phase 2)`); }
        await readLines(r2, (line) => {
          if (line.startsWith('error:')) { kick(); st.err = 'server-error'; return 'stop'; }
          if (!line.startsWith('data:')) return; kick();
          let j; try { j = JSON.parse(line.slice(5).trim()); } catch { st.err = 'bad-json'; return 'stop'; }
          if (j.error) { st.err = 'server-error'; return 'stop'; }
          piece(now() - t0, j.content || '', false);
          if (j.timings) { st.meta = { ...st.meta, predicted_n: j.timings.predicted_n, predicted_ms: j.timings.predicted_ms }; st.phase2 = { promptTokens: j.timings.prompt_n ?? null, cachedTokens: j.timings.cache_n ?? null, promptMs: j.timings.prompt_ms ?? null }; }
          if (j.stop) st.finish = j.stop_type === 'limit' ? 'length' : 'stop';
        });
        if (st.err) return result('error', st.err);
        st.meta = { ...st.meta, prompt_n: st.phase2?.promptTokens ?? null, cache_n: st.phase2?.cachedTokens ?? null };
      }
    } catch (e) {
      if (why) return result(timeoutStatus(), `timeout-${why}`);
      return result('error', String(e.cause?.code || e.name || 'Error').slice(0, 40));
    }
    if (why) return result(timeoutStatus(), `timeout-${why}`);
    return result('ok');
  }

  return {
    kind: 'llama', base, control,
    // one arm request. spec from resolveArm; ctx.M from deriveM; seed only on the P12 fallback
    chat({ system, user, spec, M = null, seed = null, limits = {} }) {
      const method = spec.cap ? spec.method : null;
      const body = buildBody(spec, { system, user, M, seed });
      const cap = spec.cap && ['S', 'C', 'A'].includes(method) ? { method, N: spec.cap } : null;   // 'none' = the P4 mutant: nothing enforces the cap
      return run({ body, spec, cap, render: method === 'A' ? { system, user, effort: spec.effort, sampling: spec.sampling } : null, lim: limits });
    },
    // a priming request: the arm's body, user "Say OK.", max_tokens 1; the cap fields stay (the effort line is what primes the cache), no cap mechanism runs
    prime({ system, user, spec, M = null, seed = null, limits = {} }) {
      const body = { ...buildBody(spec, { system, user, M, seed }), max_tokens: 1 };
      return run({ body, spec, cap: null, lim: limits });
    },
    // an arbitrary body (P1 refusals, P2 routes, P7): matchers = strings whose presence in an error text is reported as a boolean, the text is dropped
    raw({ body, spec = { kind: 'think', timeouts: {} }, matchers = [], limits = {} }) { return run({ body, spec, cap: null, lim: { ...limits, matchers } }); },
    async tokenCount(text) { const r = await post('/tokenize', { content: text }); if (!r.ok) throw new Error(`REFUSED: /tokenize HTTP ${r.status}`); const j = await r.json(); if (!Array.isArray(j.tokens)) throw new Error('REFUSED: /tokenize returned no token list'); return j.tokens.length; },
    async props() { try { const r = await fetch(`${base}/props`); if (!r.ok) return null; return await r.json(); } catch { return null; } },
    async health(timeoutMs = 5000) { try { const r = await fetch(`${base}/health`, { signal: AbortSignal.timeout(timeoutMs) }); return r.status === 200; } catch { return false; } },
    // /completion with a rendered prompt, cache off, 1 token: the prompt_n of the renderer check (C5)
    async completionPromptN(prompt) {
      const r = await post('/completion', { prompt, stream: false, cache_prompt: false, n_predict: 1, temperature: 0 });
      if (!r.ok) throw new Error(`REFUSED: /completion HTTP ${r.status}`);
      const j = await r.json(); return j.timings?.prompt_n ?? j.tokens_evaluated ?? null;
    },
    async chatPromptN({ system, user, spec, M }) {   // the chat endpoint's prompt_n at cache off, 1 token (C5)
      const body = { ...buildBody(spec, { system, user, M }), max_tokens: 1, cache_prompt: false, stream: false };
      const r = await post('/v1/chat/completions', body); if (!r.ok) throw new Error(`REFUSED: chat HTTP ${r.status}`);
      const j = await r.json(); return j.timings?.prompt_n ?? j.usage?.prompt_tokens ?? null;
    },
  };
}
