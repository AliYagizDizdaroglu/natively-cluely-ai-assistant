// S15: the section 12 metrics, per arm and class (ids and numbers only). Pure over the final records; VERBAL_CHECKS come from the FROZEN problems.verbal.mjs through an injected runner.
import { pathToFileURL } from 'node:url';
import { GOLDEN } from '../config.mjs';
import { pct } from './stats.mjs';
import { classOf } from './tally-core.mjs';

const fin = (xs) => xs.filter((x) => Number.isFinite(x));
const q = (xs, p) => { const v = fin(xs); return v.length ? pct(v, p) : null; };
const mean = (xs) => { const v = fin(xs); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
export const secondCues = (r) => (String(r.raw ?? '').match(/__CUES__/g) || []).length > 1;
export function offersBeforeAnswer(r) { const raw = String(r.raw ?? ''), o = raw.indexOf('__MORE__'), a = raw.indexOf(String(r.spoken ?? '').slice(0, 20)); return o >= 0 && a >= 0 && o < a; }

export function armClassMetrics(recs, grades = null) {
  const sum = (f) => recs.reduce((s, r) => s + (f(r) ?? 0), 0), prompt = sum((r) => r.promptTokens), cached = sum((r) => r.cachedTokens), fw = recs.map((r) => (r.hole ? Infinity : r.fw));
  const g = grades ? recs.map((r) => grades[r.id]).filter(Boolean) : [];
  return {
    n: recs.length, thinkTok: { p50: q(recs.map((r) => r.thinkTokAcct ?? r.thinkTokDeltas), 0.5), p90: q(recs.map((r) => r.thinkTokAcct ?? r.thinkTokDeltas), 0.9) },
    tokPerSThinking: q(recs.map((r) => r.tokPerSThinking), 0.5), tokPerSAnswering: q(recs.map((r) => r.tokPerSAnswering), 0.5), cacheHitShare: prompt + cached ? cached / (prompt + cached) : null,
    words: { p50: q(recs.map((r) => r.words), 0.5), p90: q(recs.map((r) => r.words), 0.9) }, overruns: { s8_3: fw.filter((x) => x > 8333).length, s20: fw.filter((x) => x > 20000).length, s30: fw.filter((x) => x > 30000).length },
    offersBefore: recs.filter(offersBeforeAnswer).length, secondCues: recs.filter(secondCues).length, startTempC: q(recs.map((r) => r.thermal?.start?.tempC), 0.5),
    meanCorrectness: g.length ? mean(g.map((x) => x.correctness)) : null, meanDelivery: g.length ? mean(g.map((x) => x.delivery)) : null, classes: g.length ? { g: g.filter((x) => classOf(x) === 'g').length, k: g.filter((x) => classOf(x) === 'k').length, w: g.filter((x) => classOf(x) === 'w').length } : null,
  };
}
// heat carryover: OFF-a vs OFF-b fw p50 (the two OFF arms differ only by position in the rotation) and their first-request temperatures
export function heatCarryover(data, ids) {
  const f = (arm) => ({ fwP50: q(ids.map((id) => data.recs[arm][id].fw), 0.5), tempP50: q(ids.map((id) => data.recs[arm][id].thermal?.start?.tempC), 0.5) });
  const a = f('OFF-a'), b = f('OFF-b'); return { a, b, fwDiff: a.fwP50 != null && b.fwP50 != null ? b.fwP50 - a.fwP50 : null };
}
// per-arm private-MB growth from the ledger's block-end events (after - before, summed over the arm's blocks)
export function privateGrowth(events) {
  const out = {}; for (const e of events) if (e.kind === 'block-end' && e.privateMB?.before != null && e.privateMB?.after != null) out[e.arm] = (out[e.arm] ?? 0) + (e.privateMB.after - e.privateMB.before); return out;
}
// VERBAL_CHECKS of the frozen problems.verbal.mjs over every spoken answer: { check: failCount }; a check that needs an input we do not have is counted as 'n/a'
export async function verbalFailures(recs, { load = () => import(pathToFileURL(`${GOLDEN}/problems.verbal.mjs`).href) } = {}) {
  const { VERBAL_CHECKS } = await load(), out = {};
  for (const [name, fn] of Object.entries(VERBAL_CHECKS)) {
    out[name] = 0;
    for (const r of recs) { try { if (fn({ spoken: r.spoken ?? '', sentinel: '__MORE__', raw: r.raw ?? '' }).ok === false) out[name]++; } catch { out[name] = 'n/a'; break; } }
  }
  return out;
}
// routing overall fw p50/p90 over the policy records (routing.mjs perClass already holds each class's p50/p90)
export const routingOverall = (r) => { const a = Object.values(r.perClass ?? {}); return a.length ? { fwP50: q(a.map((c) => c.fwP50), 0.5), fwP90: q(a.map((c) => c.fwP90), 0.9) } : null; };
