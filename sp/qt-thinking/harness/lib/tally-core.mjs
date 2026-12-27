// Decision rules of PREREG section 6 (counts, noise band, CEILING, gain Q, loss, LEAD, Z, G, speed bars cooled + hot, labels with precedence, recommendation, Q8). PURE: no file access.
// Input (data):
//   arms            list of arm names present (must include OFF-a and OFF-b)
//   ids             { RE:[...], RH:[...], EF:[...] }  every roster id
//   recs            { arm: { id: record } }           the FINAL records (a hole record has .hole set; a runaway has status 'runaway')
//   roundOf         { id: round }                     which round each id ran in
//   rounds          { arm: [rounds whose block completed] }
//   g1, g2          { arm: { id: { correctness, on_topic, delivery? } } }  (g2 only for the arms it graded)
//   cue             { ids:[cue item ids], g1: { arm: { id: 'good'|'weak'|'wrong'|'empty' } }, g2: {...} }
//   gradingComplete { g1: bool, g2: bool }
// Nothing here prints text. Ids and counts only.
import { FLOORS, SPEED, Z_ADD, HOLE_ADD, CUE_WRONG_ADD, LEAD_MIN, ROUNDS_MIN, EF_MIN_IDS, APP_FIRST_TOKEN_MS, CLASSES, classOfId } from '../config.mjs';
import { pct } from './stats.mjs';

export const classOf = ({ correctness, on_topic }) => (correctness === 0 || on_topic === 0 ? 'w' : correctness === 2 && on_topic === 2 ? 'g' : 'k');
const LET = { g: 'A', k: 'K', w: 'W' };
const GAINISH = ['A'];
export const HOLE_KINDS_G = new Set(['empty', 'guard-final', 'cut60']);   // G holes: counted from the records; runaways are caught by S-H3 / S-H2

// the ids a comparison covers: ids whose round completed for X AND for both OFF arms (n_c = ids that completed)
export function idsFor(data, X) {
  const ok = (arm) => new Set(data.rounds[arm] ?? []);
  const common = [...ok(X)].filter((r) => ok('OFF-a').has(r) && ok('OFF-b').has(r));
  const roundsOk = new Set(common), out = {};
  for (const c of CLASSES) out[c] = (data.ids[c] ?? []).filter((id) => roundsOk.has(data.roundOf[id]));
  return { ids: out, roundsComplete: common.length };
}

// ---- counts: A (acceptable) K W H per arm over a list of ids, under a grader ------------------------------------------------------------------
export function counts(data, arm, idList, g = 'g1', { cutHole = false } = {}) {
  const by = {}, c = { A: 0, K: 0, W: 0, H: 0 };
  for (const id of idList) {
    const r = data.recs[arm]?.[id]; if (!r) throw new Error(`REFUSED: no record for ${arm} ${id}`);
    let k;
    if (r.hole || (cutHole && r.cut60)) k = 'H';
    else { const gr = data[g]?.[arm]?.[id]; if (!gr) throw new Error(`REFUSED: ${g} has no grade for ${arm} ${id} (grading incomplete)`); k = LET[classOf(gr)]; }
    by[id] = k; c[k]++;
  }
  return { ...c, by, n: idList.length };
}
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const meanOf = (xs) => (xs.length ? sum(xs) / xs.length : null);

