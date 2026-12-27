// lv-1205 Live runner (PREREG.frozen.md sections 3 and 5). Adapted by COPY from l20c/run.mjs (the l20c session / wait / retry logic) and live40/run.mjs
// (chains, mock mode); originals untouched. gemini-3.8-live BARE (no thinkingConfig), AUDIO out, answer text = outputAudioTranscription, hears each clip in real
// time (16 kHz PCM, 60 ms chunks), ONE Live session per chain (parent + its follow-ups in roster order), the system instruction built exactly as l20c:
// captured `system` + the CONTEXT..USER QUESTION slice of the captured `user` + l20c's LIVE MODE block, from the chain's `systemFrom` item of ITS run's prompts.json.
// Wait / end rules (l20c constants): 6 s quiet after a turn of >= 25 words or a system-error message, 30 s after shorter turns, 60 s no output = no answer, cap 150 s.
// A chain whose session closes abnormally (code != 1000) before every played item has a generationComplete after its question ended is replayed ONCE, whole, in a
// new session; the failed attempt's events stay in the file relabelled `<id>~a1` and only the retry's answers count (extract.mjs).
//   node run.mjs --rep 1          real run: health-probe gate first (retry +1 h, +2 h), then all chains; reads the key in-process (name only is printed)
//   node run.mjs --rep 2          refuses if rep 1 triggered the early stop (runs/status.json)
//   node run.mjs --mock --rep 1 [--only L01,H03] [--mock-fail C] [--mock-fail-twice C] [--mock-apology-every N] [--mock-silent-every N] [--name lv-mock-r1]
//                                 no network, no key, no .env: a fake session on a virtual clock (lib/mock-session.mjs), real items and clips
// Stop file: if `lv-1205/STOP` exists between chains the run saves what it has, marks the rep `budget-stop` and exits 5 (the controller writes it when weekly usage > 92%).
// The events file carries the answers' text (runs/<name>.json); the console never prints question or answer text. Every saved string is scrubbed of the key.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { MAIN, HERE, SP, sha12 } from './lib/paths.mjs';
import { gateWithRetries } from './lib/gate-core.mjs';
import { extractRunFile, reliabilityLine } from './lib/extract-io.mjs';
import { earlyStopFires } from './lib/tally-core.mjs';

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const flag = (k) => process.argv.includes(k);
const MOCK = flag('--mock');
const REP = arg('--rep');
if (!['1', '2'].includes(REP)) { console.log('usage: --rep 1|2 [--mock ...]'); process.exit(2); }
const NAME = arg('--name') ?? (MOCK ? `lv-mock-r${REP}` : `lv-r${REP}`);
const ONLY = arg('--only')?.split(',');
const GAP_MS = Number(arg('--gap-ms') ?? 10000);         // pause between a chain's answer window and its follow-up (live40's 10 s; PREREG names none)
const CHAIN_PAUSE_MS = Number(arg('--chain-pause-ms') ?? 1500);
const MODEL = process.env.LV_MODEL ?? (() => { throw new Error('LV_MODEL unset'); })();
const ANSWER_WORDS = 25, QUIET_AFTER_ANSWER_MS = 6000, QUIET_AFTER_SHORT_MS = 30000, NO_OUTPUT_MS = 60000, CAP_MS = 150000;
const CHUNK = 1920; // 60 ms of 16 kHz mono s16le
const STATUS = `${HERE}/runs/status-${NAME}.json`;
fs.mkdirSync(`${HERE}/runs`, { recursive: true });
const readStatus = () => (fs.existsSync(STATUS) ? JSON.parse(fs.readFileSync(STATUS, 'utf8')) : {});
const setStatus = (k, v) => fs.writeFileSync(STATUS, JSON.stringify({ ...readStatus(), [k]: v }, null, 1));

