// shared test helpers: the REAL app chain (MAIN dist) + the BUILT guard module, a scripted client, a fake clock
import { MAIN, GUARD_JS } from '../config.mjs';
import { loadChainParts, makeChain } from '../lib/app-chain.mjs';

export const parts = loadChainParts({ main: MAIN, guardJs: GUARD_JS });
export const chain = makeChain(parts);
export const chainNoGuard = makeChain({ V: parts.V, G: null });
// text -> chunks of n chars, one every dt ms starting at t0
export const chunksOf = (text, n = 4, dt = 20, t0 = 100) => { const out = []; for (let i = 0; i < text.length; i += n) out.push({ t: t0 + (out.length) * dt, s: text.slice(i, i + n) }); return out; };
// a client that answers from a script of results (each call consumes one); a result = { text, status?, chunks? }
export function scripted(script) {
  const calls = []; let i = 0;
  return {
    calls, kind: 'llama',
    chat: async (req) => {
      calls.push(req); const r = script[Math.min(i++, script.length - 1)];
      if (r.status && r.status !== 'ok') return { status: r.status, errClass: r.errClass ?? 'HTTP 500', ttft: null, total: 5, raw: '' };
      const chunks = r.chunks ?? chunksOf(r.text ?? '');
      return { status: 'ok', errClass: null, ttft: chunks[0]?.t ?? null, total: (chunks.at(-1)?.t ?? 0) + 5, raw: chunks.map((c) => c.s).join(''), chunks, finish: 'stop', promptTokens: 100, promptMs: 50, cachedTokens: 0, evalTokens: 20, evalMs: 400 };
    },
  };
}
// a fake clock for the async loops: sleep() registers a timer, run(promise) advances virtual time to the earliest timer until the promise settles
export function fakeClock(t0 = 1_000_000_000_000) {
  let now = t0; const timers = [];
  const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };
  return {
    now: () => now, sleep: (ms) => new Promise((res) => { timers.push({ at: now + Math.max(0, ms), res }); }),
    async run(p) {
      let done = false, err; p.then(() => { done = true; }, (e) => { done = true; err = e; });
      for (let guard = 0; !done; guard++) {
        await flush(); if (done) break;
        if (guard > 5_000_000) throw new Error('fake clock: runaway');
        timers.sort((a, b) => a.at - b.at); const nx = timers.shift();
        if (!nx) { await flush(); if (!done) throw new Error('fake clock: deadlock (nothing pending)'); break; }
        now = Math.max(now, nx.at); nx.res();
      }
      if (err) throw err; return p;
    },
    advance(ms) { now += ms; },
  };
}
