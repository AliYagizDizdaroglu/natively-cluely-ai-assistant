// Runs the (calibrated) counter over the 12 router runs; writes results.json and prints markdown tables.
import fs from 'node:fs';
import path from 'node:path';
import { analyze } from './counter.mjs';
const RUNS = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
const OUT = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/followup-live/P5';
const names = fs.readdirSync(RUNS).filter((n) => /^2026-10-(06T2|07T00|08T22|11T18|12|13T03|23T03|26)/.test(n)).sort();
if (names.length !== 12) throw new Error('expected 12 runs, found ' + names.length);
const group = (n) => (n.includes('st25') ? 'st25' : 'live40');
const res = names.map((n) => ({ name: n, group: group(n), r: analyze(fs.readFileSync(path.join(RUNS, n, 'natively_debug.log'), 'utf8')) }));
const ev = ['prev-missing', 'prev-pending', 'prev-undispatched', 'prev-undispatched-late', 'prev-appended', 'prev-open', 'prev-superseded', 'prev-unshown', 'stray-output', 'router-change'];
const min = (r) => r.M_ms / 60000;
const f1 = (x) => x.toFixed(1), f2 = (x) => x.toFixed(2);
const out = [];
const P = (s = '') => out.push(s);

P('## Per run');
P('| run | grp | M min | disp | undisp (gaps) | Main closes (non-expired) | diff | spoke-for lines strict / cons | blocked turns lo / up | blocked-Live lo / up (drill excl) | incl drill lo / up | drill-rooted excl lo / up | per h lo / up | longest cascade lo / up | late supersedes | late lower bound | not visible | drill closes |');
P('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const { name, group: g, r } of res) {
  const h = min(r) / 60;
  P(`| ${name} | ${g} | ${f1(min(r))} | ${r.dispatches} | ${r.undispatched} | ${r.mainCloses} | ${r.undispatched - r.mainCloses} | ${r.spokeFor.strict} / ${r.spokeFor.conservative} | ${r.blocked.lower} / ${r.blocked.upper} | ${r.blockedLive.lower} / ${r.blockedLive.upper} | ${r.blockedLive.lowerAll} / ${r.blockedLive.upperAll} | ${r.blockedLive.lowerRoot} / ${r.blockedLive.upperRoot} | ${f2(r.blockedLive.lower / h)} / ${f2(r.blockedLive.upper / h)} | ${r.longestCascade.lower} / ${r.longestCascade.upper} | ${r.lateSupersedes} | ${r.lateLower} | ${r.notVisible} | ${r.drillCloses} |`);
}
P();
P('## Blocks by event (first match in table order), lower / upper — every blocked dispatched turn');
P('| run | ' + ev.join(' | ') + ' |');
P('|---|' + ev.map(() => '---').join('|') + '|');
for (const { name, r } of res) P(`| ${name} | ` + ev.map((e) => `${r.blocksByEvent.lower[e] ?? 0} / ${r.blocksByEvent.upper[e] ?? 0}`).join(' | ') + ' |');
P();
P('## Blocks by event, only turns whose logged decision was row 5 (blocked Live answers, drill-direct included), lower / upper');
P('| run | ' + ev.join(' | ') + ' |');
P('|---|' + ev.map(() => '---').join('|') + '|');
const liveBy = (r, rd) => { const by = {}; for (const t of r.turns) if (t[rd].blocked && t.row === 5) by[t[rd].first] = (by[t[rd].first] ?? 0) + 1; return by; };
for (const { name, r } of res) { const a = liveBy(r, 'lower'), b = liveBy(r, 'upper'); P(`| ${name} | ` + ev.map((e) => `${a[e] ?? 0} / ${b[e] ?? 0}`).join(' | ') + ' |'); }
P();
P('## Per group');
P('| group | runs | M hours | blocked-Live lo (drill excl) | up (drill excl) | per hour lo | per hour up | lo incl drill | up incl drill | lo drill-rooted excl | up drill-rooted excl | per hour lo incl drill | STOP (lo > 2/h) |');
P('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
const tot = { lower: 0, upper: 0, lowerAll: 0, upperAll: 0, hours: 0 };
const summary = {};
for (const g of ['live40', 'st25']) {
  const rs = res.filter((x) => x.group === g);
  const h = rs.reduce((a, x) => a + min(x.r), 0) / 60;
  const s = (k) => rs.reduce((a, x) => a + x.r.blockedLive[k], 0);
  const row = { runs: rs.length, hours: h, lo: s('lower'), up: s('upper'), loAll: s('lowerAll'), upAll: s('upperAll'), loRoot: s('lowerRoot'), upRoot: s('upperRoot') };
  row.perHLo = row.lo / h; row.perHUp = row.up / h; row.perHLoAll = row.loAll / h; row.perHLoRoot = row.loRoot / h;
  row.stop = row.perHLo > 2; row.stopIfDrillCounted = row.perHLoAll > 2;
  summary[g] = row;
  tot.lower += row.lo; tot.upper += row.up; tot.lowerAll += row.loAll; tot.upperAll += row.upAll; tot.hours += h;
  P(`| ${g} | ${rs.length} | ${f2(h)} | ${row.lo} | ${row.up} | ${f2(row.perHLo)} | ${f2(row.perHUp)} | ${row.loAll} | ${row.upAll} | ${row.loRoot} | ${row.upRoot} | ${f2(row.perHLoAll)} | ${row.stop ? 'STOP' : 'no'} |`);
}
P();
P(`Total over 12 runs: blocked-Live lower (drill excluded) = ${tot.lower}, upper = ${tot.upper}; incl. drill-direct: lower ${tot.lowerAll}, upper ${tot.upperAll}; hours ${f2(tot.hours)}`);
const any = res.reduce((a, x) => a + x.r.blocked.lower, 0);
P(`Blocked dispatched turns (any logged row) lower ${any}, upper ${res.reduce((a, x) => a + x.r.blocked.upper, 0)} of ${res.reduce((a, x) => a + x.r.dispatches, 0)} dispatched.`);
P(`Logged row-5 (shown Live) turns in total: ${res.reduce((a, x) => a + x.r.notVisible, 0)}; dup lines ${res.reduce((a, x) => a + x.r.dupLines, 0)}, before q_at ${res.reduce((a, x) => a + x.r.dupBeforeQ, 0)}; negative live_first_ms ${res.reduce((a, x) => a + x.r.negFirstMs, 0)}.`);
fs.writeFileSync(OUT + '/tables.md', out.join('\n') + '\n');
fs.writeFileSync(OUT + '/results.json', JSON.stringify({ summary, total: tot, runs: res.map(({ name, group: g, r }) => ({ name, group: g, ...r, turns: r.turns.map((t) => ({ id: t.id, row: t.row, gap: t.gap, lower: t.lower.first, upper: t.upper.first })) })) }, null, 1));
console.log(out.join('\n'));
