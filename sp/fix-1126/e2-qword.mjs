// Count-only: for the one-word unresolved partials in recent runs, is the word a question word? Prints booleans, no text.
import fs from 'fs';
const D = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
const QW = new Set(['why', 'how', 'what', 'which', 'when', 'where', 'who', 'really', 'example']);
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length > 2);
const ts = (s) => Date.parse(s);
for (const r of fs.readdirSync(D).filter((x) => /2026-11-2[1-5]/.test(x))) {
  const f = `${D}/${r}/natively_debug.log`; if (!fs.existsSync(f)) continue; const dbg = fs.readFileSync(f, 'utf8');
  const finals = [...dbg.matchAll(/^(\S+) \[LOG\] \[DeepgramStreaming\] Transcript event — isFinal=true, text="([^"]*)"/gm)].map((m) => ({ at: ts(m[1]), text: m[2] }));
  const partials = [...dbg.matchAll(/^(\S+) \[LOG\] \[DeepgramStreaming\] Transcript event — isFinal=false, text="([^"]+)"/gm)].map((m) => ({ at: ts(m[1]), text: m[2] }));
  const out = [];
  for (const x of finals.filter((y) => !y.text)) {
    const lp = partials.filter((p) => p.at < x.at && x.at - p.at < 12000).pop(); const lf = finals.filter((g) => g.at < x.at && g.text).pop();
    if (!lp || (lf && lp.at <= lf.at)) continue; const w = norm(lp.text); if (w.length !== 1) continue;
    const resolved = finals.some((g) => g.text && g.at > x.at && g.at - x.at <= 5000 && norm(g.text).includes(w[0])); if (resolved) continue;
    out.push(QW.has(w[0]));
  }
  if (out.length) console.log(r, 'questionWord:', out.join(','));
}
