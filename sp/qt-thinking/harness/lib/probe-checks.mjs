// Phase 0 checks P0-P13 and the stop/drop rules (PREREG section 5), as PURE functions over records. The probe script (probe.mjs) runs the requests and calls these.
// Records are the askQuestion records (ids and counts only are ever reported). A check that decides something is calibrated in test/probe-checks.test.mjs on a known-pass AND a
// known-fail case.
import crypto from 'node:crypto';
import { PROBE, QCLOSE, CAP_SLACK, CAP_SLACK_C, ECAP_LOW_P90, CUT_ORDER, TEMPLATE_SHA_PREFIX, ARMS } from '../config.mjs';
import { pct, median } from './stats.mjs';
import { commonPrefixLen } from './text.mjs';

// thinking tokens of a record: predicted_n - content deltas (P6) unless P6 failed ("approximate": the delta count) or the accounting does not exist (method A)
export const tk = (rec, { approx = false } = {}) => (approx || rec.thinkTokAcct == null ? rec.thinkTokDeltas : rec.thinkTokAcct);
export const nearestP90 = (xs) => pct(xs, 0.9);

// ---- P0 ------------------------------------------------------------------------------------------------------------------------------------
// PREREG-A1 A1.1. ref = bytes of gguf-template.txt; errors = { 'V-a': decoded error text | null, ... } of the P1 attempt P1 is decided on; heldOpen = P1 is held open (criterion (a) not applied).
// /props is recorded only (propsSha), never decides. Only line, column and verdicts are reported: the snippet is never returned.
const sha256 = (x) => crypto.createHash('sha256').update(x).digest('hex').toUpperCase();
const P0_TRIGGER = { 'V-a': `${PROBE.p1Text['V-a']}: enable_thinking=false`, 'V-b': PROBE.p1Text['V-b'], 'V-c': `${PROBE.p1Text['V-c']}: enable_thinking=true` };   // p1Text plus the branch the V was designed to hit (a V-a/V-c swap must fail)
export function p0({ ref, errors = {}, heldOpen = false, props = null, expectedPrefix = TEMPLATE_SHA_PREFIX }) {
  const pt = props?.chat_template, propsSha = typeof pt === 'string' && pt ? sha256(pt).slice(0, 8) : null;
  const refSha = sha256(ref);
  if (!refSha.startsWith(expectedPrefix.toUpperCase())) return { status: 'fail', sha: refSha.slice(0, 8), propsSha, why: 'reference gguf-template.txt is not the FA5C7FB0 template (harness error)' };
  const lines = Buffer.from(ref).toString('utf8').split('\n'), perV = {};
  for (const k of Object.keys(P0_TRIGGER)) {
    const m = typeof errors[k] === 'string' ? errors[k].match(/at line (\d+), column (\d+) in source:\n([^\n]*)\n/) : null; if (!m) continue;
    const L = +m[1], C = +m[2], seg = m[3].replace(/^\.\.\./, '').replace(/\.\.\.$/, '').split('↵').at(-1), line = lines[L - 1] ?? '';
    const a = heldOpen ? 'not applied' : line.includes(P0_TRIGGER[k]), b = seg.length > 0 && line.includes(seg), c = line[C - 1] === '(' && line.slice(0, C - 1).endsWith('raise_exception');
    perV[k] = { line: L, col: C, a, b, c, pass: (a === 'not applied' || a) && b && c };
  }
  const vs = Object.values(perV), base = { sha: refSha.slice(0, 8), propsSha, heldOpen };
  if (!vs.length) return { status: 'unverified', ...base, why: 'no V error carries a line:col' };
  return vs.every((v) => v.pass) ? { status: 'pass', ...base, perV } : { status: 'fail', ...base, perV, why: 'a V error does not match the GGUF template at its line and column' };
}

