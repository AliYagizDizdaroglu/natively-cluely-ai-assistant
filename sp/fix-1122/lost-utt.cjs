// node lost-utt.cjs <run folder name> -> empty-after-partial Deepgram finals (metrics.mjs logic), each mapped to the item playing
// (playedAt .. playedAt+clipSecs+8 s); prints id, seconds into the clip, partial word count, resolved y/n. No texts.
const fs = require('fs');
const R = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/' + process.argv[2];
const dbg = fs.readFileSync(R + '/natively_debug.log', 'utf8'), tl = JSON.parse(fs.readFileSync(R + '/interview60.timeline.json', 'utf8'));
const ts = (s) => Date.parse(s);
const finals = [...dbg.matchAll(/^(\S+) \[LOG\] \[DeepgramStreaming\] Transcript event — isFinal=true, text="([^"]*)"/gm)].map((m) => ({ at: ts(m[1]), text: m[2] }));
const partials = [...dbg.matchAll(/^(\S+) \[LOG\] \[DeepgramStreaming\] Transcript event — isFinal=false, text="([^"]+)"/gm)].map((m) => ({ at: ts(m[1]), text: m[2] }));
const eap = finals.filter((f) => !f.text).map((f) => {
  const lp = partials.filter((p) => p.at < f.at && f.at - p.at < 12000).pop(), lf = finals.filter((g) => g.at < f.at && g.text).pop();
  return lp && (!lf || lp.at > lf.at) ? { at: f.at, text: lp.text } : null; }).filter(Boolean);
const nw = (s) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length > 2);
const res = (l) => { const w = nw(l.text), p = w.slice(0, 3).join(' '), later = finals.filter((g) => g.text && g.at > l.at && g.at - l.at <= 5000);
  return !!(later.find((g) => p && nw(g.text).join(' ').includes(p)) || later.find((g) => { const t = nw(g.text).join(' '); return w.filter((x) => t.includes(x)).length >= Math.min(3, w.length); })); };
const items = tl.items.map((x) => ({ id: x.id, a: ts(x.playedAt), b: ts(x.playedAt) + (x.clipSecs + 8) * 1000 }));
console.log('finals', finals.length, 'empty', finals.filter((f) => !f.text).length, 'emptyAfterPartial', eap.length);
for (const l of eap) { const r = res(l); const i = items.find((x) => l.at >= x.a && l.at <= x.b);
  if (!r || process.argv.includes('--all')) console.log(r ? 'resolved' : 'LOST', i ? i.id : 'between-items', i ? `+${((l.at - i.a) / 1000).toFixed(1)}s` : '', 'partialWords', l.text.split(/\s+/).length); }
