// Shape of malformed cue blocks in a run's debug log (counts only, no text). usage: node cue-shapes.cjs <natively_debug.log>
const fs = require('fs');
const lines = fs.readFileSync(process.argv[2], 'utf8').split(/\r?\n/);
const NOTATION = /\$|\\frac|\\\(|\\\[/;
let pending = false, i = 0;
for (const l of lines) {
    if (l.includes('[Answer] cue block: expected-empty')) { pending = true; continue; }
    if (!l.includes('[Answer] cues:')) continue;
    const json = l.slice(l.indexOf('[Answer] cues:') + 14).trim(); const marked = pending; pending = false; i++;
    let arr; try { arr = JSON.parse(json); } catch { console.log(`#${i} ${l.slice(11, 23)} UNPARSABLE`); continue; }
    if (Array.isArray(arr) && arr.length === 0 && marked) continue;
    const words = Array.isArray(arr) ? arr.map((s) => String(s).trim().split(/\s+/).filter(Boolean).length) : [];
    const ok = Array.isArray(arr) && arr.length > 0 && arr.length <= 3 && arr.every((s, k) => String(s).trim() && words[k] <= 5 && !NOTATION.test(s));
    if (!ok) console.log(`#${i} ${l.slice(11, 23)} lines=${arr.length} words=[${words}] empty=${arr.length === 0} expectedEmptyMarker=${marked} notation=${arr.some((s) => NOTATION.test(s))}`);
}
