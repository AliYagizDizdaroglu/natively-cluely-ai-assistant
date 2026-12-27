// Deepgram-backup lab probe. Real Deepgram (through a local TCP relay) + real 4 Live, the app's classes, wired as main.ts.
// No sound, no window. Output holds ids, counts, times and word hashes only.
// usage: ELECTRON_RUN_AS_NODE=1 NODE_PATH=<MAIN>/node_modules electron probe.cjs <calib|faults|noise|connect> <commit>
const fs = require('fs'), path = require('path'), http = require('http'), tls = require('tls'), crypto = require('crypto');
const RUN = process.argv[2];
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const GOLD = MAIN + '/.claude/worktrees/whole-turn/.claude/wt-n5/electron/test/golden';
const HERE = __dirname;
const COMMIT = process.argv[3];
const OUT = path.join(HERE, 'out-' + COMMIT);
const env = Object.fromEntries(fs.readFileSync(MAIN + '/.env', 'utf8').split(/\r?\n/).map(l => /^\s*(?:export )?(DEEPGRAM_API_KEY|GEMINI_API_KEY)\s*=\s*(.*?)\s*$/.exec(l)).filter(Boolean).map(m => [m[1], m[2].replace(/^["']|["']$/g, '')]));
if (!env.DEEPGRAM_API_KEY || !env.GEMINI_API_KEY) { process.stdout.write('key name missing\n'); process.exit(2); }
const scrub = s => Object.values(env).reduce((a, k) => a.split(k).join('***'), String(s));

// ---- console: the app classes print transcript text; only listed line shapes pass, the rest is dropped
const logFile = fs.createWriteStream(path.join(OUT, `run-${RUN}.log`));
let T0 = Date.now();
const out = (...a) => { const l = `${((Date.now() - T0) / 1000).toFixed(2)} ${scrub(a.join(' '))}`; logFile.write(l + '\n'); process.stdout.write(l + '\n'); };
const SAFE = /^\[(DeepgramStreaming\] (Connect|Connected|Closed|socket #|silent socket|handshake|Refused|Reconnecting|Max reconnect|Stale|Flushed|Sample rate|Stopped|Initialization|Send error)|Router\]|SttBackup\] takeover)/;
for (const k of ['log', 'warn', 'error', 'info', 'debug']) console[k] = (...a) => {
  if (typeof a[0] !== 'string') return;
  let m;
  if ((m = /^\[DeepgramStreaming\] transcript flags is_final=(\w+) speech_final=(\w+) from_finalize=(\w+)$/.exec(a[0]))) ev('flags', { final: m[1] === 'true', fin: m[3] === 'true' });
  else if (a[0].startsWith('[DeepgramStreaming] finalize sent')) ev('finalize');
  else if (SAFE.test(a[0])) out(a[0]);
};
process.on('uncaughtException', e => { out('UNCAUGHT', e && e.message); process.exit(3); });
process.on('unhandledRejection', e => { out('UNHANDLED', e && e.message); });

// ---- relay in front of Deepgram: a transparent TCP pipe after the upgrade
const relay = { next: null /* 'hang' | 'refuse' for the next upgrade */, socks: [], upgrades: 0 };
const srv = http.createServer();
srv.on('upgrade', (req, client, head) => {
  relay.upgrades++;
  const mode = relay.next; relay.next = null;
  client.on('error', () => {});
  if (mode === 'hang') { ev('relay', { what: 'hang' }); return; }
  if (mode === 'refuse') { ev('relay', { what: 'refuse' }); client.end('HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\nConnection: close\r\n\r\n'); return; }
  const up = tls.connect({ host: 'api.deepgram.com', port: 443, servername: 'api.deepgram.com' });
  const s = { client, up, muted: false };
  relay.socks.push(s);
  const end = () => { client.destroy(); up.destroy(); relay.socks = relay.socks.filter(x => x !== s); };
  up.on('error', e => { out('[relay] upstream error', e.code || ''); end(); });
  up.on('secureConnect', () => {
    let h = `GET ${req.url} HTTP/1.1\r\n`;
    for (let i = 0; i < req.rawHeaders.length; i += 2) h += `${req.rawHeaders[i]}: ${req.rawHeaders[i].toLowerCase() === 'host' ? 'api.deepgram.com' : req.rawHeaders[i + 1]}\r\n`;
    up.write(h + '\r\n'); if (head.length) up.write(head);
    client.pipe(up);
  });
  up.on('data', d => { if (!s.muted) client.write(d); });
  up.on('close', end); client.on('close', end);
});

// ---- events
const events = [];
function ev(k, o = {}) { events.push({ t: Date.now() - T0, k, ...o }); }
const toks = t => String(t).toLowerCase().replace(/[’]/g, "'").replace(/'/g, '').match(/[\p{L}\p{N}]+/gu) || [];
const hw = t => toks(t).map(w => [crypto.createHash('sha1').update(w).digest('hex').slice(0, 8), w.length]);

// ---- audio
const wav = fs.readFileSync(GOLD + '/stress60.wav').subarray(44);
const BPS = 48000; // 24 kHz int16
let STRESS;
function offsets() {
  let t = 0; const m = new Map();
  for (const q of STRESS) {
    const f = fs.readFileSync(`${GOLD}/stress60-tts-local/${q.id}.wav`); const i = f.indexOf('data', 12, 'ascii');
    const bytes = f.readUInt32LE(i + 4);
    const gapBytes = Math.round(q.gapMs / 1000 * BPS);
    m.set(q.id, { q, at: t, bytes, gapBytes });
    t += bytes + gapBytes;
  }
  return m;
}
function to48k(b) { // linear x2
  const n = b.length >> 1, o = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) { const a = b.readInt16LE(i * 2), c = i + 1 < n ? b.readInt16LE(i * 2 + 2) : a; o.writeInt16LE(a, i * 4); o.writeInt16LE((a + c) >> 1, i * 4 + 2); }
  return o;
}
// The native system-audio suppressor (silence_suppression.rs, for_system_audio): RMS gate, 600 ms hangover, 1 zero frame per 100 ms.
function suppressor() {
  let active = false, lastSpeech = 0, lastKeep = 0, ema = 10, thr = 30;
  return (frame, now) => {
    let sum = 0, c = 0; for (let i = 0; i < frame.length; i += 8) { const s = frame.readInt16LE(i); sum += s * s; c++; }
    const rms = Math.sqrt(sum / c);
    if (rms >= thr) { active = true; lastSpeech = now; return frame; }
    if (active) { if (now - lastSpeech > 600) active = false; else return frame; }
    ema = ema * 0.98 + rms * 0.02; thr = Math.max(ema * 3, 10);
    if (now - lastKeep >= 100) { lastKeep = now; return Buffer.alloc(frame.length); }
    return null;
  };
}

// ---- plans: [id, gap seconds after the clip, fault]
const PLAN = {
  calib: [['B01', 12], ['B02', 12], ...['D01','D02','D03','D04','D05','D06','D07','D08','D09','D10'].map(id => [id, null]), ['D11', 8]],
  faults: [
    ['B01', 10],
    ['B05', 14, 'cut'], ['B03', 20],
    ['B06', 16, 'mute'], ['B04', 20],
    ['C05', 14, 'cut'], ['C07', 20],
    ['C13', 16, 'mute'], ['C10', 20],
    ['B08', 5, 'hang'], ['B09', 16], ['B10', 18],
    ['B12', 14, 'refuse'], ['B13', 14], ['B14', 30], ['B15', 14], ['B16', 12],
  ],
};
// ordinary connect (stop + start, as restartStream does) this many ms before the clip starts
PLAN.connect = [['B01', 14, 0], ['B02', 14, 1000], ['D07', 14, 0], ['B05', 14, 1000], ['B06', 14, 0], ['B12', 14, 2000], ['C07', 14, 0], ['B08', 14, 1000], ['B03', 14, 0], ['D05', 14, 2000]];
let rng = 12345; const rand = () => ((rng = (rng * 1103515245 + 12345) % 2147483648) / 2147483648);
function synth(seconds, fill) { const o = Buffer.alloc(seconds * BPS); for (let i = 0; i < o.length / 2; i++) o.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(fill(i / 24000, i)))), i * 2); return o; }
const noise = db => () => (rand() * 2 - 1) * 32768 * Math.pow(10, db / 20) * Math.sqrt(3);
function buildAudio() {
  const parts = [Buffer.alloc(2 * BPS)], clips = [], faults = [];
  let len = parts[0].length;
  const push = b => { parts.push(b); len += b.length; };
  if (RUN === 'noise') {
    const sec = (id, b, o = {}) => { clips.push({ id, start: len / BPS * 1000, dur: b.length / BPS * 1000, words: [], sentences: [], ...o }); push(b); };
    const burst = (ms, body, rest = 5) => Buffer.concat([synth(ms / 1000, body), Buffer.alloc(rest * BPS)]);
    sec('quiet', Buffer.alloc(20 * BPS));
    sec('noise-55', synth(20, noise(-55)));
    sec('noise-40', synth(20, noise(-40)));
    // short sounds, 4 of each length: a click (flat broadband burst) and a cough (low-passed noise, fast attack, decay)
    for (let r = 0; r < 4; r++) for (const ms of [60, 100, 150, 200, 300]) {
      sec(`click-${ms}-${r}`, burst(ms, () => (rand() * 2 - 1) * 12000), { type: 'click', ms });
      let y = 0;
      sec(`cough-${ms}-${r}`, burst(ms, t => { y = 0.7 * y + 0.3 * (rand() * 2 - 1); return y * 28000 * Math.min(1, t / 0.01) * Math.exp(-2 * t / (ms / 1000)); }), { type: 'cough', ms });
    }
    // music: chords (three sine partials), short stabs and one long passage
    const chord = f => t => 4000 * (Math.sin(2 * Math.PI * f * t) + Math.sin(2 * Math.PI * f * 1.25 * t) + Math.sin(2 * Math.PI * f * 1.5 * t));
    for (const [r, ms] of [150, 300, 1000, 150, 300, 1000, 150, 300, 1000].entries()) sec(`music-${ms}-${r}`, burst(ms, chord(220 + 40 * r)), { type: 'music', ms });
    sec('music-long', Buffer.concat([...Array(40).keys()].map(k => synth(0.6, chord([220, 262, 294, 330][k % 4])))), { type: 'music-long', ms: 24000 });
    push(Buffer.alloc(8 * BPS));
    for (const [r, ms] of [1000, 3000, 1000, 3000].entries()) sec(`hiss-${ms}-${r}`, burst(ms, noise(-25), 6), { type: 'noise-burst', ms });
    push(Buffer.alloc(2 * BPS));
  } else {
    const off = offsets();
    for (const [id, gap, third] of PLAN[RUN]) {
      const fault = RUN === 'connect' ? null : third;
      const o = off.get(id);
      const gapBytes = gap === null ? o.gapBytes : Math.round(gap * BPS);
      const real = Math.min(gapBytes, o.gapBytes); // the harness's own audio after the clip (noise in section C)
      const start = len / BPS * 1000, dur = o.bytes / BPS * 1000;
      const sentences = o.q.q.split(/(?<=[.?!])\s+/).map(hw).filter(s => s.length);
      clips.push({ id, start, dur, words: hw(o.q.q), sentences, fault: fault || null, connectBefore: RUN === 'connect' ? third : null });
      if (fault) faults.push({ id, kind: fault, at: start + dur * 0.45 });
      push(wav.subarray(o.at, o.at + o.bytes + real));
      if (gapBytes > real) push(Buffer.alloc(gapBytes - real));
    }
  }
  return { pcm: to48k(Buffer.concat(parts)), clips, faults };
}

(async () => {
  STRESS = (await import('file:///' + encodeURI(GOLD + '/stress60.questions.mjs'))).STRESS60;
  const sdk = require('@deepgram/sdk');
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const url = `ws://127.0.0.1:${srv.address().port}`;
  const orig = sdk.createClient;
  require.cache[require.resolve('@deepgram/sdk')].exports = { ...sdk, createClient: k => orig(k, { global: { websocket: { options: { url } } } }) };
  const app = require(path.join(HERE, `app-${COMMIT}.bundle.cjs`));
  const { pcm, clips, faults } = buildAudio();
  out(`run=${RUN} audio_s=${(pcm.length / 96000).toFixed(0)} clips=${clips.length} faults=${faults.length}`);

  // ---- wiring as main.ts createSTTProvider / onInterviewerAudio / startRouterSession
  const stt = new app.DeepgramStreamingSTT(env.DEEPGRAM_API_KEY);
  stt.setRecognitionLanguage('english-us');
  stt.setSampleRate(48000); stt.setAudioChannelCount(1);
  const fromDg = new WeakSet();
  const onTranscript = seg => { if (seg.isFinal && seg.text.trim()) ev('delivered', { src: fromDg.has(seg) ? 'dg' : 'live', w: hw(seg.text) }); };
  let liveUp = false;
  const backup = new app.SttBackup({
    now: Date.now,
    setTimer: (fn, ms) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); },
    deliver: seg => onTranscript(seg),
    onTakeover: x => { ev('takeover', x); console.log(`[SttBackup] takeover reason=${x.reason} dg_words=${x.dgWords} live_words=${x.liveWords} added_words=${x.addedWords}`); },
    onStatus: s => { ev('status', { state: s ? s.state : 'connected', note: s ? s.note : '' }); out(`status ${s ? s.state + ' / ' + s.note : 'clear'}`); },
  });
  backup.attach(stt);
  stt.on('socket', s => ev('socket', { open: s.open }));
  stt.on('silent', () => ev('silent'));
  stt.on('alive', () => ev('alive'));
  stt.on('reconnecting', () => ev('reconnecting'));
  stt.on('error', e => { ev('error', { refused: !!e.refused }); out('stt error event refused=' + !!e.refused); });
  stt.on('transcript', s => {
    if (s.text.trim()) ev('dg', { final: s.isFinal, n: toks(s.text).length });
    fromDg.add(s);
    if (s.isFinal && s.text.trim()) ev('raw', { w: hw(s.text) });
    if (s.isFinal && backup.final(s)) { ev('held', { w: hw(s.text) }); return; }
    onTranscript(s);
  });
  const router = new app.LiveRouterSession({ getApiKey: () => env.GEMINI_API_KEY, getContext: () => '', model: app.ROUTER4_MODEL, log: l => console.log(l) });
  router.on('state', e => { liveUp = e.up; ev('live', { up: e.up }); out('router up=' + e.up); backup.liveUp(e.up); });
  router.on('heard', e => { ev('heard', { w: hw(e.text) }); backup.heard(e.text); });
  router.on('turn', t => ev('turn', { hard: t.text === 'hard', done: t.completed }));
  router.on('failed', () => ev('live-failed'));
  stt.start();
  await router.start();
  for (let i = 0; i < 100 && !(liveUp && stt.isOpen); i++) await new Promise(r => setTimeout(r, 100));
  if (!(liveUp && stt.isOpen)) { out(`not up live=${liveUp} dg=${stt.isOpen}`); router.stop(); stt.stop(); process.exit(4); }

  const vad = app.createEnergyVad({ sampleRate: 48000 });
  const sup = suppressor();
  const FR = 1920, frames = Math.floor(pcm.length / FR);
  T0 = Date.now(); events.length = 0;
  ev('live', { up: true }); ev('socket', { open: true });
  let i = 0, fi = 0;
  const restarts = clips.filter(c => c.connectBefore !== null && c.connectBefore !== undefined).map(c => ({ id: c.id, at: c.start - c.connectBefore, before: c.connectBefore }));
  let ri = 0;
  await new Promise(done => {
    const iv = setInterval(() => {
      const now = Date.now() - T0;
      while (i < frames && (i + 1) * 20 <= now) {
        const chunk = sup(pcm.subarray(i * FR, (i + 1) * FR), i * 20); i++;
        if (!chunk) continue;
        stt.write(chunk);
        const u = vad.push(chunk, Date.now());
        if (u.changed) { ev('voice', { on: u.speaking, at: u.at - T0 }); stt.notifyVoice(u.speaking); backup.voice(u.speaking, u.at); }
        router.write(chunk, 48000);
      }
      while (fi < faults.length && now >= faults[fi].at) {
        const f = faults[fi++];
        ev('fault', { id: f.id, kind: f.kind, speaking: vad.speaking() });
        out(`FAULT ${f.kind} id=${f.id} voice=${vad.speaking()} sockets=${relay.socks.length}`);
        if (f.kind === 'mute') { for (const s of relay.socks) s.muted = true; continue; }
        if (f.kind === 'hang' || f.kind === 'refuse') relay.next = f.kind;
        for (const s of [...relay.socks]) { s.client.destroy(); s.up.destroy(); }
      }
      while (ri < restarts.length && now >= restarts[ri].at) {
        const r = restarts[ri++];
        ev('connect', { id: r.id, before: r.before }); out(`CONNECT id=${r.id} before_ms=${r.before}`);
        stt.stop(); stt.start();
      }
      if (i >= frames) { clearInterval(iv); done(); }
    }, 5);
  });
  await new Promise(r => setTimeout(r, 4000));
  fs.writeFileSync(path.join(OUT, `events-${RUN}.json`), JSON.stringify({ run: RUN, clips, events, upgrades: relay.upgrades }));
  backup.reset(); router.stop(); router.removeAllListeners(); stt.stop();
  out('done upgrades=' + relay.upgrades);
  setTimeout(() => process.exit(0), 1500);
})();
