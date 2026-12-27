// Synthetic tally data for the C11 cases: 44 ids (RE 20, RH 18, EF 6), 4 rounds from the real round dealer, grades from letters, speeds from a spec. No real text anywhere.
import { makeRounds } from '../lib/schedule.mjs';
import { SEEDS } from '../config.mjs';

export const IDS = { RE: Array.from({ length: 20 }, (_, i) => `RE${String(i + 1).padStart(2, '0')}`), RH: Array.from({ length: 18 }, (_, i) => `RH${String(i + 1).padStart(2, '0')}`), EF: Array.from({ length: 6 }, (_, i) => `EF${String(i + 1).padStart(2, '0')}`) };
export const ROUNDS = makeRounds(IDS, SEEDS.rounds);
export const roundOf = Object.fromEntries(ROUNDS.flatMap((r, i) => r.map((id) => [id, i])));
export const idsInRounds = (cls, rs) => IDS[cls].filter((id) => rs.includes(roundOf[id]));
export const CUE_IDS = [...IDS.RE.slice(0, 7), ...IDS.RH.slice(0, 14), ...IDS.EF.slice(0, 2)];
export const L = (a, k = 0, w = 0, h = 0) => 'A'.repeat(a) + 'K'.repeat(k) + 'W'.repeat(w) + 'H'.repeat(h);   // letters in id order
const GR = { A: { correctness: 2, on_topic: 2, delivery: 2 }, K: { correctness: 1, on_topic: 2, delivery: 1 }, W: { correctness: 0, on_topic: 2, delivery: 1 } };
const SPEED0 = { fw: 1000, tAny: 300, tContent: 600 };
const letterOf = (spec, c, id, i) => (typeof spec === 'function' ? spec(id, c, i) : typeof spec === 'string' ? spec[i] : 'A');

// arms: { name: { RH, RE, EF (string | fn(id,c,i) -> letter), speed, speedByClass, g2 (letters source or true), cueWrong, rounds, hole: 'empty', leak: [ids], runaway: [ids], cut60: [ids] } }
export function mk(arms, { gradingComplete = { g1: true, g2: true } } = {}) {
  const data = { arms: Object.keys(arms), ids: IDS, roundOf, recs: {}, rounds: {}, g1: {}, g2: {}, cue: { ids: CUE_IDS, g1: {}, g2: {} }, gradingComplete, order: Object.values(ROUNDS).flat(), penalties: { OFF: 0, LOW: 0 } };
  for (const [arm, s] of Object.entries(arms)) {
    data.recs[arm] = {}; data.g1[arm] = {}; data.rounds[arm] = s.rounds ?? [0, 1, 2, 3];
    for (const c of ['RE', 'RH', 'EF']) IDS[c].forEach((id, i) => {
      const k = letterOf(s[c], c, id, i), sp = { ...SPEED0, ...(s.speed ?? {}), ...(s.speedByClass?.[c] ?? {}) };
      const rec = { arm, id, cls: c, status: 'ok', hole: null, fw: sp.fw, tAny: sp.tAny, tContent: sp.tContent, total: sp.fw + 500, cut60: false, spoken: 'x', leak: { deciding: false }, firstAttempt: { status: 'ok' }, round: roundOf[id] };
      if (k === 'H') rec.hole = s.hole ?? 'empty'; else data.g1[arm][id] = { ...GR[k] };
      if (s.runaway?.includes(id)) { rec.status = 'runaway'; rec.hole = 'runaway'; rec.fw = null; rec.tContent = null; delete data.g1[arm][id]; }
      if (s.leak?.includes(id)) rec.leak = { deciding: true };
      if (s.cut60?.includes(id)) rec.cut60 = true;
      data.recs[arm][id] = rec;
    });
    data.cue.g1[arm] = Object.fromEntries(CUE_IDS.map((id, i) => [id, i < (s.cueWrong ?? 0) ? 'wrong' : 'good']));
    if (s.g2) {
      data.g2[arm] = {}; const src = s.g2 === true ? s : { ...s, ...s.g2 };
      for (const c of ['RE', 'RH', 'EF']) IDS[c].forEach((id, i) => { const k = letterOf(src[c], c, id, i); if (k !== 'H' && data.recs[arm][id] && !data.recs[arm][id].hole) data.g2[arm][id] = { ...GR[k] }; });
      data.cue.g2[arm] = data.cue.g1[arm];
    }
  }
  return data;
}
// the usual trio: OFF-a, OFF-b and one arm X; other classes all acceptable unless given
export const trio = (a, b, x, extra = {}) => mk({ 'OFF-a': { RE: L(20), EF: L(6), ...a }, 'OFF-b': { RE: L(20), EF: L(6), ...b }, X: { RE: L(20), EF: L(6), ...x } }, extra);
// a copy of an arm's grades as another arm
export const copyOf = (a) => ({ ...a });