const { chains: ALL_CHAINS, items: ITEMS } = JSON.parse(fs.readFileSync(`${HERE}/items.json`, 'utf8'));
const MANIFEST = JSON.parse(fs.readFileSync(`${HERE}/clips/manifest.json`, 'utf8')).clips;
const ITEM = Object.fromEntries(ITEMS.map((i) => [i.id, i]));
// A no-audio item cannot be played: it leaves its chain (and every arm); the chain still plays its other items.
const CHAINS0 = (ONLY ? ONLY.map((c) => { const x = ALL_CHAINS.find((y) => y.chain === c); if (!x) { console.log(`--only ${c}: no such chain`); process.exit(2); } return x; }) : ALL_CHAINS)
  .map((c) => ({ ...c, items: c.items.filter((id) => !ITEM[id].noAudio), scored: c.scored.filter((id) => !ITEM[id].noAudio) })).filter((c) => c.scored.length);

// ---- status gates ----
const st0 = readStatus();
if (REP === '2' && st0.r2 === 'early-stop') { console.log('rep 2 is NOT run: rep 1 triggered the early stop (nothing is graded; verdict NOT ACCEPTABLE (reliability))'); process.exit(6); }
if (REP === '2' && !MOCK && st0.r1 !== 'complete') { console.log(`rep 2 refused: rep 1 state is ${st0.r1 ?? 'absent'}`); process.exit(6); }

let apiKey = '', GoogleGenAI = null, mock = null;
if (MOCK) {
  mock = await import(`file:///${HERE}/lib/mock-session.mjs`);
  if (arg('--mock-apology-every')) mock.MOCK.APOLOGY_EVERY = Number(arg('--mock-apology-every'));
  if (arg('--mock-silent-every')) mock.MOCK.SILENT_EVERY = Number(arg('--mock-silent-every'));
}

// ---- system instruction (l20c) ----
const LIVE_MODE = `[LIVE MODE]
You are listening to a live job interview through the interviewer's microphone. The speaker is the INTERVIEWER; the candidate is described in the context below.
When the interviewer finishes a question, reply with exactly what the candidate should say next, following every rule above (spoken, first person, the answer's structure and length rules).
Output ONLY the answer itself: no greeting, no acknowledgement, no "let me think", no narration of your reasoning.
Wait until the interviewer has finished the whole question before answering. If what you heard is not a question for the candidate, output nothing.
[END LIVE MODE]`;
const PROMPTS = {};
function systemFor(chain) {
  const P = (PROMPTS[chain.run] ??= JSON.parse(fs.readFileSync(`${MAIN}/electron/test/golden/interview60.runs/${chain.run}/interview60.prompts.json`, 'utf8')));
  const p = P[chain.systemFrom];
  if (!p?.system || !p?.user) throw new Error(`${chain.systemFrom}: no captured prompt`);
  const a = p.user.indexOf('CONTEXT:'), b = p.user.indexOf('USER QUESTION:');
  if (a < 0 || b < a) throw new Error(`${chain.systemFrom}: CONTEXT / USER QUESTION markers not found in the captured prompt`);
  return `${p.system}\n\n${p.user.slice(a, b).trim()}\n\n${LIVE_MODE}`;
}
const SYS0 = Object.fromEntries(CHAINS0.map((c) => [c.chain, systemFor(c)]));   // fail before any network call
// LV_GROUP=N (2026-12-18, gemini-live-1 free tier 20 requests/day): N consecutive chains of the SAME captured run share one session, under the first chain's
// system instruction; the next chain's first clip follows GAP_MS of silence, like a follow-up. A retry replays the whole group.
const GROUP = Number(process.env.LV_GROUP ?? 1), GROUP_ITEMS = Number(process.env.LV_GROUP_ITEMS ?? 1e9);   // LV_GROUP_ITEMS caps a session so it ends before Google closes it (~10 min)
const CHAINS = [];
for (const c of CHAINS0) {
  const g = CHAINS.at(-1);
  if (GROUP > 1 && g && g.run === c.run && g.parts.length < GROUP && g.items.length + c.items.length <= GROUP_ITEMS) { g.items.push(...c.items); g.scored.push(...c.scored); g.parts.push(c.chain); }
  else CHAINS.push({ ...c, chain: GROUP > 1 ? `G${String(CHAINS.length + 1).padStart(2, '0')}` : c.chain, items: [...c.items], scored: [...c.scored], parts: [c.chain], sys: SYS0[c.chain] });
}
if (process.env.LV_PRINT_GROUPS) { for (const c of CHAINS) console.log(c.chain, c.run, c.parts.length, c.items.length); console.log('sessions', CHAINS.length); process.exit(0); }
const SYSTEMS = Object.fromEntries(CHAINS.map((c) => [c.chain, c.sys]));