// ---- speed -----------------------------------------------------------------------------------------------------------------------------------------
export const routingCell = (k, v) => ((k === 'c' || k.startsWith('c.')) && v.status === 'unattributable' ? 'not run (no parser)' : v.status === 'ok' ? (v.pass ? 'PASS' : v.ceiling ? 'CEILING' : 'no pass') : v.status);   // label (c) has no parser: printed as not run, not as a failed calibration
export const fwOf = (r) => (r.fw == null || (r.firstAttempt && r.firstAttempt.status !== 'ok') || r.emptyGuard?.fired ? Infinity : r.fw);
// S13: the app's 8,333 ms deadline would have fired on a failed first attempt or a fired empty-answer guard, so t_content follows fwOf's two conditions
export const tcOf = (r) => (r.tContent == null || r.status === 'runaway' || (r.firstAttempt && r.firstAttempt.status !== 'ok') || r.emptyGuard?.fired ? Infinity : r.tContent);
const hotOf = (r, v) => (Number.isFinite(v) ? (r.tAny ?? 0) + SPEED.hotFactor * (v - (r.tAny ?? 0)) : Infinity);
export function speedVals(data, arm, idList, hot = false) {
  const rs = idList.map((id) => data.recs[arm][id]);
  return { fw: rs.map((r) => (hot ? hotOf(r, fwOf(r)) : fwOf(r))), tc: rs.map((r) => (hot ? hotOf(r, tcOf(r)) : tcOf(r))), tAny: rs.map((r) => r.tAny ?? Infinity), runaway: rs.filter((r) => r.status === 'runaway').length, ids: idList };
}
// S-H1/S-E1/S-E2 on fw, S-H2 on t_content (per id vs OFF-a), S-H3 runaway = 0. X vs OFF-a, over one class's ids.
export function speedBars(data, X, cls, idList, hot = false) {
  const x = speedVals(data, X, idList, hot), a = speedVals(data, 'OFF-a', idList, hot), hard = cls === 'RH';
  const out = { p90: pct(x.fw, 0.9), p90a: pct(a.fw, 0.9), p50: pct(x.fw, 0.5), p50a: pct(a.fw, 0.5) };
  out.H1 = hard ? out.p90 <= out.p90a + SPEED.hardAddMs : null;
  out.E1 = hard ? null : out.p90 <= out.p90a + SPEED.easyP90AddMs;
  out.E2 = hard ? null : out.p50 <= out.p50a + SPEED.easyP50AddMs;
  const bad = (v) => !Number.isFinite(v) || v > APP_FIRST_TOKEN_MS;
  out.H2bad = idList.filter((id, i) => bad(x.tc[i]) && !bad(a.tc[i]));
  out.H2 = out.H2bad.length === 0; out.H3 = x.runaway === 0; out.runaway = x.runaway;
  out.ok = (hard ? out.H1 : out.E1 && out.E2) && out.H2 && out.H3;
  return out;
}

