// fix-1126 read-only: for each "lost utterance" (metrics.mjs rule: empty final after a worded partial, no final carrying its words within 5 s)
// in recent runs, report counts only: partial word count, whether a later final (5-30 s) carries its words, the gap to that final, and
// whether a Deepgram reconnect happened within 3 s. No transcript text printed.
import fs from 'fs';
const D = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
const runs = fs.readdirSync(D).filter((r) => /2026-11-(2[1-5])/.test(r));
const ts = (s) => Date.parse(s);
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length > 2);
for (const r of runs) {
    const f = `${D}/${r}/natively_debug.log`; if (!fs.existsSync(f)) continue;
    const dbg = fs.readFileSync(f, 'utf8');
    const finals = [...dbg.matchAll(/^(\S+) \[LOG\] \[DeepgramStreaming\] Transcript event — isFinal=true, text="([^"]*)"/gm)].map((m) => ({ at: ts(m[1]), text: m[2] }));
    const partials = [...dbg.matchAll(/^(\S+) \[LOG\] \[DeepgramStreaming\] Transcript event — isFinal=false, text="([^"]+)"/gm)].map((m) => ({ at: ts(m[1]), text: m[2] }));
    const recon = [...dbg.matchAll(/^(\S+) \[LOG\] \[DeepgramStreaming\] (Reconnecting in|Closed)/gm)].map((m) => ts(m[1]));
    const lost = finals.filter((x) => !x.text).map((x) => {
        const lp = partials.filter((p) => p.at < x.at && x.at - p.at < 12000).pop();
        const lf = finals.filter((g) => g.at < x.at && g.text).pop();
        return lp && (!lf || lp.at > lf.at) ? { at: x.at, text: lp.text } : null;
    }).filter(Boolean);
    const carries = (l, g) => { const w = norm(l.text), t = norm(g.text).join(' '); const p = w.slice(0, 3).join(' '); return (p && t.includes(p)) || w.filter((x) => t.includes(x)).length >= Math.min(3, w.length); };
    const rows = [];
    for (const l of lost) {
        if (finals.some((g) => g.text && g.at > l.at && g.at - l.at <= 5000 && carries(l, g))) continue;   // resolved (metrics rule)
        const later = finals.find((g) => g.text && g.at > l.at && g.at - l.at <= 30000 && carries(l, g));
        rows.push({ words: norm(l.text).length, laterS: later ? +((later.at - l.at) / 1000).toFixed(1) : null, reconnect3s: recon.some((t) => Math.abs(t - l.at) <= 3000) });
    }
    if (rows.length) console.log(r, JSON.stringify(rows));
}
