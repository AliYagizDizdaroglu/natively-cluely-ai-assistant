// E2 calibration: OLD vs NEW lost-utterance rule over every recorded run. Counts only; never prints transcript text.
// usage: node e2-cal.mjs <worktree> ; module numbers come from the worktree's computeRun, word counts from a raw re-parse.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const WT = process.argv[2];
const RUNS = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
const { computeRun } = await import(pathToFileURL(path.join(WT, 'electron/test/golden/interview60.metrics.mjs')).href);
const ts = (s) => Date.parse(s);
const normWords = (s) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length > 2);
function raw(dbg) {
    const finals = [...dbg.matchAll(/^(\S+) \[LOG\] \[DeepgramStreaming\] Transcript event — isFinal=true, text="([^"]*)"/gm)].map((m) => ({ at: ts(m[1]), text: m[2] }));
    const partials = [...dbg.matchAll(/^(\S+) \[LOG\] \[DeepgramStreaming\] Transcript event — isFinal=false, text="([^"]+)"/gm)].map((m) => ({ at: ts(m[1]), text: m[2] }));
    const ea = finals.filter((f) => !f.text).map((f) => {
        const lp = partials.filter((p) => p.at < f.at && f.at - p.at < 12000).pop();
        const lf = finals.filter((g) => g.at < f.at && g.text).pop();
        return lp && (!lf || lp.at > lf.at) ? { at: f.at, text: lp.text } : null;
    }).filter(Boolean);
    const resolvedBy = (lost) => {
        const words = normWords(lost.text), probe = words.slice(0, 3).join(' ');
        const later = finals.filter((g) => g.text && g.at > lost.at && g.at - lost.at <= 5000);
        return later.find((g) => probe && normWords(g.text).join(' ').includes(probe))
            ?? later.find((g) => { const t = normWords(g.text).join(' '); return words.filter((w) => t.includes(w)).length >= Math.min(3, words.length); }) ?? null;
    };
    return ea.filter((l) => !resolvedBy(l)).map((l) => normWords(l.text).length);
}
const rows = []; let multi = 0, changed = 0, mismatch = 0;
for (const run of fs.readdirSync(RUNS).sort()) {
    const dbgPath = path.join(RUNS, run, 'natively_debug.log');
    if (!fs.existsSync(dbgPath)) continue;
    const wc = raw(fs.readFileSync(dbgPath, 'utf8'));
    let mod = null;
    try { mod = computeRun(path.join(RUNS, run)); } catch { /* run lacks timeline/diag: raw numbers only */ }
    const oldLost = mod ? mod.lostUtterances + mod.droppedOneWordPartials : wc.length;
    const newLost = mod ? mod.lostUtterances : wc.filter((n) => n >= 2).length;
    const dropped = mod ? mod.droppedOneWordPartials : wc.filter((n) => n < 2).length;
    if (oldLost || wc.length) {
        if (mod && wc.length !== oldLost) mismatch++;
        if (dropped) changed++;
        multi += newLost;
        rows.push(`${run}  old=${oldLost} new=${newLost} droppedOneWord=${dropped} wordCounts=[${wc.join(',')}]${mod ? '' : ' (raw only, no timeline)'}${mod && wc.length !== oldLost ? ' RAW-MISMATCH' : ''}`);
    }
}
console.log(rows.join('\n'));
console.log(`runs with any old case: ${rows.length}; runs changed (dropped>0): ${changed}; multi-word losses kept (sum of new): ${multi}; raw-vs-module count mismatches: ${mismatch}`);
