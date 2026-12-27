// node ../live4-router/launch/run-with-main-env.mjs run.mjs <arm A|B|C> <tag> <id,id,...>
// One gemini-4-live session at a time, real-time 100 ms chunks, fresh session every 5 items (closed before the next opens). No sound, no GPU.
// Saves raw/<arm>-<tag>.json after every item (items already there are skipped). Prints ids, call names, status/relation and times only.
import fs from 'node:fs'; import os from 'node:os'; import { createRequire } from 'node:module';
import { PROMPT_B } from './prompt-b.mjs';
os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
const [ARM, TAG, IDS] = process.argv.slice(2), key = process.env.GEMINI_API_KEY?.trim().replace(/^["']|["']$/g, ''); if (!key) throw new Error('no key in env');
const safe = (t) => String(t).split(key).join('KEY').slice(0, 300);
const req = createRequire('C:/Users/sotka/natively-wt/live4-router/package.json'), { ROUTER4_INSTRUCTION } = req('./dist-electron/electron/audio/routerInstruction.js'); if (!ROUTER4_INSTRUCTION) throw new Error('no ROUTER4_INSTRUCTION');
// arm A = night-1224/e4/e4.mjs arm b, copied verbatim
const Q = '- question: the question as asked, cleaned up. When it depends on what the interviewer said just before it (a scenario, numbers, constraints, an earlier question), include that too, so the question stands on its own; otherwise one clear sentence.\n- category: "coding_heavy" if answering well requires writing code, an algorithm or data structure, complexity analysis, or detailed system design; otherwise "behavioral" for experience, situational or personal questions; otherwise "verbal_technical".';
const BASE = ROUTER4_INSTRUCTION + `\n\nBoth tools also take two fields. Fill them for both show_answer and hand_off:\n${Q}\n\nYou are also the only one who spots the questions. If what you heard is not a question or a task for the candidate (a greeting, thanks, a remark, an instruction about the call, or a set-up sentence with the question still to come), call not_a_question instead of the other two.`;
const st = (p, r) => ({ type: 'OBJECT', properties: p, required: r }), qp = { question: { type: 'STRING' }, category: { type: 'STRING', enum: ['behavioral', 'verbal_technical', 'coding_heavy'] } };
const extra = ARM === 'A' ? {} : { status: { type: 'STRING', enum: ['finished', 'unfinished'] }, relation: { type: 'STRING', enum: ['new', 'continues'] } }, ex = Object.keys(extra);
const tools = [{ functionDeclarations: [
  { name: 'show_answer', description: 'Shows the text on the screen. The only way to reply.', parameters: st({ ...extra, ...qp, text: { type: 'STRING' } }, [...ex, 'question', 'category', 'text']) },
  { name: 'hand_off', description: 'Gives the question to the expert. Use it for every question that is not easy.', parameters: st({ ...extra, ...qp }, [...ex, 'question', 'category']) },
  { name: 'not_a_question', description: 'Use it when what you heard is not a question or a task for the candidate.', ...(ex.length ? { parameters: st(extra, ex) } : {}) }] }];
const SIL = ARM === 'C' ? 1500 : 800;
const SETUP = { model: 'models/gemini-4-live', generationConfig: { responseModalities: ['AUDIO'] }, systemInstruction: { parts: [{ text: ARM === 'A' ? BASE : BASE + PROMPT_B }] }, inputAudioTranscription: {}, outputAudioTranscription: {}, contextWindowCompression: { slidingWindow: {} }, tools, realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: SIL } } };
fs.mkdirSync('raw', { recursive: true });
const OUT = `raw/${ARM}-${TAG}.json`, rec = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT)) : { arm: ARM, silence: SIL, items: [], sessions: [] };
const save = () => fs.writeFileSync(OUT, JSON.stringify(rec));
const man = JSON.parse(fs.readFileSync('clips/manifest.json'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pcm = (f) => { const b = fs.readFileSync(f); let o = 12; while (b.toString('ascii', o, o + 4) !== 'data') o += 8 + b.readUInt32LE(o + 4); const n = Math.min(b.readUInt32LE(o + 4), b.length - o - 8); if (b.readUInt32LE(24) !== 24000) throw new Error('rate ' + f); return new Int16Array(new Uint8Array(b.subarray(o + 8, o + 8 + n - (n % 2))).buffer); };
let sink = null, quota = false, sid = 0;
function open() {
  const me = { id: ++sid, ready: false, dead: false, bye: false };
  const ws = me.ws = new WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${key}`);
  me.closed = new Promise((res) => { ws.onclose = (e) => { me.dead = true; rec.sessions.push({ id: me.id, code: e.code, bye: me.bye, x: safe(e.reason) }); if (/quota|RESOURCE_EXHAUSTED|429/i.test(String(e.reason))) quota = true; res(); }; });
  ws.onopen = () => ws.send(JSON.stringify({ setup: SETUP })); ws.onerror = () => { me.dead = true; };
  ws.onmessage = async (e) => { let m; try { m = JSON.parse(typeof e.data === 'string' ? e.data : await e.data.text()); } catch { return; }
    if (m.setupComplete) me.ready = true; if (!sink) return;
    if (m.goAway) sink('goAway'); if (m.voiceActivity) sink('va', { x: JSON.stringify(m.voiceActivity).slice(0, 200) });
    for (const f of m.toolCall?.functionCalls ?? []) sink('tool', { name: f.name, args: f.args ?? {} }); if (m.toolCallCancellation) sink('cancel');
    const s = m.serverContent; if (!s) return; if (s.inputTranscription?.text) sink('f', { x: s.inputTranscription.text }); if (s.outputTranscription?.text) sink('spoke', { x: s.outputTranscription.text }); if (s.interrupted) sink('interrupted'); };
  return me;
}
async function ready() { const me = open(); for (let i = 0; i < 300 && !me.ready && !me.dead; i++) await sleep(50); if (!me.ready) { me.bye = true; try { me.ws.close(); } catch {} await Promise.race([me.closed, sleep(5000)]); throw new Error(quota ? 'QUOTA' : 'no setup ' + JSON.stringify(rec.sessions.at(-1))); } return me; }
async function bye(me) { if (!me) return; me.bye = true; try { me.ws.close(); } catch {} await Promise.race([me.closed, sleep(5000)]); }
let seed = 7, pk = 0; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
async function play(me, id) {
  const m = man.find((x) => x.id === id), file = m ? `clips/${id}.wav` : `../night-1223/clips/${id}.wav`, clip = pcm(file), LEAD = 1000, TAIL = 8000;
  const a = new Int16Array((LEAD + TAIL) * 24 + clip.length); a.set(clip, LEAD * 24);
  if (m?.noise) for (let k = 0; k < a.length; k++) if (k < LEAD * 24 || k >= LEAD * 24 + clip.length) { pk = 0.95 * pk + (rnd() * 2 - 1); a[k] = Math.round(pk * 430); }
  const ev = [], t0 = Date.now(); sink = (k, x) => ev.push({ t: Date.now() - t0 - LEAD, k, s: me.id, ...x });
  let late = 0;
  for (let i = 0, p = 0; p < a.length; i++, p += 2400) {
    const b = Buffer.alloc(3200); for (let j = 0; j < 1600; j++) b.writeInt16LE(a[p + Math.floor(j * 1.5)] ?? 0, j * 2);
    if (me.dead || me.ws.readyState !== 1) return { id, ev, dead: true };
    me.ws.send(JSON.stringify({ realtimeInput: { audio: { data: b.toString('base64'), mimeType: 'audio/pcm;rate=16000' } } }));
    const d = t0 + (i + 1) * 100 - Date.now(); late = Math.max(late, -d); if (d > 0) await sleep(d);
  }
  sink = null; return { id, ev, late, len: Math.round(clip.length / 24), sil: SIL };
}
const todo = IDS.split(',').filter((id) => !rec.items.some((x) => x.id === id));
let me = null, n = 0, retried = new Set();
try {
  for (let i = 0; i < todo.length; i++) {
    if (!me || n >= 5 || me.dead) { await bye(me); if (quota) throw new Error('QUOTA'); me = await ready(); n = 0; }
    const r = await play(me, todo[i]); n++;
    if (quota) throw new Error('QUOTA');
    if (r.dead) { if (retried.has(r.id)) throw new Error('session died twice on ' + r.id); retried.add(r.id); console.log(r.id, 'session died, retrying once', JSON.stringify(rec.sessions.at(-1))); me = null; i--; continue; }
    rec.items.push({ ...r, n, retried: retried.has(r.id) }); save();
    console.log(r.id, 'len', r.len, 'late', r.late, '|', r.ev.filter((e) => e.k === 'tool').map((e) => `${e.name}@${e.t}${e.args.status ? ':' + e.args.status + '/' + e.args.relation : ''}`).join(' ') || 'no call', r.ev.some((e) => e.k === 'spoke') ? 'SPOKE' : '');
  }
} catch (e) { console.log('STOP', safe(e.message)); save(); await bye(me); process.exit(quota ? 3 : 1); }
await bye(me); save(); console.log('done', OUT, 'items', rec.items.length, 'odd closes', JSON.stringify(rec.sessions.filter((s) => !s.bye))); process.exit(0);
