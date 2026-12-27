// Routing simulation (PREREG section 8): no new calls, the same records and verdicts. pi(X, L): ids labelled hard by label source L take arm X's record, all others take OFF-a's.
// The pass is judged on the ROUTED ids R_L (rev2 R1); a CEILING policy is read by LEAD; g1 Z (all 44, count form) and the cooled class speed bars (penalties included) must hold.
import { CLASSES, ROUTE_FLOOR, Z_ADD, QWEN_START_MS, classOfId } from '../config.mjs';
import { pct } from './stats.mjs';
import { counts, idsFor, leadReading, speedBars, fwOf, tcOf } from './tally-core.mjs';

// hard-id set per label source. labels = { b: {id: 'hard'|'easy'|'invalid'}, c: {...} } (null = unattributable)
export function hardSet(source, ids, labels, { invalidToX = false } = {}) {
  if (source === 'a') return ids.filter((id) => classOfId(id) === 'RH');
  if (source === 'a-prime') return ids.filter((id) => classOfId(id) !== 'RE');   // the roster marks every follow-up HARD: RH + EF
  const L = labels?.[source]; if (!L) return null;
  return ids.filter((id) => L[id] === 'hard' || (invalidToX && L[id] === 'invalid'));
}

// the policy's records, with the switch penalty on every record whose predecessor (timeline order) ran a different level
function policyRecs(data, X, routed, order, pen) {
  const out = {}, R = new Set(routed);
  order.forEach((id, i) => {
    const src = R.has(id) ? X : 'OFF-a', r = data.recs[src][id], prev = i > 0 ? (R.has(order[i - 1]) ? X : 'OFF-a') : src;
    const add = prev !== src ? (src === 'OFF-a' ? pen.OFF : pen.LOW) ?? 0 : 0;
    out[id] = add ? { ...r, fw: r.fw == null ? r.fw : r.fw + add, tContent: r.tContent == null ? r.tContent : r.tContent + add, tAny: r.tAny == null ? r.tAny : r.tAny + add, penalty: add } : r;
  });
  return out;
}

export function routeEval(data, X, source, { labels = {}, invalidToX = false, penalties = data.penalties ?? {}, usePenalty = true } = {}) {
  const { ids, roundsComplete } = idsFor(data, X), all = CLASSES.flatMap((c) => ids[c]), order = (data.order ?? all).filter((id) => all.includes(id));
  const routed = hardSet(source, all, labels, { invalidToX }); if (routed === null) return { source, X, status: 'unattributable' };
  const n = routed.length; if (!n) return { source, X, status: 'no routed ids' };
  const A = (arm) => counts(data, arm, routed).A, Ax = A(X), Aa = A('OFF-a'), Ab = A('OFF-b');
  const B = Math.max(Math.abs(Aa - Ab), ROUTE_FLOOR), ceiling = n - Aa < B;
  const lead = ceiling ? leadReading(data, X, routed) : null, gain = !ceiling && Ax - Aa >= B && Ax - Ab >= 1;
  const pen = usePenalty ? { OFF: penalties.OFF ?? 0, LOW: penalties.LOW ?? 0 } : { OFF: 0, LOW: 0 };
  const pol = policyRecs(data, X, routed, order, pen), vdata = { ...data, recs: { ...data.recs, POL: pol } };
  const W = (arm, idl) => counts(data, arm, idl).W, Wpol = W('OFF-a', all) - W('OFF-a', routed) + W(X, routed), Wa = W('OFF-a', all), Wb = W('OFF-b', all);
  const zOk = Wpol <= Math.max(Wa, Wb) + Z_ADD.all;
  const perClass = {}, speed = { cool: {}, hot: {} }; let speedOk = true, speedHotOk = true;
  for (const c of CLASSES) {
    if (!ids[c].length) continue;
    const R = new Set(routed), cls = ids[c];
    const k = { A: 0, K: 0, W: 0, H: 0 }; for (const id of cls) k[counts(data, R.has(id) ? X : 'OFF-a', [id]).by[id]]++;
    const sc = speedBars(vdata, 'POL', c, cls, false), sh = speedBars(vdata, 'POL', c, cls, true);
    perClass[c] = { ...k, fwP50: pct(cls.map((id) => fwOf(pol[id])), 0.5), fwP90: pct(cls.map((id) => fwOf(pol[id])), 0.9) }; speed.cool[c] = sc; speed.hot[c] = sh; speedOk &&= sc.ok; speedHotOk &&= sh.ok;
  }
  const waits = routed.map((id) => QWEN_START_MS + fwOf(pol[id]));
  const totals = Object.fromEntries(['A', 'K', 'W', 'H'].map((k) => [k, Object.values(perClass).reduce((s, v) => s + v[k], 0)]));
  return { source, X, status: 'ok', roundsComplete, invalidToX, nRouted: n, A: { x: Ax, a: Aa, b: Ab }, B, ceiling, gain, lead, zOk, W: { policy: Wpol, a: Wa, b: Wb }, speedOk, speedHotOk, pass: !ceiling && gain && zOk && speedOk, perClass, totals, speed, wait: { p50: pct(waits, 0.5), p90: pct(waits, 0.9) }, penalties: pen };
}

// each source, with and without the switch penalties; label (b) also with `invalid` sent to X as the second reading
export function routingAll(data, X, labels = {}) {
  const out = {};
  for (const s of ['a', 'a-prime', 'b', 'c']) {
    out[s] = routeEval(data, X, s, { labels }); out[`${s}.noPenalty`] = routeEval(data, X, s, { labels, usePenalty: false });
    if (s === 'b' || s === 'c') out[`${s}.invalidToX`] = routeEval(data, X, s, { labels, invalidToX: true });
  }
  return out;
}
