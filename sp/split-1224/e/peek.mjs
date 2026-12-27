// hand check of the replay: Deepgram message times, voice stops and what the turn machine sent. Lengths and times only.
import { man } from './common.mjs'; import { replayAll } from './replay.mjs'; const app = replayAll();
for (const id of process.argv.slice(2)) { const m = man.find((x) => x.id === id), a = app[id]; if (!a) continue; const L = a.it.lead;
  console.log(id, 'pauses', JSON.stringify(m.pauses), 'end', m.end, '\n  finals', a.it.ev.filter((e) => e.k === 'tr' && e.isFinal && e.text).map((e) => `@${e.t - L}(${e.text.split(/\s+/).length}w ends ${/[?]$/.test(e.text) ? '?' : /[.]$/.test(e.text) ? '.' : /,$/.test(e.text) ? ',' : '-'})`).join(' '),
    '| finalize', a.it.ev.filter((e) => e.k === 'finalize').map((e) => e.t - L).join(' '), '\n  sends', a.all.map((s) => `${s.kind}@${s.t}(${s.text.split(/\s+/).length}w)`).join(' ') || 'none'); }
