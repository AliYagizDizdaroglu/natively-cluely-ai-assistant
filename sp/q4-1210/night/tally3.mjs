// q4-1210 night step 3 tally (PREREG 3.4): pure reading of files already on disk; never runs a model, never partial: a missing / unreadable verdict, a verdict for an id
// that is not in its file, or answers that do not add up REFUSE with a message. NO ship decision is made here (step 3 is a measurement; the controller decides).
// Reports per arm and per run: W / A / K (wrong / acceptable / weak, classOf), holes by kind (empty, guard-final, infra), first word p50 / p90 / max (a hole = Inf),
// guard fires by kind and action, the guard's hold on clean answers, ids wrong in both q2g repeats, ids wrong in gem, WoW footnotes, the step 1 verdict beside the q2g numbers.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { classOf, median, pct } from './harness.mjs';
import { fwOf, isHole, readJson } from './common.mjs';
import { ANSWERS, SCHEDULE } from './config.mjs';

const refuse = (m) => { throw new Error(`REFUSED: ${m}`); };
const fmt = (x) => (x === Infinity ? 'Inf' : Number.isFinite(x) ? String(Math.round(x)) : 'n/a');

function validate(key, verdicts) {
  for (const [tag, items] of Object.entries(key)) {
    const v = verdicts?.[tag]; if (!v || typeof v !== 'object') refuse(`no verdict file for tag ${tag}`);
    for (const id of Object.keys(items)) {
      if (!(id in v)) refuse(`missing verdict for ${tag}/${id}`);
      const c = Number(v[id]?.correctness), o = Number(v[id]?.on_topic);
      if (![0, 1, 2].includes(c) || ![0, 1, 2].includes(o)) refuse(`unreadable verdict for ${tag}/${id}`);
    }
    for (const id of Object.keys(v)) if (!(id in items)) refuse(`verdict for ${tag}/${id}: the id is not in that file`);
  }
}
const dist = (xs) => ({ p50: xs.length ? median(xs) : NaN, p90: xs.length ? pct(xs, 0.9) : NaN, max: xs.length ? Math.max(...xs) : NaN, n: xs.length });
const count = (xs) => xs.reduce((m, k) => ({ ...m, [k]: (m[k] ?? 0) + 1 }), {});

function runStats(run, key, verdicts) {
  const { header: h, records } = run, s = { id: h.id, arm: h.arm, repeat: h.repeat, status: h.status, attempt: h.attempt ?? null, wow: !!h.wow, wowNames: h.wowNames ?? [], n: records.length, W: 0, A: 0, K: 0, wrongIds: [], holes: { empty: 0, 'guard-final': 0, infra: 0 }, guard: { fired: 0, byKind: {}, byAction: {} }, memStop: h.memStop ?? null, infraHolesOver10: !!h.infraHolesOver10 };
  for (const r of records) if (r.hole) s.holes[r.hole] = (s.holes[r.hole] ?? 0) + 1; else if (isHole(r)) s.holes.empty++;
  const fw = records.map(fwOf); Object.assign(s, { fw: dist(fw) });
  const fired = records.filter((r) => r.guard?.fired);
  s.guard = { fired: fired.length, byKind: count(fired.map((r) => r.guard.kind)), byAction: count(fired.map((r) => r.guard.action)) };
  const hold = records.filter((r) => r.guard && r.guard.fired === false && Number.isFinite(r.guard.hold?.ms)).map((r) => r.guard.hold.ms); s.hold = dist(hold); s.holdChars = dist(records.filter((r) => r.guard && r.guard.fired === false && Number.isFinite(r.guard.hold?.chars)).map((r) => r.guard.hold.chars));
  for (const [tag, items] of Object.entries(key)) for (const [id, m] of Object.entries(items)) {
    if (m.run !== h.id) continue; const v = verdicts[tag][id], c = classOf({ correctness: Number(v.correctness), on_topic: Number(v.on_topic) });
    s[c === 'w' ? 'W' : c === 'g' ? 'A' : 'K']++; if (c === 'w') s.wrongIds.push(id);
  }
  const holeN = Object.values(s.holes).reduce((a, b) => a + b, 0);
  if (s.W + s.A + s.K + holeN !== records.length) refuse(`${h.id}: ${s.W + s.A + s.K} graded + ${holeN} holes != ${records.length} records`);
  s.wrongIds.sort(); return s;
}

