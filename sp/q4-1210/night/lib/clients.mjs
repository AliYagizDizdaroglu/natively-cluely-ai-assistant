// q4-1210: COPY of q4-1206/harness/lib/clients.mjs; the only change is st.chunks (every non-empty piece with its arrival offset in ms,
// so the answer guard's hold and the first RELEASED word can be measured). Request bodies are unchanged.
// bq-1204 HTTP clients (PREREG 1.1): the app's Qwen request (qwenShadow.ts OPTIONS) on Ollama, and the same sampler VALUES on llama-server.
// chat({system, user, maxTokens, cachePrompt}) never throws: it resolves {status: ok|hang|error, errClass, ttft, total, raw, finish,
// thinkChars, promptTokens, promptMs, cachedTokens, evalTokens, evalMs}. First-token timeout 30 s, total 60 s -> hang. Error text from a
// server is never kept (it can echo the prompt): only a class like "HTTP 500".
const OPTIONS = { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, num_ctx: 16384, num_batch: 2048 };

async function stream({ url, body, firstTokenMs, totalMs, parse }) {
  const ac = new AbortController(), t0 = Date.now();
  const st = { ttft: null, raw: '', thinkChars: 0, finish: null, meta: {}, err: null, chunks: [] };
  let why = null;
  const ft = setTimeout(() => { why = 'first-token'; ac.abort(); }, firstTokenMs), tt = setTimeout(() => { why = 'total'; ac.abort(); }, totalMs);
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ac.signal });
    if (!res.ok) { await res.arrayBuffer().catch(() => {}); return { status: 'error', errClass: `HTTP ${res.status}`, ttft: null, total: Date.now() - t0, raw: '' }; }
    const reader = res.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true }); let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
        const piece = parse(line, st); if (piece) { if (st.ttft === null) { st.ttft = Date.now() - t0; clearTimeout(ft); } st.raw += piece; st.chunks.push({ t: Date.now() - t0, s: piece }); }
        if (st.err) return { status: 'error', errClass: st.err, ttft: null, total: Date.now() - t0, raw: '' };
      }
    }
  } catch (e) {
    if (why) return { status: 'hang', errClass: `timeout-${why}`, ttft: null, total: Date.now() - t0, raw: st.raw, thinkChars: st.thinkChars, chunks: st.chunks };
    return { status: 'error', errClass: String(e.cause?.code || e.name || 'Error').slice(0, 40), ttft: null, total: Date.now() - t0, raw: '' };
  } finally { clearTimeout(ft); clearTimeout(tt); }
  return { status: 'ok', errClass: null, ttft: st.ttft, total: Date.now() - t0, raw: st.raw, chunks: st.chunks, finish: st.finish ?? 'stop', thinkChars: st.thinkChars, promptTokens: null, promptMs: null, cachedTokens: null, evalTokens: null, evalMs: null, ...st.meta };
}

export function makeOllamaClient({ base = 'http://127.0.0.1:11434', model, firstTokenMs = 30000, totalMs = 60000 }) {
  return {
    kind: 'ollama',
    chat: ({ system, user, maxTokens }) => stream({
      url: `${base}/api/chat`, firstTokenMs, totalMs,
      body: { model, stream: true, think: false, keep_alive: -1, options: { ...OPTIONS, num_predict: maxTokens }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] },
      parse: (line, st) => {
        let j; try { j = JSON.parse(line); } catch { st.err = 'bad-json'; return ''; }
        if (j.error) { st.err = 'server-error'; return ''; }
        st.thinkChars += (j.message?.thinking || '').length;
        if (j.done) { st.finish = j.done_reason ?? 'stop'; st.meta = { promptTokens: j.prompt_eval_count ?? null, promptMs: Math.round((j.prompt_eval_duration ?? 0) / 1e6), evalTokens: j.eval_count ?? null, evalMs: Math.round((j.eval_duration ?? 0) / 1e6) }; }
        return j.message?.content || '';
      },
    }),
  };
}

export function makeLlamaClient({ base = 'http://127.0.0.1:8091', firstTokenMs = 30000, totalMs = 60000 }) {   // vision runs pass longer timeouts (amendment)
  return {
    kind: 'llama',
    chat: ({ system, user, maxTokens, cachePrompt = true, images = null }) => stream({
      url: `${base}/v1/chat/completions`, firstTokenMs, totalMs,
      // q4-1206: Qwen4 card - thinking OFF = reasoning_effort "off" / enable_thinking false (card default is "high"); passed to the chat template.
      body: { stream: true, chat_template_kwargs: { enable_thinking: false, reasoning_effort: 'off' }, temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, min_p: 0, repeat_penalty: 1.0, max_tokens: maxTokens, cache_prompt: cachePrompt, timings_per_token: false, messages: [{ role: 'system', content: system }, { role: 'user', content: images ? [{ type: 'text', text: user }, ...images.map((url) => ({ type: 'image_url', image_url: { url } }))] : user }] },   // images = data URIs (vision runs)
      parse: (line, st) => {
        if (!line.startsWith('data:')) return ''; const d = line.slice(5).trim(); if (d === '[DONE]') return '';
        let j; try { j = JSON.parse(d); } catch { st.err = 'bad-json'; return ''; }
        if (j.error) { st.err = 'server-error'; return ''; }
        const ch = j.choices?.[0]; st.thinkChars += (ch?.delta?.reasoning_content || '').length; if (ch?.finish_reason) st.finish = ch.finish_reason;
        if (j.timings) st.meta = { promptTokens: j.timings.prompt_n ?? null, promptMs: Math.round(j.timings.prompt_ms ?? 0), cachedTokens: j.timings.cache_n ?? null, evalTokens: j.timings.predicted_n ?? null, evalMs: Math.round(j.timings.predicted_ms ?? 0) };
        return ch?.delta?.content || '';
      },
    }),
  };
}
