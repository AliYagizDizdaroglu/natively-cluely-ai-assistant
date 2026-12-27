// router-bench stage 0 (exploration, 2026-12-22; REVIEW findings 1, 7, 9): would a Live model's easy answer be FINISHED (generationComplete) by Q + 10 s,
// where the app cuts it (routerArbiter CAP_MS)? The app's own router system prompt (empty context = the app's logged fallback), app config, one session,
// live40's 20 easy clips, zeros in silence. Q = end of speech in the clip. Known-good = gemini-3.8-live. Prints ids and numbers, never text.
//   node stage0.mjs <model> [nClips]
import fs from 'node:fs';
import { createRequire } from 'node:module';
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant', req = createRequire(`${MAIN}/package.json`), { GoogleGenAI } = req('@google/genai');
const { buildRouterSystem, INSTRUCTION_SHA256, ROUTER_SHAS_OK } = req('C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5/dist-electron/electron/audio/LiveRouterSession.js');
if (!ROUTER_SHAS_OK) throw new Error('router prompt sha mismatch');
const model = process.argv[2], N = Number(process.argv[3] ?? 20), CAP = 10000;
const key = fs.readFileSync(`${MAIN}/.env`, 'utf8').match(/^GEMINI_API_KEY=(.+)$/m)[1].trim().replace(/^["']|["']$/g, '');
const ids = Array.from({ length: N }, (_, i) => `RE${String(i + 1).padStart(2, '0')}`);
const pcm16 = (f) => { const w = fs.readFileSync(f), rate = w.readUInt32LE(24), ch = w.readUInt16LE(22); let o = 12; while (w.toString('ascii', o, o + 4) !== 'data') o += 8 + w.readUInt32LE(o + 4) + (w.readUInt32LE(o + 4) & 1);
  const n = Math.min(w.readUInt32LE(o + 4), w.length - o - 8), s = new Int16Array(new Uint8Array(w.subarray(o + 8, o + 8 + n - (n % 2))).buffer), k = rate / 16000, out = new Int16Array(Math.floor(s.length / ch / k)); for (let i = 0; i < out.length; i++) out[i] = s[Math.floor(i * k) * ch]; return out; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), CH = 1600, sil = Buffer.alloc(CH * 2); // 100 ms
let cur = null, ready = false, closed = null; const now = () => Date.now();
const ses = await new GoogleGenAI({ apiKey: key, apiVersion: 'v1beta' }).live.connect({ model, config: { responseModalities: ['AUDIO'], systemInstruction: { parts: [{ text: buildRouterSystem('') }] }, inputAudioTranscription: {}, outputAudioTranscription: {}, contextWindowCompression: { slidingWindow: {} } },
  callbacks: { onmessage: (m) => { if (m.setupComplete) ready = true; const s = m.serverContent; if (!s || !cur) return; if (s.outputTranscription?.text) { cur.first ??= now(); cur.last = now(); cur.text += s.outputTranscription.text; if (now() <= (cur.q ?? Infinity) + CAP) cur.byCap = cur.text; } if (s.generationComplete) cur.gen ??= now(); if (s.turnComplete) cur.turn = now(); }, onerror: () => {}, onclose: (e) => { closed = { code: e?.code, reason: String(e?.reason ?? '').slice(0, 120) }; } } });
for (let i = 0; i < 200 && !ready && !closed; i++) await sleep(50); if (!ready) { console.log('no setup', JSON.stringify(closed)); process.exit(1); }
let next = now(); const send = async (b) => { if (!closed) ses.sendRealtimeInput({ audio: { data: b.toString('base64'), mimeType: 'audio/pcm;rate=16000' } }); next += 100; const d = next - now(); if (d > 0) await sleep(d); };
const words = (t) => t.trim().split(/\s+/).filter(Boolean).length, rows = [];
for (let i = 0; i < 20; i++) await send(sil);
for (const id of ids) { const a = pcm16(`${MAIN}/electron/test/golden/live40-tts-local/${id}.wav`); let end = a.length; while (end > 0 && Math.abs(a[end - 1]) < 200) end--; const buf = Buffer.from(a.buffer), t0 = next; cur = { id, text: '', byCap: '' };
  for (let o = 0; o < buf.length; o += CH * 2) { const b = buf.subarray(o, o + CH * 2); await send(b.length === CH * 2 ? b : Buffer.concat([b, Buffer.alloc(CH * 2 - b.length)])); if (!cur.q && o / 2 + CH >= end) cur.q = t0 + end / 16; }
  const w0 = now(); while (!closed && now() - w0 < 35000 && !(cur.turn && cur.gen && now() - Math.max(cur.gen, cur.last ?? 0) > 1500) && !(cur.first == null && now() - w0 > 12000)) await send(sil);
  const c = cur, r = (t) => (t == null ? null : Math.round(t - c.q)); rows.push({ id, route: c.text ? (/^\W*hard\W*$/i.test(c.text) ? 'hard' : 'answer') : 'none', words: words(c.text), wordsByCap: words(c.byCap), first: r(c.first), last: r(c.last), gen: r(c.gen), turn: r(c.turn) }); console.log(JSON.stringify(rows.at(-1))); if (closed) break; }
try { ses.close(); } catch { /* closed */ }
const A = rows.filter((x) => x.route === 'answer' && x.words >= 8), q = (v, p) => { const s = v.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.ceil(p * s.length) - 1] : null; };
const sum = { model, sha: INSTRUCTION_SHA256.slice(0, 12), n: rows.length, answers: A.length, hard: rows.filter((x) => x.route === 'hard').length, none: rows.filter((x) => x.route === 'none').length, doneByCap: A.filter((x) => x.gen != null && x.gen <= CAP).length, firstP50: q(A.map((x) => x.first), 0.5), firstP90: q(A.map((x) => x.first), 0.9), genP50: q(A.map((x) => x.gen), 0.5), genP90: q(A.map((x) => x.gen), 0.9), wordsP50: q(A.map((x) => x.words), 0.5), wordsByCapP50: q(A.map((x) => x.wordsByCap), 0.5), closed };
fs.writeFileSync(`stage0.${model}.json`, JSON.stringify({ sum, rows }, null, 1)); console.log('SUMMARY', JSON.stringify(sum)); process.exit(0);
