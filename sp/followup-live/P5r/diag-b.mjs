// Diagnostic (counts only, no text): what (a) and (b) each remove, at the blocked-turn level. Report-only, never deciding.
import fs from 'node:fs';
import path from 'node:path';
import { analyze } from './counter.mjs';
const RUNS = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
const names = fs.readdirSync(RUNS).filter((n) => /^2026-10-(06T2|07T00|08T22|11T18|12|13T03|23T03|26)/.test(n)).sort();
const V = { none: { noA: true, noB: true }, aOnly: { noB: true }, bOnly: { noA: true }, both: {} };
for (const [vn, o] of Object.entries(V)) {
  let lo = 0, up = 0;
  for (const n of names) {
    const r = analyze(fs.readFileSync(path.join(RUNS, n, 'natively_debug.log'), 'utf8'), { ...o, name: n });
    lo += r.blocked.lower; up += r.blocked.upper;
  }
  console.log(vn, 'blocked turns (any row) lower', lo, 'upper', up);
}
const hist = {};
for (const n of names) {
  const t = fs.readFileSync(path.join(RUNS, n, 'natively_debug.log'), 'utf8');
  for (const l of t.split('\n')) {
    const m = /\[Router\] turn=\d+ route=(\S+) reason=(\S+) live_first_ms=\S+ live_words=(\S+) shown=pipeline/.exec(l);
    if (m && m[1] !== 'hard' && m[3] !== '-') {
      const w = +m[3];
      const b = w === 0 ? '0' : w < 2 ? '1' : w < 8 ? '2-7' : '8+';
      hist[b] = (hist[b] || 0) + 1;
    }
  }
}
console.log('decision lines at rows 2/4 (shown=pipeline, route!=hard) by live_words bucket', JSON.stringify(hist));