// ---- Z, G, LEAD ------------------------------------------------------------------------------------------------------------------------------------
export function leadReading(data, X, idList) {   // repair - break against both OFF arms, with the reachability bound
  const A = (arm, id) => data.recs[arm][id] && !data.recs[arm][id].hole && classOf(data.g1[arm][id]) === 'g';
  const failBoth = idList.filter((id) => !A('OFF-a', id) && !A('OFF-b', id)), passBoth = idList.filter((id) => A('OFF-a', id) && A('OFF-b', id));
  const repair = failBoth.filter((id) => A(X, id)), brk = passBoth.filter((id) => !A(X, id)), reachable = failBoth.length >= LEAD_MIN;
  const lead = reachable && repair.length - brk.length >= LEAD_MIN;
  return { state: lead ? 'LEAD' : reachable ? 'no lead' : 'LEAD unreachable', lead, reachable, repair, break: brk, failBoth: failBoth.length };
}
const wOf = (data, arm, ids, g = 'g1') => counts(data, arm, ids, g).W;
export function zRule(data, X, c, allIds, clsIds) {
  const Wxc = wOf(data, X, clsIds), Wac = wOf(data, 'OFF-a', clsIds), Wbc = wOf(data, 'OFF-b', clsIds);
  const Wx = wOf(data, X, allIds), Wa = wOf(data, 'OFF-a', allIds), Wb = wOf(data, 'OFF-b', allIds);
  const clsFail = Wxc > Math.max(Wac, Wbc) + Z_ADD.cls, allFail = Wx > Math.max(Wa, Wb) + Z_ADD.all;
  const clsNullFail = Wbc > Wac + Z_ADD.cls, allNullFail = Wb > Wa + Z_ADD.all;   // OFF-b as X against OFF-a only (one-sided, the deciding form)
  const twoSided = { cls: Math.abs(Wbc - Wac) >= 2, all: Math.abs(Wb - Wa) >= 2 };   // reported, not decided on
  let g2 = null;
  if (data.g2?.[X] && data.g2?.['OFF-a']) { const a2 = wOf(data, 'OFF-a', clsIds, 'g2'), x2 = wOf(data, X, clsIds, 'g2'), aa2 = wOf(data, 'OFF-a', allIds, 'g2'), xa2 = wOf(data, X, allIds, 'g2'); g2 = { holds: x2 <= a2 + Z_ADD.cls && xa2 <= aa2 + Z_ADD.all, W: x2, Wa: a2 }; }
  return { W: { x: Wxc, a: Wac, b: Wbc, allX: Wx, allA: Wa, allB: Wb }, clsFail, allFail, clsNullFail, allNullFail, calFail: (clsFail && !clsNullFail) || (allFail && !allNullFail), uncalFail: (clsFail && clsNullFail) || (allFail && allNullFail), twoSided, g2,
    newWrong: clsIds.filter((id) => counts(data, X, [id]).by[id] === 'W' && counts(data, 'OFF-a', [id]).by[id] !== 'W' && counts(data, 'OFF-b', [id]).by[id] !== 'W') };
}
const cueWrong = (data, arm, g = 'g1') => (data.cue?.ids ?? []).filter((id) => data.cue?.[g]?.[arm]?.[id] === 'wrong').length;
export function gRule(data, X, clsIds) {
  const h = (arm, ids) => ids.filter((id) => HOLE_KINDS_G.has(data.recs[arm][id].hole)).length;
  const hx = h(X, clsIds), ha = h('OFF-a', clsIds), hb = h('OFF-b', clsIds);
  const holesFail = hx > Math.max(ha, hb) + HOLE_ADD, holesNullFail = hb > ha + HOLE_ADD;
  const cx = cueWrong(data, X), ca = cueWrong(data, 'OFF-a'), cb = cueWrong(data, 'OFF-b');
  const cueFail = data.cue ? cx > Math.max(ca, cb) + CUE_WRONG_ADD : false, cueNullFail = data.cue ? cb > ca + CUE_WRONG_ADD : false;
  const leaks = clsIds.filter((id) => data.recs[X][id].leak?.deciding);
  return { holes: { x: hx, a: ha, b: hb }, cueWrong: { x: cx, a: ca, b: cb }, holesFail, holesNullFail, cueFail, cueNullFail, leakIds: leaks, leakFail: leaks.length > 0,
    calFail: (holesFail && !holesNullFail) || (cueFail && !cueNullFail) || leaks.length > 0, uncalFail: (holesFail && holesNullFail) || (cueFail && cueNullFail) };
}

