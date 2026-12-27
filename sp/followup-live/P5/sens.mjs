// Sensitivity (NOT the registered reading): how the STOP verdict moves under two interpretation choices, plus a drill report.
import fs from 'node:fs';
import path from 'node:path';
import { analyze } from './counter.mjs';
const RUNS = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
const names = fs.readdirSync(RUNS).filter((n) => /^2026-10-(06T2|07T00|08T22|11T18|12|13T03|23T03|26)/.test(n)).sort();
const texts = names.map((n) => ({ n, g: n.includes('st25') ? 'st25' : 'live40', t: fs.readFileSync(path.join(RUNS, n, 'natively_debug.log'), 'utf8') }));
const dropInvalidRt = (t) => t.split('\n').filter((l) => !/reason=(dup|unpaired) /.test(l) || !/route=invalid /.test(l)).join('\n');
const variants = {
  'registered reading': (x) => analyze(x.t),
  'first dispatch NOT blocked (skipFirst)': (x) => analyze(x.t, { skipFirst: true }),
  'unpaired/dup route=invalid lines not spoken': (x) => analyze(dropInvalidRt(x.t)),
  'both of the above': (x) => analyze(dropInvalidRt(x.t), { skipFirst: true }),
};
for (const [vn, fn] of Object.entries(variants)) {
  console.log('## ' + vn);
  let tot = 0;
  for (const g of ['live40', 'st25']) {
    const rs = texts.filter((x) => x.g === g).map((x) => fn(x));
    const h = rs.reduce((a, r) => a + r.M_ms, 0) / 3.6e6;
    const lo = rs.reduce((a, r) => a + r.blockedLive.lower, 0), up = rs.reduce((a, r) => a + r.blockedLive.upper, 0);
    tot += lo;
    console.log(`${g}: lower ${lo} (${(lo / h).toFixed(2)}/h)  upper ${up} (${(up / h).toFixed(2)}/h)  hours ${h.toFixed(2)}`);
  }
  console.log('total lower ' + tot);
}
console.log('\n## drill report (windows containing a drill-linked router change)');
for (const x of texts) {
  const r = analyze(x.t);
  for (const t of r.turns) {
    if (t.lower.events.includes('router-change') || t.upper.events.includes('router-change')) {
      console.log(`${x.n} turn ${t.id} row ${t.row} lower[${t.lower.events}] upper[${t.upper.events}] drillDirect lo=${t.lower.drillDirect} up=${t.upper.drillDirect}`);
    }
  }
}
