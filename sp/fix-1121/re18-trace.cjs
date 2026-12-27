// Trace one item through the debug log: lines in [dispatchedAt-2s, +40s], with long free text masked (letters -> a/A, digits kept,
// punctuation and backticks kept) so the answer's SHAPE shows without its words. node re18-trace.cjs <run> <ID> [windowSec]
const fs = require('fs');
const [run, id, win = '40'] = process.argv.slice(2);
const R = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/' + run;
const p = JSON.parse(fs.readFileSync(R + '/interview60.judge.pairs.json', 'utf8'));
const items = Array.isArray(p) ? p : (p.items || p.pairs || Object.values(p));
const it = items.find((x) => x.id === id);
console.log(id, 'dispatchedAt', it.dispatchedAt, 'source', it.source);
const mask = (s) => s.replace(/[a-z]/g, 'a').replace(/[A-Z]/g, 'A');
const a = String(it.answer); const i = a.indexOf('`');
console.log('answer shape around first backtick:', JSON.stringify(mask(a.slice(Math.max(0, i - 60), i + 80))));
const t0 = Date.parse(it.dispatchedAt) - 2000, t1 = t0 + 2000 + Number(win) * 1000;
for (const f of ['natively_debug.log', 'verbal-diag.log']) {
  console.log('=====', f);
  for (const l of fs.readFileSync(R + '/' + f, 'utf8').split(/\r?\n/)) {
    const m = l.match(/^(\d{4}-\d\d-\d\dT[\d:.]+Z)/); if (!m) continue; const ts = Date.parse(m[1]); if (ts < t0 || ts > t1) continue;
    if (!/hedge|won|Answer|filter|strip|spoken|markdown|backtick|cue|dispatch|chunk|TTS|stream|leg|front|redirect/i.test(l)) continue;
    console.log(l.length > 260 ? l.slice(0, 120) + ' …' + mask(l.slice(120, 260)) : (/(full|text|answer)[:=]/i.test(l) ? l.slice(0, 120) + ' …' + mask(l.slice(120)) : l));
  }
}
