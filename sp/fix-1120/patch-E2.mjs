import fs from 'node:fs';
const f = process.argv[2];
let s = fs.readFileSync(f, 'utf8');
const crlf = s.includes('\r\n'); if (crlf) s = s.replace(/\r\n/g, '\n');
const rep = (a, b) => { if (s.split(a).length !== 2) throw new Error('anchor not unique: ' + a.slice(0, 40)); s = s.replace(a, () => b); };
rep(`    // one that never starts (dropped/merged) takes no full and does not cut its predecessor's window.
`, `    // one that never starts (dropped; a merged turn still logs its start later) takes no full and does
    // not cut its predecessor's window. Membership is by LOG POSITION (several lines can share one
    // millisecond); the 60 s cap counts from the effective start.
`);
rep(`    const starts = [`, `    const droppeds = [...debugLog.matchAll(/^(\\S+) \\[LOG\\] \\[Main\\] answer queue: dropped turn=(\\d+)/gm)].map((m) => ({ idx: m.index, turn: m[2] }));
    const starts = [`);
rep(`        d.effStart = d.at; d.bounds = true;`, `        d.effStart = d.at; d.effIdx = d.idx; d.bounds = true;`);
rep(`        const st = starts.find((x) => x.idx > w.idx && x.turn === w.turn);
        if (st) d.effStart = st.at; else { d.effStart = null; d.bounds = false; }`, `        const dropIdx = droppeds.find((x) => x.idx > w.idx && x.turn === w.turn)?.idx ?? Infinity;
        const st = starts.find((x) => x.idx > w.idx && x.idx < dropIdx && x.turn === w.turn);
        if (st) { d.effStart = st.at; d.effIdx = st.idx; } else { d.effStart = null; d.bounds = false; }`);
rep(`.map((m) => ({ at: Date.parse(m[1]), text: JSON.parse(m[2]) }));`, `.map((m) => ({ idx: m.index, at: Date.parse(m[1]), text: JSON.parse(m[2]) }));`);
rep(`        const end = Math.min(nextBound?.effStart ?? Infinity, d.at + 60_000);
        const full = d.effStart == null ? null : fulls.find((f) => f.at >= d.effStart && f.at < end) ?? null;`, `        const endIdx = nextBound?.effIdx ?? Infinity;
        const full = d.effStart == null ? null : fulls.find((f) => f.idx > d.effIdx && f.idx < endIdx && f.at < d.effStart + 60_000) ?? null;`);
if (crlf) s = s.replace(/\n/g, '\r\n');
fs.writeFileSync(f, s);
