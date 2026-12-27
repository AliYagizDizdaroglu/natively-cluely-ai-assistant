// Counts, per run, Live fragment drops that happen AT a turn dispatch (the drop line follows a `turn: gate=` line within 20 ms,
// optionally with a `turn: sealed` line between), and whether the same turn later got any `dispatch: answer|supersede` before its close.
// Prints counts, word counts and "ends with ?" only: never the text.
const fs = require('fs'), path = require('path');
const RUNS = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
let tot = { drops: 0, lost: 0, q: 0 };
for (const run of fs.readdirSync(RUNS).sort()) {
    const f = path.join(RUNS, run, 'natively_debug.log');
    if (!fs.existsSync(f)) continue;
    const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
    const rows = [];
    for (let i = 0; i < lines.length; i++) {
        const m = /^(\S+) \[LOG\] \[Main\] dispatch: drop source=live .* verdict=fragment question=("(?:[^"\\]|\\.)*")/.exec(lines[i]);
        if (!m) continue;
        const at = Date.parse(m[1]);
        let gateLine = false;
        for (let j = i - 1; j >= Math.max(0, i - 4); j--) {
            const g = /^(\S+) \[LOG\] \[Main\] turn: gate=/.exec(lines[j]);
            if (g && at - Date.parse(g[1]) <= 20) { gateLine = true; break; }
        }
        if (!gateLine) continue;
        const q = JSON.parse(m[2]);
        let answered = false;
        for (let j = i + 1; j < lines.length; j++) {
            if (/\[Main\] turn: close reason=/.test(lines[j])) break;
            if (/\[Main\] dispatch: (answer|supersede) /.test(lines[j])) { answered = true; break; }
        }
        rows.push({ at: m[1].slice(11, 23), words: q.trim().split(/\s+/).filter(Boolean).length, endsQ: /\?["'”’)\]]*\s*$/.test(q), answered });
    }
    if (!rows.length) continue;
    for (const r of rows) { tot.drops++; if (!r.answered) tot.lost++; if (r.endsQ) tot.q++; }
    console.log(run, rows.map((r) => `${r.at} w=${r.words} endsQ=${r.endsQ} laterAnswered=${r.answered}`).join(' | '));
}
console.log('TOTAL turn-dispatch fragment drops', tot.drops, 'turn lost (no later answer/supersede before close)', tot.lost, 'text ends with ?', tot.q);
