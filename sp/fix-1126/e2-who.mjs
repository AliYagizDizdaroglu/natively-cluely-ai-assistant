// Count-only: for each one-word unresolved partial in recent runs, list the turn/dispatch log lines within 20 s after it,
// with every quoted string masked, so we see which ear produced the dispatched question.
import fs from 'fs';
const D = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length > 2);
const ts = (s) => Date.parse(s);
for (const r of fs.readdirSync(D).filter((x) => /2026-11-2[1-5]/.test(x))) {
  const f = `${D}/${r}/natively_debug.log`; if (!fs.existsSync(f)) continue; const dbg = fs.readFileSync(f, 'utf8'); const lines = dbg.split('\n');
  const finals = [...dbg.matchAll(/^(\S+) \[LOG\] \[DeepgramStreaming\] Transcript event — isFinal=true, text="([^"]*)"/gm)].map((m) => ({ at: ts(m[1]), text: m[2] }));
  const partials = [...dbg.matchAll(/^(\S+) \[LOG\] \[DeepgramStreaming\] Transcript event — isFinal=false, text="([^"]+)"/gm)].map((m) => ({ at: ts(m[1]), text: m[2] }));
  for (const x of finals.filter((y) => !y.text)) {
    const lp = partials.filter((p) => p.at < x.at && x.at - p.at < 12000).pop(); const lf = finals.filter((g) => g.at < x.at && g.text).pop();
    if (!lp || (lf && lp.at <= lf.at)) continue; const w = norm(lp.text); if (w.length !== 1) continue;
    if (finals.some((g) => g.text && g.at > x.at && g.at - x.at <= 5000 && norm(g.text).includes(w[0]))) continue;
    console.log(`\n== ${r} partial at ${new Date(lp.at).toISOString()}`);
    const hits = lines.filter((l) => { const t = ts(l.split(' ')[0]); return t >= lp.at - 1000 && t <= lp.at + 20000 && /dispatch|opened turn|sealed|source=|answeredBy|claim/i.test(l); });
    for (const l of hits.slice(0, 8)) console.log('  ' + l.replace(/"[^"]*"/g, '"…"').replace(/text=.*$/, 'text=…').slice(0, 220));
  }
}