export function tally3({ key, verdicts, runs, step1 = null }) {
  if (!key || !verdicts) refuse('no blind key / verdicts');
  validate(key, verdicts);
  const complete = Object.values(runs ?? {}).filter((r) => r?.header?.status === 'complete');
  const out = { runs: complete.map((r) => runStats(r, key, verdicts)).sort((a, b) => a.id.localeCompare(b.id)), notComplete: Object.values(runs ?? {}).filter((r) => r?.header && r.header.status !== 'complete').map((r) => ({ id: r.header.id, status: r.header.status, reason: r.header.reason ?? null })), arms: {}, step1: step1 ? { verdict: step1.verdict, label: step1.label } : null };
  const expected = Object.fromEntries(SCHEDULE.map((s) => [s.arm, 0])); for (const s of SCHEDULE) expected[s.arm]++;
  for (const arm of ['gem', 'q2g']) {
    const rs = out.runs.filter((r) => r.arm === arm), recs = complete.filter((r) => r.header.arm === arm).flatMap((r) => r.records), fw = recs.map(fwOf);
    const a = { arm, runs: rs.length, expectedRuns: expected[arm], answers: rs.reduce((x, r) => x + r.n, 0), W: 0, A: 0, K: 0, holes: { empty: 0, 'guard-final': 0, infra: 0 }, guardFired: 0, guardByKind: {}, guardByAction: {}, fw: dist(fw), complete: rs.length === expected[arm] };
    for (const r of rs) { a.W += r.W; a.A += r.A; a.K += r.K; for (const k of Object.keys(r.holes)) a.holes[k] = (a.holes[k] ?? 0) + r.holes[k]; a.guardFired += r.guard.fired; for (const [k, v] of Object.entries(r.guard.byKind)) a.guardByKind[k] = (a.guardByKind[k] ?? 0) + v; for (const [k, v] of Object.entries(r.guard.byAction)) a.guardByAction[k] = (a.guardByAction[k] ?? 0) + v; }
    const hold = recs.filter((r) => r.guard && r.guard.fired === false && Number.isFinite(r.guard.hold?.ms)).map((r) => r.guard.hold.ms); a.hold = dist(hold);
    if (a.complete && a.answers !== ANSWERS[arm]) refuse(`${arm}: ${a.answers} answers, expected ${ANSWERS[arm]}`);
    out.arms[arm] = a;
  }
  const q = out.runs.filter((r) => r.arm === 'q2g'), g = out.runs.filter((r) => r.arm === 'gem');
  out.wrongBothQ2g = q.length === 2 ? q[0].wrongIds.filter((id) => q[1].wrongIds.includes(id)) : null;
  out.wrongGem = g.flatMap((r) => r.wrongIds).sort();
  out.wowRuns = out.runs.filter((r) => r.wow).map((r) => ({ id: r.id, names: r.wowNames }));
  return out;
}

export function formatTally3(t) {
  const L = ['q4-1210 night step 3 tally (PREREG rev2). Measurement only: no ship decision is made here.'];
  if (t.step1) L.push(`step 1 beside these numbers: ${t.step1.label ?? t.step1.verdict}`);
  const holeTxt = (h) => `empty ${h.empty} guard-final ${h['guard-final']} infra ${h.infra}`;
  for (const a of ['q2g', 'gem']) {
    const s = t.arms[a]; if (!s) continue;
    L.push('', `${a}: ${s.complete ? 'complete' : `INCOMPLETE ${s.runs}/${s.expectedRuns} runs`} answers ${s.answers} W ${s.W} A ${s.A} K ${s.K} holes (${holeTxt(s.holes)}) first word p50 ${fmt(s.fw.p50)} p90 ${fmt(s.fw.p90)} max ${fmt(s.fw.max)} ms`);
    L.push(`     guard fired ${s.guardFired} by kind ${JSON.stringify(s.guardByKind)} by action ${JSON.stringify(s.guardByAction)}; hold on clean answers p50 ${fmt(s.hold.p50)} p90 ${fmt(s.hold.p90)} max ${fmt(s.hold.max)} ms (n ${s.hold.n})`);
  }
  L.push('', 'runs');
  for (const r of t.runs) L.push(`  ${r.id} ${r.status} attempt ${r.attempt ?? '-'} n ${r.n} W ${r.W} A ${r.A} K ${r.K} holes (${holeTxt(r.holes)}) first word p50 ${fmt(r.fw.p50)} p90 ${fmt(r.fw.p90)} max ${fmt(r.fw.max)} guard ${r.guard.fired}${r.wow ? ` WoW PRESENT (${r.wowNames.join(', ')})` : ''}${r.infraHolesOver10 ? ' [more than 10 infra holes twice]' : ''}`);
  for (const r of t.notComplete) L.push(`  ${r.id} ${r.status}${r.reason ? ' - ' + r.reason : ''} (excluded; no answers graded)`);
  L.push('', `wrong in BOTH q2g repeats: ${t.wrongBothQ2g == null ? 'n/a (needs both q2g runs)' : t.wrongBothQ2g.join(' ') || 'none'}`, `wrong in gem: ${t.wrongGem.join(' ') || 'none'}`);
  if (t.wowRuns.length) L.push(`footnote: WoW was present during ${t.wowRuns.map((r) => r.id).join(', ')}; those runs share the GPU/RAM with it.`);
  L.push('', 'caveat (PREREG 3.3): noise per 126: SD(W q2g mean - W gem) ~ 1.8, 2.3-2.7 with run clustering; SD(A diff) ~ 5.9 binomial, ~8-10 clustered. Differences inside 2 SD (W 5, A 12-20) are not distinguishable tonight. Grader strictness drifts between batches: only within-batch comparisons count.');
  return L.join('\n');
}

export function tallyFromDisk(root, outDir = path.join(root, 'out')) {
  const runs = {}; for (const f of fs.readdirSync(outDir)) if (/^(q2g|gem)-r\d\.json$/.test(f)) { const j = readJson(path.join(outDir, f)); if (j) runs[j.header.id] = j; }
  const verdicts = {}, vd = path.join(root, 'grade', 'verdicts');
  if (fs.existsSync(vd)) for (const f of fs.readdirSync(vd)) if (f.endsWith('.json')) verdicts[f.slice(0, -5)] = readJson(path.join(vd, f));
  const t = tally3({ key: readJson(path.join(root, 'blind', 'KEY.json')), verdicts, runs, step1: readJson(path.join(outDir, 'step1.json')) });
  const txt = formatTally3(t); fs.writeFileSync(path.join(root, 'TALLY.txt'), txt); return { tally: t, text: txt };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.dirname(fileURLToPath(import.meta.url));
  try { console.log(tallyFromDisk(root, path.resolve(process.argv[2] ?? path.join(root, 'out'))).text); } catch (e) { console.error(String(e.message)); process.exit(1); }
}
