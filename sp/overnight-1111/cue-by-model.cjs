// Per run: hedge wins by model, and EMPTY cue blocks that were not expected-empty, attributed to the answering model.
// Attribution: the first "[Main] answer source:" line after each "[Answer] cues:" line (they are logged together).
// Counts only, no text. usage: node cue-by-model.cjs <interview60.runs dir>
const fs = require('fs'), path = require('path');
const root = process.argv[2];
const tot = {};
for (const run of fs.readdirSync(root).sort()) {
    const f = path.join(root, run, 'natively_debug.log');
    if (!fs.existsSync(f)) continue;
    const L = fs.readFileSync(f, 'utf8').split(/\r?\n/);
    if (!L.some((l) => l.includes('[Answer] cues:'))) continue;
    const won = {}; for (const l of L) { const m = /verbal hedge: won by (\S+) at/.exec(l); if (m) won[m[1]] = (won[m[1]] ?? 0) + 1; }
    const byModel = {}; let pending = false;
    for (let i = 0; i < L.length; i++) {
        const l = L[i];
        if (l.includes('[Answer] cue block: expected-empty')) { pending = true; continue; }
        if (!l.includes('[Answer] cues:')) continue;
        const marked = pending; pending = false;
        let src = 'unknown';
        for (let j = i + 1; j < Math.min(L.length, i + 6); j++) { const m = /\[Main\] answer source: (\S+)( \(hedge\))?/.exec(L[j]); if (m) { src = m[1] + (m[2] ? '(hedge)' : ''); break; } }
        const json = l.slice(l.indexOf('[Answer] cues:') + 14).trim();
        let empty = false; try { const a = JSON.parse(json); empty = Array.isArray(a) && a.length === 0; } catch { }
        const k = src; byModel[k] ??= { answers: 0, emptyUnexpected: 0 }; byModel[k].answers++;
        if (empty && !marked) byModel[k].emptyUnexpected++;
        tot[k] ??= { answers: 0, emptyUnexpected: 0 }; tot[k].answers++; if (empty && !marked) tot[k].emptyUnexpected++;
    }
    const hedges = Object.values(won).reduce((a, b) => a + b, 0);
    console.log(`${run.padEnd(34)} hedge wins ${JSON.stringify(won)} (3.1 share ${hedges ? Math.round(100 * (won['gemini-3.1-flash-lite'] ?? 0) / hedges) : 0}%)  empty-unexpected by source ${JSON.stringify(Object.fromEntries(Object.entries(byModel).map(([k, v]) => [k, `${v.emptyUnexpected}/${v.answers}`])))}`);
}
console.log('TOTAL by source (empty-unexpected / answers):', JSON.stringify(Object.fromEntries(Object.entries(tot).map(([k, v]) => [k, `${v.emptyUnexpected}/${v.answers}`]))));
