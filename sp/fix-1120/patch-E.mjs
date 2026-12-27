import fs from 'node:fs';
const f = process.argv[2];
let s = fs.readFileSync(f, 'utf8');
const crlf = s.includes('\r\n'); if (crlf) s = s.replace(/\r\n/g, '\n');
const rep = (a, b) => { if (s.split(a).length !== 2) throw new Error('anchor not unique: ' + a.slice(0, 40)); s = s.replace(a, () => b); };
rep(`.map((m) => ({ at: Date.parse(m[1]), action: m[2],`, `.map((m) => ({ idx: m.index, at: Date.parse(m[1]), action: m[2],`);
rep(`    const dispatches = all.filter((d) => d.action === 'answer');
`, `    const dispatches = all.filter((d) => d.action === 'answer');
    // The answer queue (bundle-2) serializes answers: a dispatch that logs \`answer queue: wait turn=N\`
    // produces its full line only after \`answer queue: start turn=N\`, while the full line of the turn
    // it waited behind may land in between. So a queued dispatch's window opens at its start line, and
    // one that never starts (dropped/merged) takes no full and does not cut its predecessor's window.
    // Logs with no queue lines (every run before bundle-2) get effStart = dispatch time, as before.
    const waits = [...debugLog.matchAll(/^(\\S+) \\[LOG\\] \\[Main\\] answer queue: wait turn=(\\d+) behind=/gm)].map((m) => ({ idx: m.index, turn: m[2] }));
    const starts = [...debugLog.matchAll(/^(\\S+) \\[LOG\\] \\[Main\\] answer queue: start turn=(\\d+) waitedMs=/gm)].map((m) => ({ idx: m.index, at: Date.parse(m[1]), turn: m[2] }));
    for (const d of dispatches) {
        d.effStart = d.at; d.bounds = true;
        const nextAny = all.find((x) => x.idx > d.idx)?.idx ?? Infinity;
        const w = waits.find((x) => x.idx > d.idx && x.idx < nextAny);
        if (!w) continue;
        const st = starts.find((x) => x.idx > w.idx && x.turn === w.turn);
        if (st) d.effStart = st.at; else { d.effStart = null; d.bounds = false; }
    }
`);
rep(`        const end = Math.min(dispatches[i + 1]?.at ?? Infinity, d.at + 60_000);
        const full = fulls.find((f) => f.at >= d.at && f.at < end) ?? null;`, `        const nextBound = dispatches.slice(i + 1).find((x) => x.bounds);
        const end = Math.min(nextBound?.effStart ?? Infinity, d.at + 60_000);
        const full = d.effStart == null ? null : fulls.find((f) => f.at >= d.effStart && f.at < end) ?? null;`);
if (crlf) s = s.replace(/\n/g, '\r\n');
fs.writeFileSync(f, s);
