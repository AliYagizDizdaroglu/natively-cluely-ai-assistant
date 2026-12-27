// node ../../../live4-router/launch/run-with-main-env.mjs run.mjs <lines|lines-b> <label> [--only id,id] [--max N] [--slot S]
// DESIGN-v2.md 6A: the lab lines through the app's own LiveRouterSession V2 (bundled from llama-b), one unbroken session in real time.
// Writes raw/<label>.jsonl (a meta row, one row per line, an end row). Prints ids, kinds, times only: never line, question or answer text.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = 'C:/Users/sotka/natively-wt/llama-b', req = createRequire(`${APP}/package.json`);
const argv = process.argv.slice(2), opt = (n) => { const i = argv.indexOf(n); return i < 0 ? undefined : argv[i + 1]; };
const [SET, LABEL] = argv; if (!['lines', 'lines-b'].includes(SET) || !LABEL) throw new Error('usage: run.mjs <lines|lines-b> <label> [--only id,id] [--max N] [--slot S]');
const key = process.env.GEMINI_API_KEY?.trim().replace(/^["']|["']$/g, ''); if (!key) throw new Error('no key in env: use run-with-main-env.mjs');
const safe = (t) => String(t).split(key).join('KEY').slice(0, 300);
const OUT = path.join(HERE, 'raw', `${LABEL}.jsonl`); if (fs.existsSync(OUT)) throw new Error(`${OUT} exists: use a new label`);
os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);

await req('esbuild').build({ stdin: { contents: "export * from './electron/audio/LiveRouterSession'; export * from './electron/audio/energyVad';", resolveDir: APP, loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile: path.join(HERE, 'build', 'app.cjs'), external: ['electron', '@google/genai'], logLevel: 'error' });
const { LiveRouterSession, ROUTER4_MODEL, createEnergyVad } = createRequire(import.meta.url)('./build/app.cjs');
const { GoogleGenAI } = req('@google/genai');

// order: seeded shuffle inside each kind, then the kinds spread evenly over the run
const mod = await import(pathToFileURL(path.join(HERE, `${SET}.mjs`))), LINES = mod.default;
let seed = 1224; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const order = [];
for (const k of [...new Set(LINES.map((l) => l.kind))]) {
  const a = LINES.filter((l) => l.kind === k);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  a.forEach((l, i) => order.push({ l, key: (i + rnd()) / a.length }));
}
let todo = order.sort((a, b) => a.key - b.key).map((x) => x.l);
if (opt('--only')) { const ids = opt('--only').split(','); const miss = ids.filter((i) => !todo.some((l) => l.id === i)); if (miss.length) throw new Error('unknown ids ' + miss); todo = todo.filter((l) => ids.includes(l.id)); }
if (opt('--max')) todo = todo.slice(0, Number(opt('--max')));
const SLOT = Number(opt('--slot') ?? 26) * 1000; // per utterance; DESIGN 6A: ~152 utterances in ~65 min

// wav (16 kHz mono int16) and, for two-part lines, where the second part starts (the silent run nearest to the written pause; levels from LINES-report.md)
function load(l) {
  const b = fs.readFileSync(path.join(HERE, 'wav', `${l.id}.wav`)); let o = 12; while (b.toString('ascii', o, o + 4) !== 'data') o += 8 + b.readUInt32LE(o + 4);
  if (b.readUInt32LE(24) !== 16000 || b.readUInt16LE(22) !== 1) throw new Error('not 16k mono: ' + l.id);
  const pcm = b.subarray(o + 8, o + 8 + b.readUInt32LE(o + 4));
  let p2 = null; const want = l.parts.length > 1 ? l.parts[0].pauseAfterMs : 0;
  if (want) {
    const runs = []; let z = 0, heard = false;
    for (let i = 0; i * 320 + 320 <= pcm.length; i++) { let s = 0; for (let k = 0; k < 160; k++) s += pcm.readInt16LE(i * 320 + k * 2) ** 2;
      if (Math.sqrt(s / 160) > (l.noise ? 1500 : 150)) { if (heard && z >= 50) runs.push({ len: z * 10, end: i * 10 }); heard = true; z = 0; } else z++; }
    const best = runs.sort((a, c) => Math.abs(a.len - want) - Math.abs(c.len - want))[0];
    if (!best || Math.abs(best.len - want) > 600) throw new Error('second part not found: ' + l.id);
    p2 = best.end;
  }
  return { pcm, ms: Math.round(pcm.length / 32), p2 };
}
const audio = new Map(todo.map((l) => [l.id, load(l)]));

const T0 = Date.now(), at = () => Date.now() - T0;
let row = null, pending = { calls: [], advice: [], ev: [], vad: [], text: [] }, quota = false, connects = [], lastError = '';
const push = (k, x) => pending[k].push(x);
const ev = (k, x = {}) => push('ev', { t: at(), k, ...x });
const write = (o) => fs.appendFileSync(OUT, JSON.stringify(o) + '\n');
fs.mkdirSync(path.dirname(OUT), { recursive: true });
write({ type: 'meta', label: LABEL, set: SET, at: new Date(T0).toISOString(), ids: todo.map((l) => l.id), slotMs: SLOT, total: LINES.length });

const connectFn = async ({ apiKey, model, config, callbacks }) => new GoogleGenAI({ apiKey, apiVersion: 'v1beta' }).live.connect({ model, config, callbacks: { ...callbacks,
  onmessage: (m) => { // the call's own words, for reading later; never printed
    for (const f of m?.toolCall?.functionCalls ?? []) push('text', { t: at(), id: f.id ?? null, name: f.name, args: f.args ?? {} });
    if (m?.goAway) ev('goAway'); callbacks.onmessage(m); } } });
const log = (line) => {
  const s = safe(line); ev('log', { x: s });
  if (/session connect/.test(s)) connects.push(Date.now());
  if (/quota=yes/.test(s)) quota = true;
  if (/session close .*stale=no|rotate failed|ws error/.test(s)) { lastError = s; console.log(s); }
};
const session = new LiveRouterSession({ getApiKey: () => key, getContext: () => '', model: ROUTER4_MODEL, connectFn, log,
  spot: { logAdvice: (a) => push('advice', { t: at(), gen: a.gen, id: a.id, status: a.status, relation: a.relation }) } });
session.on('spot', (e) => push('calls', { t: e.at - T0, gen: e.gen, id: e.id, kind: e.kind, type: e.type, easy: e.easy }));
session.on('spotVoid', (e) => ev('void', { gen: e.gen, id: e.id }));
session.on('session', (e) => ev('session', { gen: e.gen, why: e.why }));
session.on('turn', (e) => { ev('turn', { seq: e.seq, hard: e.text === 'hard' }); push('text', { t: at(), turn: e.seq, x: e.text }); });
session.on('failed', (e) => ev('failed', { x: safe(e.reason) }));

// real-time feed: every tick writes all audio that is due as one chunk, silence unless a line is playing
const vad = createEnergyVad({ sampleRate: 16000 });
let playing = null, sent = 0, feedT0 = Date.now();
const feed = () => {
  const due = Math.floor((Date.now() - feedT0) / 20) * 320; if (due <= sent) return;
  const chunk = Buffer.alloc((due - sent) * 2);
  if (playing) { const from = (sent - playing.from) * 2; if (from < playing.pcm.length) playing.pcm.copy(chunk, 0, from, Math.min(playing.pcm.length, from + chunk.length)); }
  sent = due; session.write(chunk, 16000, 1);
  const u = vad.push(chunk, Date.now()); if (u.changed) push('vad', { t: u.at - T0, on: u.speaking });
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const flush = (extra) => { write({ ...extra, ...pending }); pending = { calls: [], advice: [], ev: [], vad: [], text: [] }; };
const lastHour = () => connects.filter((t) => Date.now() - t < 3600_000).length;
const stop = (why) => { clearInterval(timer); session.stop(); flush({ type: 'end', why, t: at(), sessionsLastHour: lastHour(), sessions: connects.length, error: why === 'done' ? '' : lastError });
  console.log('END', why, 'sessions opened', connects.length, 'last hour', lastHour(), why === 'done' ? '' : lastError); process.exit(why === 'done' ? 0 : why === 'quota' ? 3 : 1); };
process.on('SIGINT', () => stop('interrupted'));

await session.start();
const timer = setInterval(feed, 10);
for (let i = 0; i < 300 && !session.isUp() && !quota; i++) await sleep(50);
if (!session.isUp()) stop(quota ? 'quota' : 'no-setup');
console.log('UP', at(), 'ms; lines', todo.length, 'about', Math.round(todo.reduce((n, l) => n + l.parts.length, 0) * SLOT / 60000), 'min');
await sleep(3000);

// the app's refresh rule (DESIGN 1, "a deaf session is reopened"): 2 turns in a row of 4+ words with no call; pause 2 min, doubled while reopens bring no call
let deaf = 0, pause = 120_000, notBefore = 0, n = 0;
for (const l of todo) {
  const a = audio.get(l.id), start = at(), slot = Math.max(SLOT * l.parts.length, a.ms + 8000), cutAt = l.cutMid ? Math.round(a.ms / 2) : null;
  playing = { pcm: a.pcm, from: sent };
  if (cutAt) { await sleep(cutAt); ev('cut'); session.drillDrop(); }
  await sleep(start + slot - at());
  playing = null;
  const calls = pending.calls.filter((c) => c.t >= start).length;
  if (calls) { deaf = 0; pause = 120_000; notBefore = 0; }
  else if (l.parts.map((p) => p.text).join(' ').split(/\s+/).length >= 4) deaf++;
  if (deaf >= 2 && at() >= notBefore) { ev('refresh'); session.refresh('silent'); deaf = 0; notBefore = at() + pause; pause *= 2; }
  console.log(++n, l.id, l.kind, l.noise ? 'noise' : 'clean', 'calls', pending.calls.filter((c) => c.t >= start).map((c) => `${c.kind}${c.easy === undefined ? '' : c.easy ? '(easy)' : '(hard)'}@${c.t - start}`).join(' ') || '-', 'wav', a.ms, cutAt ? 'CUT@' + cutAt : '');
  flush({ type: 'line', id: l.id, kind: l.kind, noise: l.noise, voice: l.voice, nParts: l.parts.length, start, wavMs: a.ms, p2: a.p2, cutAt });
  if (quota) stop('quota');
}
stop('done');
