// fix-1202: would a 6 s stall trigger open the Qwen breaker (3 counted 3.1-lite stalls) on healthy days?
// A stall is counted when no leg has a token at S, i.e. the answer's logged first token > S. The count resets only on a 3.1-lite token,
// which the log doesn't show per leg, so two bounds per meeting (meetings split on a >30 min gap between answers):
//   lower = 3 stalled answers IN A ROW (any answer between them assumed to reset);  upper = 3 stalled answers anywhere in the meeting.
import fs from 'fs';
const LOG = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-11-26T22-07-53-b1-final/verbal-diag.log';
const BAD = new Set(['2026-10-26', '2026-11-02', '2026-11-10', '2026-11-19', '2026-11-25']);
const A = [];
for (const l of fs.readFileSync(LOG, 'utf8').split('\n')) {
  const m = l.match(/^\[((\d{4}-\d{2}-\d{2})T[^\]]+)\] first token (\d+)ms/);
  if (m && m[2] >= '2026-10-15') A.push({ at: Date.parse(m[1]), d: m[2], t: Number(m[3]) });
}
const meetings = []; let cur = null;
for (const a of A) { if (!cur || a.at - cur.last > 30 * 60e3) { cur = { d: a.d, xs: [], last: 0 }; meetings.push(cur); } cur.xs.push(a.t); cur.last = a.at; }
// Calibration (rule 8): a known meeting must give known answers.
const cal = (xs, S) => { let run = 0, lo = false; for (const t of xs) { run = t > S ? run + 1 : 0; if (run >= 3) lo = true; } return [lo, xs.filter((t) => t > S).length >= 3]; };
const chk = (got, want, name) => { if (JSON.stringify(got) !== JSON.stringify(want)) { console.log('CAL FAIL', name, got); process.exit(2); } };
chk(cal([7000, 7000, 7000], 6000), [true, true], 'three in a row'); chk(cal([7000, 1000, 7000, 1000, 7000], 6000), [false, true], 'three apart');
chk(cal([7000, 7000, 7000], 10000), [false, false], 'under S'); chk(cal([7000, 7000], 6000), [false, false], 'two only');
for (const [name, set] of [['healthy', meetings.filter((m) => !BAD.has(m.d))], ['overload', meetings.filter((m) => BAD.has(m.d))]]) {
  for (const S of [10000, 6000]) {
    const r = set.map((m) => cal(m.xs, S));
    console.log(`${name} meetings=${set.length} answers=${set.reduce((s, m) => s + m.xs.length, 0)} S=${S / 1000}s  opens: lower ${r.filter((x) => x[0]).length}  upper ${r.filter((x) => x[1]).length}`);
  }
}
