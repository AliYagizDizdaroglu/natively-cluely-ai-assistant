// q4-1207 stall probe: pure helpers (tested in lib.test.mjs). No I/O here.
export const LLAMA_EXE = 'C:\\Users\\sotka\\natively-models\\llama.cpp\\b13016\\llama-server.exe';
export const GGUF = 'C:\\Users\\sotka\\natively-models\\dl-1206q4\\Qwen4-35B-A3B-UD-IQ2_XS-00001-of-00002.gguf';
export const PORT = 8091;

// Base flags EXACTLY as q4-1206 harness env-real.mjs LLAMA_ARGS.
export const BASE_ARGS = ['-m', GGUF, '-ngl', '99', '-c', '16384', '-fa', 'on', '-b', '2048', '-ub', '1024', '-np', '1', '--cache-ram', '24576', '--jinja', '--port', String(PORT)];

export const VARIANTS = {
  V0: { extra: [], warm: 'sayok' },
  // b13016 has no --no-mmap/--mlock (round 1 exited code 1 on both): they are now -lm / --load-mode (none | mmap | mlock | mmap+mlock | dio)
  // and -lzm / --lazy-mode (on | auto | off; auto = on-demand disk reads for tensors > 4 GiB, i.e. the 10.7 GB per-layer table).
  V1: { extra: ['-lm', 'none'], warm: 'sayok' },
  V2: { extra: ['-lm', 'mmap+mlock'], warm: 'sayok' },
  V3: { extra: [], warm: 'full' },
  V4: { extra: ['-lzm', 'off'], warm: 'sayok' },
};

export function buildArgs(v) {
  if (!VARIANTS[v]) throw new Error(`unknown variant ${v}`);
  return [...BASE_ARGS, ...VARIANTS[v].extra];
}

// Nearest-rank-free linear-interpolation percentile; p in [0,100]. Empty -> null (never 0).
export function percentile(xs, p) {
  const a = xs.filter((x) => Number.isFinite(x)).sort((x, y) => x - y);
  if (!a.length) return null;
  if (a.length === 1) return a[0];
  const r = (p / 100) * (a.length - 1), lo = Math.floor(r), hi = Math.ceil(r);
  return a[lo] + (a[hi] - a[lo]) * (r - lo);
}

// One SSE line of /v1/chat/completions (llama.cpp). Returns {piece, finish, timings, err, done}; same field mapping as clients.mjs.
export function parseSseLine(line) {
  const out = { piece: '', finish: null, timings: null, err: null, done: false };
  if (!line.startsWith('data:')) return out;
  const d = line.slice(5).trim();
  if (d === '[DONE]') { out.done = true; return out; }
  let j; try { j = JSON.parse(d); } catch { out.err = 'bad-json'; return out; }
  if (j.error) { out.err = 'server-error'; return out; }   // error text can echo the prompt: class only
  const ch = j.choices?.[0];
  out.piece = ch?.delta?.content || '';
  if (ch?.finish_reason) out.finish = ch.finish_reason;
  if (j.timings) {
    const t = j.timings;
    out.timings = { promptTokens: t.prompt_n ?? null, promptMs: Math.round(t.prompt_ms ?? 0), cachedTokens: t.cache_n ?? null, evalTokens: t.predicted_n ?? null, evalMs: Math.round(t.predicted_ms ?? 0), tokPerSec: t.predicted_per_second ?? null };
  }
  return out;
}

// Request body exactly as clients.mjs llama client.
export function buildBody({ system, user, maxTokens }) {
  return { stream: true, chat_template_kwargs: { enable_thinking: false, reasoning_effort: 'off' }, temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, min_p: 0, repeat_penalty: 1.0, max_tokens: maxTokens, cache_prompt: true, timings_per_token: false, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] };
}

// Load schedule: round-robin over variants so the Windows file cache state is not confounded with a variant.
export function schedule(variants, rounds) {
  const s = [];
  for (let r = 0; r < rounds; r++) for (const v of variants) s.push({ variant: v, round: r + 1 });
  return s;
}

// Four distinct items per load (1 warm-up item + 3 real), rotating through the id list so no two loads use the same quadruple.
export function pickItems(ids, loadIndex) {
  const n = ids.length, base = (loadIndex * 4) % n;
  return [0, 1, 2, 3].map((k) => ids[(base + k) % n]);
}

// Parse the one-line JSON the PowerShell sampler prints. Throws on a shape it does not know (fail loudly).
export function parseProcSample(text) {
  const j = JSON.parse(text);
  for (const k of ['ws', 'pageFaults', 'sysFreeMB', 'pagesInput']) if (typeof j[k] !== 'number' || !Number.isFinite(j[k])) throw new Error(`proc sample missing ${k}`);
  return j;
}

export function parseSmiNumber(s) { const n = parseFloat(String(s).trim().split(/\r?\n/)[0]); return Number.isFinite(n) ? n : NaN; }