function clipPcm16k(id) {
  const wav = fs.readFileSync(MANIFEST[id].path);
  const rate = wav.readUInt32LE(24), ch = wav.readUInt16LE(22), bits = wav.readUInt16LE(34);
  if (bits !== 16) throw new Error(`${id}: ${bits}-bit`);
  let off = 12, dataOff = -1, dataLen = 0;
  while (off < wav.length - 8) { const idc = wav.toString('ascii', off, off + 4); const len = wav.readUInt32LE(off + 4); if (idc === 'data') { dataOff = off + 8; dataLen = len; break; } off += 8 + len; }
  if (dataOff < 0) throw new Error(`${id}: no data chunk`);
  const n = Math.floor(Math.min(dataLen, wav.length - dataOff) / 2);
  const src = new Int16Array(n);
  for (let i = 0; i < n; i++) src[i] = wav.readInt16LE(dataOff + 2 * i);
  const frames = Math.floor(src.length / ch), f = rate / 16000;   // nearest-sample decimation, as l20c
  const out = new Int16Array(Math.floor(frames / f));
  for (let i = 0; i < out.length; i++) out[i] = src[Math.floor(i * f) * ch];
  return Buffer.from(out.buffer, out.byteOffset, out.byteLength);
}
// Fail before any network call if a clip is missing or its hash drifted from the manifest.
const CLIPS = {};
for (const c of CHAINS) for (const id of c.items) {
  const m = MANIFEST[id];
  if (!m?.path || !fs.existsSync(m.path)) throw new Error(`${id}: clip missing`);
  if (sha12(fs.readFileSync(m.path)) !== m.sha12) throw new Error(`${id}: clip changed since prep`);
  CLIPS[id] = clipPcm16k(id);
}
if (MOCK) {   // the fake endpoint must out-wait the longest pause INSIDE any real clip
  let maxRun = 0;
  for (const pcm of Object.values(CLIPS)) {
    let last = pcm.length; while (last >= 2 && pcm[last - 2] === 0 && pcm[last - 1] === 0) last -= 2;   // drop the digital-silence tail
    let run = 0;
    for (let off = 0; off + CHUNK <= last; off += CHUNK) { const z = !pcm.subarray(off, off + CHUNK).some((b) => b !== 0); run = z ? run + 1 : 0; if (run > maxRun) maxRun = run; }
  }
  mock.MOCK.ZERO_RUN = Math.max(mock.MOCK.ZERO_RUN, maxRun + 2);
  console.log(`mock: longest all-zero pause inside a clip ${maxRun} chunks, endpoint ZERO_RUN ${mock.MOCK.ZERO_RUN}`);
}

