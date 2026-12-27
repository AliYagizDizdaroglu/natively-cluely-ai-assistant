// q4-1210 night step 3, arm gem: gemini-3.5-flash-lite at thinking HIGH, the request body BYTE FOR BYTE as MAIN electron/test/golden/interview60.answers.mjs
// `--captured --thinking HIGH` builds it (key order contents, systemInstruction, generationConfig{temperature, maxOutputTokens, thinkingConfig}); the key is read
// in-process from MAIN's .env by NAME (GEMINI_API_KEY) and never printed, logged or stored; the answer text goes through the same app chain as every arm.
// Client result shape = lib/clients.mjs (status, errClass, ttft, total, raw, chunks [{t, s}], finish, thoughts ...). 429/5xx: wait 30 s, up to 3 retries, then error.
import fs from 'node:fs';
import { GEM, MAIN_ENV } from './config.mjs';

export function gemBody(prompt) {
  return {
    contents: [{ role: 'user', parts: [{ text: prompt.user }] }],
    systemInstruction: { parts: [{ text: prompt.system }] },
    generationConfig: { temperature: GEM.temperature, maxOutputTokens: GEM.maxOutputTokens, thinkingConfig: { thinkingLevel: GEM.thinking } },
  };
}
// the key: MAIN's .env only (process.env is ignored on purpose); returns the value to the caller's closure, never prints it
export function readGemKey(envFile = MAIN_ENV) {
  let text; try { text = fs.readFileSync(envFile, 'utf8'); } catch { throw new Error(`REFUSED: ${GEM.keyName} not readable: the .env file is missing`); }
  const m = text.match(new RegExp(`^${GEM.keyName}=(.+)$`, 'm')); const v = m?.[1]?.trim().replace(/^["']|["']$/g, '');
  if (!v) throw new Error(`REFUSED: ${GEM.keyName} is not set in the .env file`);
  return v;
}

export function makeGemClient({ key, fetchFn = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = Date.now, calls = null }) {
  const url = GEM.url(GEM.model);
  async function once(prompt) {
    const t0 = now(), ac = new AbortController(); let timer = setTimeout(() => ac.abort(), GEM.firstTokenMs);
    let res;
    try { res = await fetchFn(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(gemBody(prompt)), signal: ac.signal }); }
    catch (e) { clearTimeout(timer); return { transient: false, status: ac.signal.aborted ? 'hang' : 'error', errClass: ac.signal.aborted ? 'first-token timeout' : (e.cause?.code ?? e.name ?? 'fetch'), total: now() - t0 }; }
    calls?.count?.();
    if (res.status === 429 || res.status >= 500) { clearTimeout(timer); return { transient: true, status: 'error', errClass: `HTTP ${res.status}`, total: now() - t0 }; }
    if (!res.ok) { clearTimeout(timer); return { transient: false, status: 'error', errClass: `HTTP ${res.status}`, total: now() - t0 }; }
    const reader = res.body.getReader(), dec = new TextDecoder(), end = now() + GEM.totalMs; let buf = '', raw = '', ttft = null, finish = null, thoughts = null; const chunks = [];
    try {
      for (;;) {
        const { value, done } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true }); let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line.startsWith('data:')) continue;
          let j; try { j = JSON.parse(line.slice(5).trim()); } catch { continue; }
          const cand = j.candidates?.[0], piece = (cand?.content?.parts || []).map((p) => p.text || '').join('');
          if (piece) { if (ttft === null) { ttft = now() - t0; clearTimeout(timer); timer = setTimeout(() => ac.abort(), Math.max(1, end - now())); } raw += piece; chunks.push({ t: now() - t0, s: piece }); }
          if (cand?.finishReason) finish = cand.finishReason;
          if (j.usageMetadata) thoughts = j.usageMetadata.thoughtsTokenCount ?? 0;
        }
      }
    } catch (e) { clearTimeout(timer); return { transient: false, status: ac.signal.aborted ? 'hang' : 'error', errClass: ac.signal.aborted ? 'stream timeout' : (e.cause?.code ?? e.name), total: now() - t0 }; }
    clearTimeout(timer);
    return { transient: false, status: 'ok', errClass: null, ttft, total: now() - t0, raw, chunks, finish, thoughts, promptTokens: null, promptMs: null, cachedTokens: null, evalTokens: null, evalMs: null };
  }
  return {
    kind: 'gemini',
    async chat({ system, user }) {
      let r;
      for (let n = 0; n <= GEM.retries; n++) { r = await once({ system, user }); if (!r.transient) break; if (n < GEM.retries) await sleep(GEM.retryWaitMs); }
      const { transient, ...out } = r; return out;
    },
  };
}