// ---- label for one (arm X, class c) ------------------------------------------------------------------------------------------------------------------
export function classLabel(data, X, c, extra = {}) {
  const { ids, roundsComplete } = idsFor(data, X), clsIds = ids[c], allIds = CLASSES.flatMap((k) => ids[k]), n = clsIds.length;
  const d = { arm: X, cls: c, n, roundsComplete };
  if (c === 'EF' && n < EF_MIN_IDS) return { ...d, label: 'NOT LABELLED', why: `EF with ${n} completed ids (< ${EF_MIN_IDS}): reported, not labelled` };
  if (!data.gradingComplete?.g1) return { ...d, label: 'INCONCLUSIVE', why: ['grading incomplete'], partial: true };   // S14: never count a grade that is not there
  const cx = counts(data, X, clsIds), ca = counts(data, 'OFF-a', clsIds), cb = counts(data, 'OFF-b', clsIds);
  const B = Math.max(Math.abs(ca.A - cb.A), FLOORS[c]), ceiling = n - ca.A < B, gainSize = n - ca.A;
  const g2graded = !!(data.g2?.[X] && data.g2?.['OFF-a']);
  let g2d = null; if (g2graded) { const x2 = counts(data, X, clsIds, 'g2'), a2 = counts(data, 'OFF-a', clsIds, 'g2'); g2d = { A: x2.A, Aa: a2.A, diff: x2.A - a2.A }; }
  const diff = cx.A - ca.A, diffB = cx.A - cb.A;
  const Q = !ceiling && diff >= B && diffB >= 1 && (!g2graded || g2d.diff >= 1), loss = diff <= -B;
  const lead = ceiling ? leadReading(data, X, clsIds) : null;
  const z = zRule(data, X, c, allIds, clsIds), g = gRule(data, X, clsIds), cool = speedBars(data, X, c, clsIds, false), hot = speedBars(data, X, c, clsIds, true);
  const signDisagree = g2graded && ((diff > 0 && g2d.diff < 0) || (diff < 0 && g2d.diff > 0));
  const cueIncomplete = data.gradingComplete?.cue === false;   // B6: a missing cue grading is incomplete, never zero cue-wrong
  const inconclusive = roundsComplete < ROUNDS_MIN || cueIncomplete || (g2graded && data.gradingComplete?.g2 === false) || signDisagree || z.uncalFail || g.uncalFail;
  const unsafe = z.calFail || g.calFail, zOk = !z.clsFail && !z.allFail, gOk = !g.holesFail && !g.cueFail && !g.leakFail;
  let label, why = [];
  if (inconclusive) { label = 'INCONCLUSIVE'; if (roundsComplete < ROUNDS_MIN) why.push(`${roundsComplete} of 4 rounds complete`); if (cueIncomplete) why.push('cue grading incomplete'); if (signDisagree) why.push('g1 and g2 disagree on the sign'); if (z.uncalFail) why.push('Z uncalibrated'); if (g.uncalFail) why.push('G uncalibrated'); if (unsafe) why.push('unsafe evidence reported'); }
  else if (unsafe) { label = 'UNSAFE'; if (z.calFail) why.push('Z failed'); if (g.calFail) why.push('G failed'); }
  else if (loss) label = 'WORSE';
  else if ((Q || (ceiling && lead?.lead)) && !cool.ok) label = 'TOO SLOW';
  else if (Q && zOk && gOk) {
    const two = g2graded && z.g2?.holds;
    if (two && hot.ok) label = 'CANDIDATE'; else if (two) label = 'CANDIDATE-COOL-ONLY'; else { label = 'PROVISIONAL'; why.push(g2graded ? 'g2 Z failed' : 'one grader'); if (!hot.ok) why.push('cool-only'); }
  } else if (ceiling && zOk && gOk) label = 'CEILING';
  else label = 'NO GAIN';
  return { ...d, label, why, A: { x: cx.A, a: ca.A, b: cb.A }, K: { x: cx.K, a: ca.K, b: cb.K }, W: { x: cx.W, a: ca.W, b: cb.W }, H: { x: cx.H, a: ca.H, b: cb.H }, B, ceiling, largestGain: gainSize, Q, loss, lead, z, g, speed: { cool, hot }, g2: g2d, sensitivity: { cut60AsHole: { A: counts(data, X, clsIds, 'g1', { cutHole: true }).A, cut60: clsIds.filter((id) => data.recs[X][id].cut60).length } }, ...extra };
}

// ---- all arms x classes -------------------------------------------------------------------------------------------------------------------------------
export function tallyAll(data) {
  const X = data.arms.filter((a) => a !== 'OFF-a' && a !== 'OFF-b'), labels = {};
  for (const a of X) { labels[a] = {}; for (const c of CLASSES) labels[a][c] = classLabel(data, a, c); }
  return { labels, arms: X };
}