// ---- P1 ------------------------------------------------------------------------------------------------------------------------------------
// vs: {'V-a': res, 'V-b': res, 'V-c': res} from client.raw with matchers = the three template strings. off / fb: results of OFF-a and F-b (200 + content expected).
export const hasContent200 = (r) => r?.status === 'ok' && (r.nContent ?? 0) > 0;
const noErrText = (r) => !r?.errMatch || Object.values(r.errMatch).every((v) => v === false);
export function p1Classify(vs, off) {
  const out = {};
  for (const k of Object.keys(PROBE.p1)) {
    const r = vs[k];
    out[k] = hasContent200(r) ? '200' : r.status === 'ok' ? 'infra' : r.status === 'error' ? (r.errMatch?.[PROBE.p1Text[k]] === true ? 'match' : 'other-text') : 'infra';
    out[`${k}-http`] = r.status === 'error' && /^HTTP /.test(r.errClass ?? '');
  }
  out.offOk = hasContent200(off) && noErrText(off);   // the calibration of the matcher: OFF-a returns 200, content, and no error text
  return out;
}
// attempt 1 or 2. Returns verdict: pass | stop | rerun | held-open.
export function p1Decide({ vs, off, fb, attempt = 1 }) {
  const c = p1Classify(vs, off);
  if (Object.keys(PROBE.p1).some((k) => c[k] === '200')) return { verdict: 'stop', why: 'a conflicting/unknown kwargs request returned 200: the kwargs do not reach the template', c };
  if (!c.offOk) return attempt === 1 ? { verdict: 'rerun', why: 'OFF-a did not return clean 200 content (matcher calibration)', c } : { verdict: 'stop', why: 'OFF-a calibration failed twice', c };
  if (Object.keys(PROBE.p1).every((k) => c[k] === 'match')) return { verdict: 'pass', c };
  if (attempt === 1) return { verdict: 'rerun', why: 'a V was refused with other text or infra: harness fix and one rerun', c };
  const allHttp = Object.keys(PROBE.p1).every((k) => c[`${k}-http`]);
  if (allHttp && hasContent200(off) && hasContent200(fb)) return { verdict: 'held-open', why: 'three HTTP errors without the template text; decided on P9', c };
  return { verdict: 'stop', why: 'refused for another reason twice', c };
}
export const p1Final = (d, p9pass) => (d.verdict !== 'held-open' ? d : p9pass ? { verdict: 'pass', note: 'refused, template text unverified', c: d.c } : { verdict: 'stop', why: 'P1 held open and P9 failed', c: d.c });

