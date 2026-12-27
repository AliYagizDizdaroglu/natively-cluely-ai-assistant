// P5r: runs the (calibrated) counter ONCE over the 12 router runs; writes results.json and tables.md.
// Registered reading = default counter. Report-only variants (a-only, b-only, neither = P5's reading) are printed as such.
import fs from 'node:fs';
import path from 'node:path';
import { analyze, parse } from './counter.mjs';
const RUNS = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
const OUT = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/followup-live/P5r';
const names = fs.readdirSync(RUNS).filter((n) => /^2026-10-(06T2|07T00|08T22|11T18|12|13T03|23T03|26)/.test(n)).sort();
if (names.length !== 12) throw new Error('expected 12 runs, found ' + names.length);
const group = (n) => (n.includes('st25') ? 'st25' : 'live40');
const texts = names.map((n) => ({ name: n, group: group(n), text: fs.readFileSync(path.join(RUNS, n, 'natively_debug.log'), 'utf8') }));
const res = texts.map((x) => ({ name: x.name, group: x.group, r: analyze(x.text, { name: x.name }) }));
const ev = ['prev-missing', 'prev-pending', 'prev-undispatched', 'prev-undispatched-late', 'prev-appended', 'prev-open', 'prev-superseded', 'prev-unshown', 'stray-output', 'router-change'];
const min = (r) => r.M_ms / 60000;
const f1 = (x) => x.toFixed(1), f2 = (x) => x.toFixed(2);
const out = [];
const P = (s = '') => out.push(s);

P('## Per run');
P('| run | grp | M min | disp | undisp (gaps) | spoke-for lines strict / cons | blocked turns lo / up | blocked-Live lo / up (drill excl) | incl drill lo / up | per h lo / up | longest cascade lo / up | late supersedes | late lower bound | not visible (row-5 turns) | drill closes |');
P('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const { name, group: g, r } of res) {
  const h = min(r) / 60;
  P(`| ${name} | ${g} | ${f1(min(r))} | ${r.dispatches} | ${r.undispatched} | ${r.spokeFor.strict} / ${r.spokeFor.conservative} | ${r.blocked.lower} / ${r.blocked.upper} | ${r.blockedLive.lower} / ${r.blockedLive.upper} | ${r.blockedLive.lowerAll} / ${r.blockedLive.upperAll} | ${f2(r.blockedLive.lower / h)} / ${f2(r.blockedLive.upper / h)} | ${r.longestCascade.lower} / ${r.longestCascade.upper} | ${r.lateSupersedes} | ${r.lateLower} | ${r.notVisible} | ${r.drillCloses} |`);
}
P();
P('## Blocks by event (first match in table order), lower / upper: every blocked dispatched turn');
P('| run | ' + ev.join(' | ') + ' |');
P('|---|' + ev.map(() => '---').join('|') + '|');
for (const { name, r } of res) P(`| ${name} | ` + ev.map((e) => `${r.blocksByEvent.lower[e] ?? 0} / ${r.blocksByEvent.upper[e] ?? 0}`).join(' | ') + ' |');
P();
P('## Blocks by event, only turns whose logged decision was row 5 (blocked Live answers, drill-direct included), lower / upper');
P('| run | ' + ev.join(' | ') + ' |');
P('|---|' + ev.map(() => '---').join('|') + '|');
const liveBy = (r, rd) => { const by = {}; for (const t of r.turns) if (t[rd].blocked && t.row === 5) by[t[rd].first] = (by[t[rd].first] ?? 0) + 1; return by; };
const sumBy = { lower: {}, upper: {} };
for (const { name, r, group: g } of res) {
  const a = liveBy(r, 'lower'), b = liveBy(r, 'upper');
  for (const e of ev) { for (const [rd, x] of [['lower', a], ['upper', b]]) { const k = g + '/' + e; sumBy[rd][k] = (sumBy[rd][k] ?? 0) + (x[e] ?? 0); } }
  P(`| ${name} | ` + ev.map((e) => `${a[e] ?? 0} / ${b[e] ?? 0}`).join(' | ') + ' |');
}
P();
P('## Blocked Live answers by event and group (sum of the table above), lower / upper');
P('| group | ' + ev.join(' | ') + ' |');
P('|---|' + ev.map(() => '---').join('|') + '|');
for (const g of ['live40', 'st25']) P(`| ${g} | ` + ev.map((e) => `${sumBy.lower[g + '/' + e] ?? 0} / ${sumBy.upper[g + '/' + e] ?? 0}`).join(' | ') + ' |');
P();
P('## Per group');
P('| group | runs | M hours | blocked-Live lo (drill excl) | up (drill excl) | per hour lo | per hour up | lo incl drill | up incl drill | STOP (lo > 2/h) |');
P('|---|---|---|---|---|---|---|---|---|---|');
const tot = { lower: 0, upper: 0, lowerAll: 0, upperAll: 0, hours: 0 };
const summary = {};
for (const g of ['live40', 'st25']) {
  const rs = res.filter((x) => x.group === g);
  const h = rs.reduce((a, x) => a + min(x.r), 0) / 60;
  const s = (k) => rs.reduce((a, x) => a + x.r.blockedLive[k], 0);
  const row = { runs: rs.length, hours: h, lo: s('lower'), up: s('upper'), loAll: s('lowerAll'), upAll: s('upperAll') };
  row.perHLo = row.lo / h; row.perHUp = row.up / h; row.perHLoAll = row.loAll / h;
  row.stop = row.perHLo > 2;
  summary[g] = row;
  tot.lower += row.lo; tot.upper += row.up; tot.lowerAll += row.loAll; tot.upperAll += row.upAll; tot.hours += h;
  P(`| ${g} | ${rs.length} | ${f2(h)} | ${row.lo} | ${row.up} | ${f2(row.perHLo)} | ${f2(row.perHUp)} | ${row.loAll} | ${row.upAll} | ${row.stop ? 'STOP' : 'no'} |`);
}
P();
P(`Total over 12 runs: blocked-Live lower (drill excluded) = ${tot.lower}, upper = ${tot.upper}; incl. drill-direct: lower ${tot.lowerAll}, upper ${tot.upperAll}; hours ${f2(tot.hours)}`);
P(`Blocked dispatched turns (any logged row) lower ${res.reduce((a, x) => a + x.r.blocked.lower, 0)}, upper ${res.reduce((a, x) => a + x.r.blocked.upper, 0)} of ${res.reduce((a, x) => a + x.r.dispatches, 0)} dispatched.`);
P(`Logged row-5 (shown Live) turns in total: ${res.reduce((a, x) => a + x.r.notVisible, 0)}; dup lines ${res.reduce((a, x) => a + x.r.dupLines, 0)}, before q_at ${res.reduce((a, x) => a + x.r.dupBeforeQ, 0)}; negative live_first_ms ${res.reduce((a, x) => a + x.r.negFirstMs, 0)}.`);
P(`Longest cascade (any run) lower ${Math.max(...res.map((x) => x.r.longestCascade.lower))}, upper ${Math.max(...res.map((x) => x.r.longestCascade.upper))}; late supersedes ${res.reduce((a, x) => a + x.r.lateSupersedes, 0)}; prev-undispatched-late lower bound ${res.reduce((a, x) => a + x.r.lateLower, 0)} (not visible: ${res.reduce((a, x) => a + x.r.notVisible, 0)} row-5 turns).`);
P(`Drill-direct blocks excluded from the lower count: ${res.reduce((a, x) => a + x.r.drillExcluded.lower, 0)} (blocked Live answers), reported; drill closes in the logs: ${res.reduce((a, x) => a + x.r.drillCloses, 0)}.`);
P(`Meeting lines: ${res.map((x) => x.r.meetings).join(',')} (each run has exactly 1).`);

