// Live 1 quota probe (2026-12-22, user OK 12-20). What does the free tier's "20 a day" count: connections, sessions, or turns?
// Phase 1: one MIN-minute interview-like session (live40.wav looped in real time, real app prompt, app config + resumption). Reconnects with the latest
//   handle on goAway/close, plus forced resumed reconnects at 1/4, 1/2, 3/4 of the time. Phase 2: fresh sessions, one short turn each, 15 s apart
//   (free tier: 5 a minute), until a quota refusal or 24. Reading: opens at refusal ~20 = every connection counts; fresh+1 ~20 = resumed ones are free;
//   refusal in phase 1 near turn 20 = turns count; no refusal by 24 fresh = the documented 20 is not enforced on opens.
// Prints counts only; no question or answer text. Usage: LV_MODEL=gemini-live-1 node quota.mjs <minutes> <maxFresh>
import fs from 'node:fs';
import { createRequire } from 'node:module';
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant', G = `${MAIN}/electron/test/golden`;
const { GoogleGenAI } = createRequire(`${MAIN}/package.json`)('@google/genai');
const MODEL = process.env.LV_MODEL ?? 'gemini-live-1', MIN = Number(process.argv[2] ?? 60), MAXF = Number(process.argv[3] ?? 24);
const key = fs.readFileSync(`${MAIN}/.env`, 'utf8').match(/^GEMINI_API_KEY=(.+)$/m)?.[1].trim().replace(/^["']|["']$/g, '');
if (!key) { console.log('GEMINI_API_KEY absent'); process.exit(2); }
const P = JSON.parse(fs.readFileSync(`${G}/interview60.runs/2026-09-20T11-22-43-s50k/interview60.prompts.json`, 'utf8')).S1Q02;
const SYS = `${P.system}\n\n${P.user.slice(P.user.indexOf('CONTEXT:'), P.user.indexOf('USER QUESTION:')).trim()}\n\nYou are listening to a live interview. When the interviewer finishes a question, say in one short sentence what the candidate should answer.`;
const pcm16 = (f) => { const w = fs.readFileSync(f), rate = w.readUInt32LE(24), ch = w.readUInt16LE(22); let o = 12; while (w.toString('ascii', o, o + 4) !== 'data') o += 8 + w.readUInt32LE(o + 4) + (w.readUInt32LE(o + 4) & 1);
  const n = Math.min(w.readUInt32LE(o + 4), w.length - o - 8), s = new Int16Array(new Uint8Array(w.subarray(o + 8, o + 8 + n - (n % 2))).buffer), k = rate / 16000, out = new Int16Array(Math.floor(s.length / ch / k)); for (let i = 0; i < out.length; i++) out[i] = s[Math.floor(i * k) * ch]; return Buffer.from(out.buffer); };
const long = pcm16(`${G}/live40.wav`), short = pcm16(`${G}/live40-tts-local/RE01.wav`), CH = 3200, sil = Buffer.alloc(CH);   // 100 ms
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), T0 = Date.now(), at = () => +((Date.now() - T0) / 60000).toFixed(2);
const ev = [], note = (k, x = {}) => { const e = { min: at(), k, ...x }; ev.push(e); console.log(JSON.stringify(e)); }, isQuota = (s) => /quota|exhaust|429|rate/i.test(String(s));
const ai = new GoogleGenAI({ apiKey: key, apiVersion: 'v1beta' });
let handle = null, turns = 0, opens = 0; const tok = { max: 0, sum: 0 };
async function open(resume) {
  const s = { ready: false, closed: null, goAway: false, turns: 0 };
  try {
    s.ses = await ai.live.connect({ model: MODEL, config: { responseModalities: ['AUDIO'], systemInstruction: { parts: [{ text: SYS }] }, inputAudioTranscription: {}, outputAudioTranscription: {}, contextWindowCompression: { slidingWindow: {} }, sessionResumption: resume && handle ? { handle } : {} },
      callbacks: { onmessage: (m) => { if (m.setupComplete) s.ready = true; if (m.goAway) { s.goAway = true; note('goAway', { left: m.goAway.timeLeft }); } const u = m.sessionResumptionUpdate; if (u?.resumable && u.newHandle) handle = u.newHandle;
          if (m.usageMetadata?.totalTokenCount) { tok.max = Math.max(tok.max, m.usageMetadata.totalTokenCount); tok.sum += m.usageMetadata.totalTokenCount; } if (m.serverContent?.generationComplete) { s.turns++; turns++; } },
        onerror: () => {}, onclose: (e) => { s.closed = { code: e?.code, reason: String(e?.reason ?? '').slice(0, 160) }; } } });
  } catch (e) { s.closed = { code: 'throw', reason: String(e?.message ?? e).slice(0, 160) }; }
  for (let w = 0; w < 15000 && !s.ready && !s.closed; w += 50) await sleep(50);
  if (s.ready) opens++; return s;
}
const send = (s, b) => { try { s.ses.sendRealtimeInput({ audio: { data: b.toString('base64'), mimeType: 'audio/pcm;rate=16000' } }); } catch { /* closing */ } };
const save = (x) => fs.writeFileSync(`quota.${MODEL}.${new Date(T0).toISOString().replace(/[:.]/g, '-')}.json`, JSON.stringify({ model: MODEL, minutes: MIN, ...x, ev }, null, 1));
// phase 1
let s = await open(false), refusedP1 = null, fails = 0; note('open', { kind: 'fresh', ok: s.ready, closed: s.closed });
if (!s.ready) { save({ verdict: 'first open refused' }); process.exit(1); }
const forced = [0.25, 0.5, 0.75].map((f) => f * MIN); let off = 0, next = Date.now(), openedAt = at(), p1 = { natural: 0, forced: 0 };
while (at() < MIN) {
  const why = s.closed ? 'closed' : s.goAway ? 'goAway' : forced.length && at() >= forced[0] ? 'forced' : null;
  if (why) {
    if (why === 'forced') { forced.shift(); p1.forced++; } else p1.natural++;
    note('leave', { why, livedMin: +(at() - openedAt).toFixed(2), turnsSoFar: turns, closed: s.closed }); if (isQuota(s.closed?.reason)) { refusedP1 = { at: at(), turns, opens }; break; }
    try { s.ses.close(); } catch { /* closed */ } s = await open(true); openedAt = at(); note('open', { kind: 'resumed', ok: s.ready, closed: s.closed });
    if (!s.ready) { if (isQuota(s.closed?.reason)) { refusedP1 = { at: at(), turns, opens }; break; } if (++fails > 5) break; await sleep(5000); s.closed ??= { code: 'noready' }; }
    next = Date.now(); continue;
  }
  send(s, long.subarray(off, off + CH)); off += CH; if (off >= long.length) off = 0; next += 100; const d = next - Date.now(); if (d > 0) await sleep(d);
}
try { s.ses.close(); } catch { /* closed */ }
note('phase1', { ...p1, opens, turns, tokMax: tok.max, refusedP1 }); const opensP1 = opens;
// phase 2
let fresh = 0, refused = null; if (!refusedP1) for (let i = 1; i <= MAXF; i++) {
  await sleep(15000); const f = await open(false); if (!f.ready) { refused = { i, ...f.closed }; note('fresh refused', refused); if (isQuota(f.closed?.reason)) break; if (i > 3 && fresh === 0) break; continue; }
  for (let o = 0; o < short.length && !f.closed; o += CH) { send(f, short.subarray(o, o + CH)); await sleep(100); } for (let w = 0; w < 150 && !f.turns && !f.closed; w++) { send(f, sil); await sleep(100); }
  fresh++; note('fresh', { i, turn: f.turns, closed: f.closed }); try { f.ses.close(); } catch { /* closed */ } if (isQuota(f.closed?.reason)) { refused = { i, ...f.closed }; break; }
}
const sum = { opensP1, resumedP1: opensP1 - 1, turnsP1: turns, refusedP1, fresh, refused, opensTotal: opens, tokMax: tok.max };
save({ sum }); console.log('SUMMARY', JSON.stringify(sum)); process.exit(0);