// ---- P4 ------------------------------------------------------------------------------------------------------------------------------------
// reference-exceeds count: prompts where the uncapped reference thought more than N + T_msg + 4
const lim = (N, Tmsg, method) => (method === 'C' ? N + CAP_SLACK_C : N + Tmsg + CAP_SLACK);
export const endsWithQclose = (reasoning) => String(reasoning ?? '').trimEnd().endsWith(QCLOSE.trimEnd());
// mechanism proof for ONE record whose cap bound. ref = the same prompt's uncapped reference record at the same effort (A needs its prompt token count).
export function mechanismOk(method, rec, ref, N) {
  if (method === 'S') return endsWithQclose(rec.reasoning);
  if (method === 'C') { const c = rec.cap?.ctl; return !!c && c.success === true && c.tResp != null && rec.tContent != null && c.tResp <= rec.tContent; }
  if (method === 'A') { const p2 = rec.cap?.phase2; const p1 = ref ? (ref.promptTokens ?? 0) + (ref.cachedTokens ?? 0) : null; return !!p2 && p1 != null && p2.cachedTokens != null && p2.cachedTokens >= p1 + N - 4; }
  return false;
}
const bound = (rec, N, o) => tk(rec, o) >= N;
// (i) + (iii) over one set of capped records (id -> rec); refs = id -> uncapped reference record
export function capHolds({ method, N, Tmsg, caps, refs, approx = false }) {
  const o = { approx }, ids = Object.keys(caps), L = lim(N, Tmsg, method), why = [];
  const iOk = ids.every((id) => { const r = caps[id]; const ok = tk(r, o) <= L && r.status === 'ok' && r.nContent > 0 && r.finish === 'stop' && !r.leak?.tags; if (!ok) why.push(`i:${id}`); return ok; });
  const boundIds = ids.filter((id) => bound(caps[id], N, o));
  const mech = boundIds.map((id) => mechanismOk(method, caps[id], refs?.[id], N));
  const iiiOk = boundIds.length > 0 && mech.every(Boolean); if (!iiiOk) why.push(boundIds.length ? 'iii:mechanism' : 'iii:no-bound-record');
  return { i: iOk, iii: iiiOk, boundIds, why };
}
export const bindingIds = ({ N, Tmsg, method, refs, approx = false }) => Object.keys(refs).filter((id) => tk(refs[id], { approx }) > lim(N, Tmsg, method));
// mutant calibration for ONE N: the cap fields removed; it must FAIL (i) on >= 1 prompt where (ii) binds, and FAIL (iii)
export function mutantCheck({ method, N, Tmsg, mutants, refs, approx = false }) {
  const bind = bindingIds({ N, Tmsg, method, refs, approx });
  if (!bind.length) return { applicable: false, calibrated: true };   // nothing binds at this N: the arm is dropped anyway, nothing to calibrate
  const r = capHolds({ method, N, Tmsg, caps: mutants, refs, approx });
  const failsI = bind.every((id) => mutants[id] && !capHolds({ method, N, Tmsg, caps: { [id]: mutants[id] }, refs, approx }).i);   // on every binding prompt, not on one
  return { applicable: true, failsI, failsIII: !r.iii, calibrated: failsI && !r.iii };
}
// one method over all N. sets[N] = { low: {caps, refs}, high?: {caps, refs} }  (high = the re-run at effort high read against HIGH). mutants[N] = id -> rec.
export function p4Method({ method, Tmsg, sets, mutants, mutantsHigh = null, redundant = [], approx = false }) {
  const per = {}; let anyII = false, allOk = true, calibrated = true; const kept = [];
  for (const N of Object.keys(sets).map(Number)) {
    if (redundant.includes(N)) { per[N] = { dropped: 'redundant' }; continue; }
    const s = sets[N];
    let use = { ...s.low, effort: 'low' }, bind = bindingIds({ N, Tmsg, method, refs: s.low.refs, approx });
    if (bind.length < PROBE.p4.minBinding && s.high) { const b2 = bindingIds({ N, Tmsg, method, refs: s.high.refs, approx }); if (b2.length >= PROBE.p4.minBinding) { use = { ...s.high, effort: 'high' }; bind = b2; } }
    if (bind.length < PROBE.p4.minBinding) { per[N] = { dropped: 'cap unproven at N', binding: bind.length }; continue; }
    const h = capHolds({ method, N, Tmsg, caps: use.caps, refs: use.refs, approx }), m = mutantCheck({ method, N, Tmsg, mutants: (use.effort === 'high' ? mutantsHigh?.[N] : null) ?? mutants?.[N] ?? {}, refs: use.refs, approx });
    per[N] = { effort: use.effort, binding: bind.length, i: h.i, iii: h.iii, ii: true, mutant: m, why: h.why }; kept.push(N); anyII = true;
    if (!h.i || !h.iii) allOk = false; if (!m.calibrated) calibrated = false;
  }
  return { method, per, kept, pass: anyII && allOk && calibrated, calibrated, anyII, allOk };
}

// ---- E_cap, redundancy -------------------------------------------------------------------------------------------------------------------
export const chooseEcap = (lowRecs, o) => (nearestP90(Object.values(lowRecs).map((r) => tk(r, o))) <= ECAP_LOW_P90 ? 'high' : 'low');
// a CAP-N arm whose E_cap reference never exceeded N over the probe prompts (nearest-rank p90 over 5 = the max) is dropped as "would not bind"
export const redundantCaps = (refRecs, o) => { const p = nearestP90(Object.values(refRecs).map((r) => tk(r, o))); return Object.entries(ARMS).filter(([, a]) => a.cap).map(([n, a]) => [n, a.cap]).filter(([, N]) => p <= N).map(([n]) => n); };

