// Per app run (split at "[Router] ear model=" after a gap > 10 min) in verbal-diag.log: router turn lines, Live-first turns,
// shown=live turns, ear failovers, and the q_src split. Shows whether the Live ear produced anything in each run (counts only).
const fs = require('fs');
const L = fs.readFileSync('C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/verbal-diag.log', 'utf8').split('\n');
const ts = (l) => { const m = /^\[(\d{4}-\d\d-\d\dT[\d:.]+Z)\]/.exec(l); return m ? Date.parse(m[1]) : null; };
const runs = []; let cur = null, last = 0;
for (const l of L) {
    const t = ts(l); if (t === null) continue;
    if (t < Date.parse('2026-10-27T00:00:00Z')) { last = t; continue; }
    if (!cur || t - last > 10 * 60 * 1000) { cur = { start: new Date(t).toISOString(), end: null, turns: 0, liveFirst: 0, shownLive: 0, failover: 0, qsrc: {}, earModels: new Set() }; runs.push(cur); }
    last = t; cur.end = new Date(t).toISOString();
    const em = /\[Router\] ear model=(\S+)/.exec(l); if (em) cur.earModels.add(em[1]);
    if (/\[Router\] turn=/.test(l)) { cur.turns++; if (/live_first_ms=\d/.test(l)) cur.liveFirst++; if (/shown=live/.test(l)) cur.shownLive++; const q = /q_src=(\S+)/.exec(l); if (q) cur.qsrc[q[1]] = (cur.qsrc[q[1]] ?? 0) + 1; }
    if (/ear failover/.test(l)) cur.failover++;
}
for (const r of runs) console.log(r.start.slice(0, 16), '->', r.end.slice(11, 16), 'turns', r.turns, 'liveFirst', r.liveFirst, 'shownLive', r.shownLive, 'failover', r.failover, 'q_src', JSON.stringify(r.qsrc), 'ear', [...r.earModels].map((m) => m.replace('gemini-', '')).join(','));
