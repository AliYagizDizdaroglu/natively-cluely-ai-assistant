// node ../live4-router/launch/run-with-main-env.mjs e/dg.mjs <part 0-3>
// One Deepgram socket with the app's own connect options (DeepgramStreamingSTT.ts), 20 ms chunks sent when they would have been captured,
// Finalize at each voice stop as main.ts does. Saves e/dg-<part>.json after every item. Prints ids and counts only.
import fs from 'node:fs'; import os from 'node:os'; import { createRequire } from 'node:module'; import { man, signal, transitions } from './common.mjs';
os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
const key = process.env.DEEPGRAM_API_KEY?.trim().replace(/^["']|["']$/g, ''); if (!key) throw new Error('no key in env');
const safe = (t) => String(t).split(key).join('KEY').slice(0, 300);
const req = createRequire('C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/package.json');
const { createClient, LiveTranscriptionEvents: E } = req('@deepgram/sdk');
const { keytermsFor } = createRequire(import.meta.url)('./deepgramKeyterms.cjs');
const part = +process.argv[2], items = man.filter((m, i) => i % 4 === part), OUT = new URL(`dg-${part}.json`, import.meta.url);
const rec = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT)) : { items: [], closes: [] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let sink = null, live = null, open = false, fatal = null, bye = false;
async function connect() {
  const keyterm = keytermsFor('en'); open = false; bye = false;
  live = createClient(key).listen.live({ model: 'nova-3', language: 'en', smart_format: true, interim_results: true, encoding: 'linear16', sample_rate: 24000, channels: 1, endpointing: 300, utterance_end_ms: 1000, vad_events: true, ...(keyterm ? { keyterm: [...keyterm] } : {}) });
  live.on(E.Error, (e) => { const x = safe(e?.message ?? e); rec.closes.push({ error: x }); if (/401|402|403|429|quota|insufficient|payment/i.test(x)) fatal = x; });
  live.on(E.Close, (e) => { open = false; if (!bye) rec.closes.push({ code: e?.code }); });
  live.on(E.Open, () => { open = true;
    live.on(E.Transcript, (d) => sink?.('tr', { text: d.channel?.alternatives?.[0]?.transcript ?? '', isFinal: !!d.is_final, speechFinal: d.speech_final === true, fromFinalize: d.from_finalize === true }));
    live.on(E.SpeechStarted, () => sink?.('speech-started')); live.on(E.UtteranceEnd, () => sink?.('utterance-end')); });
  for (let i = 0; i < 200 && !open && !fatal; i++) await sleep(50);
  if (!open) throw new Error('no connection ' + (fatal ?? JSON.stringify(rec.closes.at(-1))));
}
try {
  await connect();
  for (const m of items) {
    if (rec.items.some((x) => x.id === m.id)) continue;
    if (!open) await connect();
    const { a, LEAD } = signal(m), stops = transitions(a), ev = [], t0 = Date.now(); sink = (k, x) => ev.push({ t: Date.now() - t0, k, ...x });
    let segment = false, si = 0, late = 0;
    for (let p = 0, i = 0; p < a.length; p += 480, i++) {
      const due = t0 + (i + 1) * 20 - Date.now(); if (due > 0) await sleep(due); else late = Math.max(late, -due);
      live.send(Buffer.from(a.buffer, p * 2, Math.min(960, (a.length - p) * 2)));
      while (si < stops.length && stops[si].seen <= (i + 1) * 20) { const s = stops[si++]; if (s.on) segment = true; else if (segment) { segment = false; live.finalize(); ev.push({ t: Date.now() - t0, k: 'finalize' }); } }
    }
    sink = null;
    if (fatal) throw new Error(fatal);
    rec.items.push({ id: m.id, lead: LEAD, late, ev }); fs.writeFileSync(OUT, JSON.stringify(rec));
    console.log(m.id, 'finals', ev.filter((e) => e.k === 'tr' && e.isFinal && e.text).length, 'late', late);
  }
} catch (e) { console.log('STOP', safe(e.message)); fs.writeFileSync(OUT, JSON.stringify(rec)); process.exit(1); }
bye = true; live.requestClose(); fs.writeFileSync(OUT, JSON.stringify(rec)); console.log('done part', part, 'items', rec.items.length, 'closes', JSON.stringify(rec.closes)); process.exit(0);