// ---- real-mode gate and key ----
if (!MOCK) {
  const probe = async () => {
    const r = spawnSync(process.execPath, [`${HERE}/health-probe4.mjs`], { encoding: 'utf8', maxBuffer: 64 << 20, timeout: 30 * 60e3 });
    const m = /wrote (.+\.json)\s*$/m.exec(r.stdout ?? '');
    if (!m) { console.log(`health probe produced no result file (exit ${r.status})`); return { results: [] }; }
    return JSON.parse(fs.readFileSync(m[1].trim(), 'utf8'));
  };
  // LV_SKIP_GATE=1 (2026-12-17, medium thinking): the probe counts a holding line as no answer; the run's own extractor waits for the real one.
  const g = process.env.LV_SKIP_GATE === '1' ? (console.log('health gate SKIPPED (LV_SKIP_GATE=1)'), { state: 'pass' }) : await gateWithRetries({ runProbe: probe, sleep: (ms) => new Promise((r) => setTimeout(r, ms)), log: (m) => console.log(m) });
  if (g.state !== 'pass') { setStatus(`r${REP}`, 'not-run-service'); console.log(`health gate failed three times: rep ${REP} NOT RUN (service)`); process.exit(4); }
  GoogleGenAI = createRequire(`${MAIN}/package.json`)('@google/genai').GoogleGenAI;
  const env = fs.readFileSync(`${MAIN}/.env`, 'utf8');
  apiKey = env.match(/^GEMINI_API_KEY=(.+)$/m)?.[1].trim().replace(/^["']|["']$/g, '');
  if (!apiKey) { console.log('GEMINI_API_KEY absent'); process.exit(2); }
}
const scrub = (s) => (apiKey ? String(s).split(apiKey).join('[key]') : String(s));

// ---- clock and event log ----
const now = () => (MOCK ? mock.vclock.t : Date.now());
const sleep = MOCK ? mock.vsleep : (ms) => new Promise((r) => setTimeout(r, ms));
const T0 = now(), T0_ISO = new Date().toISOString();
const rel = () => now() - T0;
const events = [];
let current = { id: null, clipEndMs: null };
const QUIET = new Set(['audio', 'outputTx', 'inputTx', 'text', 'thought']);   // never printed
const ev = (kind, data = {}, text) => {
  const e = { t: rel(), item: current.id, sinceClipEnd: current.clipEndMs == null ? null : rel() - current.clipEndMs, kind, ...data };
  if (text != null) { e.text = scrub(text); e.chars = String(text).length; }
  events.push(e);
  if (!QUIET.has(kind)) console.log(`+${(e.t / 1000).toFixed(2)}s [${e.item ?? '-'}${e.sinceClipEnd == null ? '' : ` ${(e.sinceClipEnd / 1000).toFixed(2)}s after end`}] ${kind} ${scrub(JSON.stringify(data)).slice(0, 160)}`);
};
const words = (s) => s.trim().split(/\s+/).filter(Boolean).length;
const sessions = [];
const outFile = `${HERE}/runs/${NAME}.json`;
const save = () => fs.writeFileSync(outFile, JSON.stringify({ model: MODEL, level: process.env.LV_THINK ?? 'none', rep: Number(REP), dry: MOCK, name: NAME, t0Iso: T0_ISO, systemSha12: Object.fromEntries(Object.entries(SYSTEMS).map(([k, v]) => [k, sha12(v)])),
  chains: CHAINS.map(({ chain, items, scored, parts }) => ({ chain, items, scored, parts })), gapMs: GAP_MS, answerWords: ANSWER_WORDS, quietAfterAnswerMs: QUIET_AFTER_ANSWER_MS, quietAfterShortMs: QUIET_AFTER_SHORT_MS, noOutputMs: NO_OUTPUT_MS, capMs: CAP_MS, sessions, events }, null, 1));
process.on('SIGINT', () => { try { save(); } catch { /* noop */ } process.exit(130); });

const ai = MOCK ? null : new GoogleGenAI({ apiKey, apiVersion: 'v1beta' });
const silence = Buffer.alloc(CHUNK).toString('base64');

async function runChain(chain, attempt) {
  const ids = chain.items;
  const st = { closed: null, setup: false, turnOpen: false, turnText: '', lastTurn: null, lastEventAt: 0 };
  const generated = new Set(), played = new Set();
  current = { id: null, clipEndMs: null };
  const callbacks = {
    onopen: () => ev('open', { chain: chain.chain, attempt }),
    onmessage: (msg) => {
      const sc = msg.serverContent;
      if (msg.setupComplete) { st.setup = true; ev('setupComplete'); }
      if (sc?.inputTranscription?.text) ev('inputTx', {}, sc.inputTranscription.text);
      if (sc?.outputTranscription?.text) { ev('outputTx', {}, sc.outputTranscription.text); st.turnOpen = true; st.turnText += sc.outputTranscription.text; st.lastEventAt = rel(); }
      for (const p of sc?.modelTurn?.parts ?? []) {
        if (p.thought) ev('thought', { chars: String(p.text ?? '').length });
        else if (p.text) ev('text', { chars: p.text.length });
        else if (p.inlineData) ev('audio', { bytes: p.inlineData.data?.length ?? 0 });
      }
      if (sc?.turnComplete || sc?.interrupted) {
        ev(sc.turnComplete ? 'turnComplete' : 'interrupted');
        if (st.turnOpen && current.clipEndMs != null) st.lastTurn = { words: words(st.turnText), error: /system error/i.test(st.turnText) };
        st.turnOpen = false; st.turnText = ''; st.lastEventAt = rel();
      }
      if (sc?.generationComplete) { ev('generationComplete'); if (current.clipEndMs != null) generated.add(current.id); }
      if (msg.usageMetadata) ev('usage', { prompt: msg.usageMetadata.promptTokenCount, response: msg.usageMetadata.responseTokenCount, thoughts: msg.usageMetadata.thoughtsTokenCount, total: msg.usageMetadata.totalTokenCount });
      if (msg.goAway) ev('goAway', msg.goAway);
      if (msg.toolCall) ev('toolCall');
    },
    onerror: (e) => ev('error', { message: scrub(e?.message ?? e) }),
    onclose: (e) => { st.closed = { code: e?.code, reason: scrub(e?.reason ?? '') }; ev('close', st.closed); },
  };
  let session;
  try {
    const failNow = (arg('--mock-fail') === chain.chain && attempt === 1) || (arg('--mock-fail-twice') === chain.chain);
    session = MOCK
      ? mock.mockConnect(callbacks, failNow ? { failAfterChunks: 40 } : {})
      : await ai.live.connect({
        model: MODEL,
        config: { ...(process.env.LV_THINK ? { thinkingConfig: { thinkingLevel: process.env.LV_THINK } } : {}), responseModalities: ['AUDIO'], systemInstruction: { parts: [{ text: SYSTEMS[chain.chain] }] }, inputAudioTranscription: {}, outputAudioTranscription: {}, contextWindowCompression: { slidingWindow: {} } },
        callbacks,
      });
  } catch (e) { ev('connectError', { message: scrub(e?.message ?? e) }); return { closed: 'connect failed', abnormal: true, complete: false }; }
  for (let w = 0; w < 10000 && !st.setup && !st.closed; w += 50) await sleep(50);
  // A session that never set up is an abnormal close before any item played: it takes the one retry too.
  if (!st.setup) { ev('setupTimeout'); try { session.close(); } catch { /* noop */ } return { closed: st.closed ?? 'no setupComplete in 10 s', abnormal: true, complete: false }; }
  for (let n = 0; n < ids.length; n++) {
    const id = ids[n];
    if (st.closed) break;
    const pcm = CLIPS[id];
    if (n > 0) {   // the follow-up comes GAP_MS after the previous answer window ended; silence keeps streaming, as the room would
      const gapFrom = rel();
      ev('gapStart', { gapMs: GAP_MS, after: ids[n - 1] });
      while (!st.closed && rel() - gapFrom < GAP_MS) { session.sendRealtimeInput({ audio: { data: silence, mimeType: 'audio/pcm;rate=16000' } }); await sleep(60); }
      if (st.closed) break;
    }
    current = { id, clipEndMs: null };
    st.lastTurn = null;
    ev('clipStart', { seconds: +(pcm.length / 32000).toFixed(1), attempt });
    for (let off = 0; off < pcm.length && !st.closed; off += CHUNK) {
      session.sendRealtimeInput({ audio: { data: pcm.subarray(off, off + CHUNK).toString('base64'), mimeType: 'audio/pcm;rate=16000' } });
      await sleep(60);
    }
    if (st.closed) break;   // the question was cut short: this item did not happen
    current.clipEndMs = rel();
    played.add(id);
    ev('clipEnd');
    const waitFrom = rel();
    let reason = 'closed';
    while (!st.closed) {
      session.sendRealtimeInput({ audio: { data: silence, mimeType: 'audio/pcm;rate=16000' } });
      await sleep(60);
      const waited = rel() - waitFrom, quiet = rel() - Math.max(st.lastEventAt, waitFrom);
      if (waited >= CAP_MS) { ev('cap'); reason = 'cap'; break; }
      if (st.turnOpen) continue;
      if (!st.lastTurn) { if (waited >= NO_OUTPUT_MS) { ev('noOutput'); reason = 'noOutput'; break; } continue; }
      const answerLike = st.lastTurn.words >= ANSWER_WORDS || st.lastTurn.error;
      if (quiet >= (answerLike ? QUIET_AFTER_ANSWER_MS : QUIET_AFTER_SHORT_MS)) { reason = answerLike ? 'quietAfterAnswer' : 'quietAfterShort'; break; }
    }
    ev('itemDone', { waitedMs: rel() - waitFrom, reason });
  }
  try { session.close(); } catch { /* noop */ }
  await sleep(CHAIN_PAUSE_MS);
  const abnormal = st.closed && st.closed.code !== 1000;
  const complete = ids.every((id) => played.has(id) && generated.has(id));
  return { closed: st.closed, abnormal: !!abnormal, complete };
}

let stopped = false;
for (const chain of CHAINS) {
  if (fs.existsSync(`${HERE}/STOP`)) { stopped = true; console.log('STOP file present: budget stop, saving what exists'); break; }
  const startIdx = events.length;
  ev('chainStart', { chain: chain.chain, items: chain.items });
  let r = await runChain(chain, 1);
  sessions.push({ chain: chain.chain, items: chain.items, attempt: 1, ...r });
  if (r.abnormal && !r.complete) {
    for (const e of events.slice(startIdx)) if (chain.items.includes(e.item)) e.item = `${e.item}~a1`;
    current = { id: null, clipEndMs: null };
    ev('retryChain', { chain: chain.chain });
    r = await runChain(chain, 2);
    sessions.push({ chain: chain.chain, items: chain.items, attempt: 2, ...r });
  }
  save();
  console.log(`chain ${chain.chain} done (${chain.items.length} items, attempts ${sessions.filter((s) => s.chain === chain.chain).length})`);
}
save();
console.log(`wrote ${outFile}`);
if (stopped) { setStatus(`r${REP}`, 'budget-stop'); process.exit(5); }

// ---- extract, reliability, early stop ----
const x = await extractRunFile(NAME);
console.log(reliabilityLine(x.reliability));
if (!ONLY) {
  setStatus(`r${REP}`, 'complete');
  if (REP === '1' && earlyStopFires(x.reliability.holes, x.reliability.scored)) {
    setStatus('r2', 'early-stop');
    console.log(`EARLY STOP: ${x.reliability.holes} holes of ${x.reliability.scored} in rep 1 (> 20%): rep 2 is not run, nothing is graded, verdict NOT ACCEPTABLE (reliability)`);
  }
}
console.log(`extracted -> runs/${NAME}.extract.json`);
process.exit(0);