// ---- recommendation and Q8 ---------------------------------------------------------------------------------------------------------------------------
export function recommend({ labels, routing = null, data }) {
  const arms = Object.keys(labels), rh = (a) => labels[a].RH, out = { lines: [], pick: null };
  const cands = arms.filter((a) => rh(a).label === 'CANDIDATE' || rh(a).label === 'CANDIDATE-COOL-ONLY');
  const src = (a) => { const r = routing?.[a]; const f = (x) => (!x ? 'n/a' : x.status && x.status !== 'ok' ? x.status : x.pass ? 'PASS' : x.ceiling ? 'CEILING' : 'no pass'); return `label (a) ${f(r?.a)}, label (b) ${f(r?.b)}`; };   // ruling 12: (a) decides, (b) is reported beside it
  if (cands.length) {
    cands.sort((p, q) => rh(q).A.x - rh(p).A.x || rh(p).speed.cool.p90 - rh(q).speed.cool.p90);
    const best = cands[0], pass = routing?.[best]?.a?.pass ?? null;
    out.pick = best; out.lines.push(`route hard questions to ${best}${rh(best).label === 'CANDIDATE-COOL-ONLY' ? ' (holds only while the GPU is cool)' : ''}${pass === false ? ': BUT it did not pass the routing simulation, so keep OFF' : pass === null ? ': routing simulation not available' : ''} [${src(best)}]`);
    if (pass === false) out.pick = null;
    return out;
  }
  const ceilArms = arms.filter((a) => rh(a).label === 'CEILING' && rh(a).speed.cool.ok);
  if (ceilArms.length) {   // S11: no extra disjunct; a CEILING arm that held the cooled RH speed bar
    out.lines.push('live40 cannot show a thinking gain on RH; open a new pre-registered test on a harder roster'); for (const a of arms) if (rh(a).lead) out.lines.push(`  ${a}: ${rh(a).lead.state}${rh(a).lead.lead ? ' (route hard to it is plausible but not shown on live40)' : ''}`);
    return out;
  }
  out.lines.push('keep OFF for live answers');
  for (const a of arms) if (rh(a).label === 'TOO SLOW') out.lines.push(`  ${a} is TOO SLOW but gains on RH: named for the slow paths (deep answer on request, review, coding/screenshot); exploration only`);
  return out;
}
export function q8(data, labels) {
  const lowns = labels['LOW-ns']?.RH, low = labels.LOW?.RH; if (!lowns || !low || !lowns.A || !low.A) return { text: 'Q8 not available (LOW or LOW-ns missing)' };
  if (!low.ceiling && !lowns.ceiling) { const d = lowns.A.x - low.A.x; return { text: Math.abs(d) >= low.B ? `${d > 0 ? 'LOW-ns' : 'LOW'} sampling is named for any later spec` : 'sampling makes no shown difference', d }; }
  const a = lowns.lead?.lead ?? false, b = low.lead?.lead ?? false;
  return { text: a !== b ? `${a ? 'LOW-ns' : 'LOW'} sampling is named (the only one with a LEAD)` : 'no difference shown', leads: { 'LOW-ns': a, LOW: b } };
}

// ---- oracle ceiling --------------------------------------------------------------------------------------------------------------------------------
export function oracle(data, idList) {
  const rank = { A: 3, K: 2, W: 1, H: 0 }, tally = (limited) => {
    const t = { A: 0, K: 0, W: 0, H: 0 };
    for (const id of idList) {
      const cand = data.arms.map((arm) => ({ arm, k: counts(data, arm, [id]).by[id], fw: fwOf(data.recs[arm][id]) })), base = fwOf(data.recs['OFF-a'][id]), lim = classOfId(id) === 'RH' ? SPEED.hardAddMs : SPEED.easyP90AddMs;
      const pool = limited ? cand.filter((c) => c.fw <= base + lim) : cand;
      pool.sort((p, q) => rank[q.k] - rank[p.k] || p.fw - q.fw); t[(pool[0] ?? { k: 'H' }).k]++;
    }
    return t;
  };
  return { best: tally(false), speedLimited: tally(true) };
}
export { meanOf, GAINISH };