// ---- P5 ------------------------------------------------------------------------------------------------------------------------------------
// blocks: arm -> array of 5 recs in request order. hit = prompt_n <= 4,000. requests 2-5 only (the first of a block is the priming-warmed first prompt).
export function p5Blocks(blocks) {
  const hits = Object.fromEntries(Object.entries(blocks).map(([a, recs]) => [a, recs.slice(1).filter((r) => r.promptTokens != null && r.promptTokens <= PROBE.p5HitPromptN).length]));
  const base = hits['OFF-a'] ?? 0;
  return { hits, perArm: Object.fromEntries(Object.entries(hits).map(([a, h]) => [a, { hits: h, ok: h >= base - PROBE.p5HitMargin }])) };
}
// switch sequence recs [OFF, LOW, OFF, LOW, OFF]; hitsBlock = { OFF: recs of OFF-a block requests 2-5, LOW: recs of LOW block requests 2-5 } (only the hits count)
export function p5Switch({ seq, blocks }) {
  const hitT = (arm) => (blocks[arm] ?? []).slice(1).filter((r) => r.promptTokens <= PROBE.p5HitPromptN && r.tAny != null).map((r) => r.tAny);
  const med = (xs) => (xs.length ? median(xs) : null), d = (a, b) => (a == null || b == null ? null : a - b);
  const t = (i) => seq[i]?.tAny ?? null;
  const swOff = [t(2), t(4)].filter((x) => x != null), swLow = [t(1), t(3)].filter((x) => x != null);
  return { penaltyOFF: d(med(swOff), med(hitT('OFF-a'))), penaltyLOW: d(med(swLow), med(hitT('LOW'))), promptN: seq.map((r) => r.promptTokens), tAny: seq.map((r) => r.tAny) };
}

// ---- P6 ------------------------------------------------------------------------------------------------------------------------------------
export function p6(recs) {
  const ev = recs.filter((r) => r.status === 'ok' && r.evalTokens != null && r.thinkTokAcct != null);
  const off = ev.filter((r) => r.nReasoning === 0), th = ev.filter((r) => r.nReasoning > 0);
  const okOff = off.filter((r) => Math.abs(r.evalTokens - r.nContent) <= PROBE.p6.offTol).length, okTh = th.filter((r) => Math.abs(r.evalTokens - (r.nReasoning + r.nContent)) <= PROBE.p6.thinkTol).length;
  const fOff = off.length ? okOff / off.length : null, fTh = th.length ? okTh / th.length : null;
  const pass = (fOff == null || fOff >= PROBE.p6.frac) && (fTh == null || fTh >= PROBE.p6.frac) && ev.length > 0;
  return { pass, approx: !pass, off: { n: off.length, ok: okOff }, think: { n: th.length, ok: okTh } };
}

// ---- P7 / P8 / P9 ------------------------------------------------------------------------------------------------------------------------
export const p7 = (rec) => ({ pass: rec.finish === 'length' && (rec.nContent ?? 0) === 0 });
export function p8(recs) {
  const think = recs.filter((r) => r.arm !== 'OFF-a' && r.arm !== 'OFF-b' && r.status !== 'hang' && r.status !== 'error'), off = recs.filter((r) => r.arm === 'OFF-a' || r.arm === 'OFF-b');
  const bad = [...think.filter((r) => !(r.thinkChars > 0) || r.leak?.tags).map((r) => `${r.arm}:${r.id}`), ...off.filter((r) => r.thinkChars > 0).map((r) => `${r.arm}:${r.id}`)];
  return { pass: bad.length === 0, bad, headSpan: recs.filter((r) => r.leak?.headSpan > 0).length };
}
export function p9(low, high, o) {   // id -> rec
  const ids = Object.keys(low).filter((id) => high[id]);
  const lt = ids.map((id) => tk(low[id], o)), ht = ids.map((id) => tk(high[id], o));
  const wins = ids.filter((id, i) => lt[i] < ht[i]).length, ml = median(lt), mh = median(ht), ratio = ml > 0 ? mh / ml : (mh > 0 ? Infinity : 0);
  return { pass: wins >= PROBE.p9.minPrompts && ratio >= PROBE.p9.medianRatio, wins, n: ids.length, ratio };
}