// ---- report-only variants: what each amendment removes (never deciding)
P();
P('## Report-only variants (NOT the registered reading): blocked-Live lower / upper per group');
P('| variant | live40 lo / up | live40 per h lo | st25 lo / up | st25 per h lo | total lo |');
P('|---|---|---|---|---|---|');
const variants = [
  ['neither amendment (= P5 reading; must reproduce P5: live40 15/43, st25 5/5)', { noA: true, noB: true }],
  ['(a) only (b off)', { noB: true }],
  ['(b) only (a off)', { noA: true }],
  ['registered: (a) + (b)', {}],
];
const varOut = {};
for (const [vn, o] of variants) {
  const cells = []; let tl = 0;
  const vr = {};
  for (const g of ['live40', 'st25']) {
    const rs = texts.filter((x) => x.group === g).map((x) => analyze(x.text, { ...o, name: x.name }));
    const h = rs.reduce((a, r) => a + r.M_ms, 0) / 3.6e6;
    const lo = rs.reduce((a, r) => a + r.blockedLive.lower, 0), up = rs.reduce((a, r) => a + r.blockedLive.upper, 0);
    tl += lo; vr[g] = { lo, up, perHLo: lo / h };
    cells.push(`${lo} / ${up}`, f2(lo / h));
  }
  varOut[vn] = vr;
  P(`| ${vn} | ${cells[0]} | ${cells[1]} | ${cells[2]} | ${cells[3]} | ${tl} |`);
}

// ---- dup-line placement diagnostic (counts only): is each dup line of P* or of t (the two cases the P5 counter judges)?
{
  let nd = 0, ofP = 0, ofT = 0, other = 0;
  for (const x of texts) {
    const p = parse(x.text);
    for (const r of p.rt.filter((q) => q.kind === 'dup')) {
      nd++;
      const k = p.disp.findIndex((d) => d.at > r.ts);                  // t = next dispatch after the line (end time)
      const prev = k === -1 ? p.disp.length - 1 : k - 1;
      const t = k === -1 ? null : p.disp[k];
      if (r.id !== null && p.disp[prev] && r.id === p.disp[prev].id) ofP++;
      else if (t && r.id === t.id) ofT++;
      else other++;
    }
  }
  P();
  P(`Dup lines: ${nd} total; id = the dispatch before the line ${ofP}; id = the next dispatch ${ofT}; neither ${other}.`);
}
fs.writeFileSync(OUT + '/tables.md', out.join('\n') + '\n');
fs.writeFileSync(OUT + '/results.json', JSON.stringify({ summary, total: tot, variants: varOut, runs: res.map(({ name, group: g, r }) => ({ name, group: g, ...r, turns: r.turns.map((t) => ({ id: t.id, row: t.row, gap: t.gap, mf: t.mf, lower: t.lower.first, upper: t.upper.first })) })) }, null, 1));
console.log(out.join('\n'));