// ---- P10 / P11 -----------------------------------------------------------------------------------------------------------------------------
// perArmMs: arm -> mean (request wall + cooling wait) ms. keptArms in cut order applied until the estimate fits.
export function p10({ perArmMs, keptArms, nIds = 44, rounds = 4, primeMs = 3000, loadMs = 0, maxH = PROBE.p10MaxH }) {
  const est = (arms) => (arms.reduce((s, a) => s + perArmMs[a] * nIds, 0) + primeMs * rounds * arms.length + loadMs) / 3600000;
  let arms = [...keptArms]; const cuts = [];
  for (const c of CUT_ORDER) { if (est(arms) <= maxH) break; if (arms.includes(c)) { arms = arms.filter((a) => a !== c); cuts.push(c); } }
  return { estimateH: est(keptArms), finalH: est(arms), arms, cuts, fits: est(arms) <= maxH };
}
export function p11({ vramPeakMiB, privateAfterLoadMB, privateMaxMB, R }) {
  const growth = privateMaxMB - privateAfterLoadMB;
  return { vramOk: vramPeakMiB == null ? null : vramPeakMiB <= PROBE.p11.vramMiB, growthMB: growth, R: growth > PROBE.p11.privateGrowthMB ? privateMaxMB + PROBE.p11.privateGrowthMB : R, replaced: growth > PROBE.p11.privateGrowthMB };
}

// ---- P12 -----------------------------------------------------------------------------------------------------------------------------------
export function p12(aTexts, bTexts) {   // id -> spoken text
  const ids = Object.keys(aTexts).filter((id) => id in bTexts);
  const differ = ids.filter((id) => aTexts[id] !== bTexts[id]).length;
  const prefixOk = ids.filter((id) => { const m = Math.min(aTexts[id].length, bTexts[id].length); return m > 0 && commonPrefixLen(aTexts[id], bTexts[id]) / m < PROBE.p12.prefixFrac; }).length;
  return { pass: differ >= PROBE.p12.minDiffer && prefixOk >= PROBE.p12.minDiffer, differ, prefixOk, n: ids.length };
}
export const p12Decide = (first, second) => (first.pass ? { verdict: 'pass', seedFallback: false } : second == null ? { verdict: 'seed-fallback', seedFallback: true } : second.pass ? { verdict: 'pass-with-seeds', seedFallback: true } : { verdict: 'stop', seedFallback: true, why: 'the noise control cannot be made' });

// ---- the stop / drop rules, mechanically ------------------------------------------------------------------------------------------------------
// in: { p0, p1 (final verdict), low, high, xhigh (id->rec), highRunaway, p8, p9, p12 (decision), p4 (chosen method result or null), Ecap, redundant }
export function stopDrop(x) {
  const stops = [], drops = [], notes = [];
  if (x.p0?.status === 'fail') stops.push('P0: the template differs from the GGUF extract');
  if (x.p1?.verdict === 'stop') stops.push(`P1: ${x.p1.why}`);
  if (x.low && Object.values(x.low).length && Object.values(x.low).every((r) => tk(r, { approx: x.approx }) === 0)) stops.push('LOW gave 0 thinking tokens on all probe prompts: thinking cannot be switched on this way');
  if (x.p8 && !x.p8.pass) stops.push(`P8: thinking text lands in the content or reasoning is missing (${x.p8.bad.length} records)`);
  if (x.p12?.verdict === 'stop') stops.push('P12: the noise control cannot be made');
  if (x.p9 && !x.p9.pass) { drops.push('HIGH'); notes.push('effort levels collapse on b13016'); }
  if ((x.highRunaway ?? 0) >= PROBE.runawayStop && !drops.includes('HIGH')) drops.push('HIGH');
  if (x.p4 == null) { for (const a of ['CAP-64', 'CAP-192', 'CAP-512']) drops.push(a); notes.push('no cap method passed P4: the CAP arms are dropped'); }
  else for (const a of ['CAP-64', 'CAP-192', 'CAP-512']) { const N = ARMS[a].cap, per = x.p4.per[N]; if (!per || per.dropped || (x.redundant ?? []).includes(a)) drops.push(a); }
  return { stops, drops: [...new Set(drops)], notes };
}
