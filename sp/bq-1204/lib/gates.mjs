// bq-1204 gates, PREREG revision 3. Pure functions: plain data in, {state, numbers} out. tally.mjs loads files and calls these.
// States: PASS | KEEP | INCONCLUSIVE | UNDECIDED (data missing/invalid) | FAIL (informational gates C1/G1/L1 only).
// Rules that mirror sim-gates.mjs (Q1 two-level bootstrap, W1 binomial, W2, category flag): same thresholds and the same
// resampling structure; the percentile rule is r3's nearest rank (PREREG says the simulation was not rerun for it).
import { rng, quantileSorted, p90, p10, median, binomTailGE, signTestTwoSided, chiSquareSf } from './stats.mjs';

export const ROSTERS = ['b1', 'h40d', 's50m'];
export const DEADLINE_MS = 8333;
export const SPOKEN_WORD_BUDGET = 70;

export const classOf = ({ correctness, on_topic }) => (correctness === 0 || on_topic === 0 ? 'w' : correctness === 2 && on_topic === 2 ? 'g' : 'k');

// One (model, repeat, roster) file: verdicts joined to the roster's FULL id list. No verdict = wrong, `missing:<reason>`.
export function buildFile(roster, verdicts, reasons = {}) {
  const ids = new Set(roster.ids), classes = {}, missing = {};
  for (const [k, v] of Object.entries(verdicts)) {
    if (!ids.has(k)) throw new Error(`unknown verdict key (not in the roster): ${k}`);
    const c = Number(v?.correctness), o = Number(v?.on_topic);
    if (!Number.isFinite(c) || !Number.isFinite(o) || ![0, 1, 2].includes(c) || ![0, 1, 2].includes(o)) throw new Error(`unreadable verdict for ${k}`);
    classes[k] = classOf({ correctness: c, on_topic: o });
  }
  for (const id of roster.ids) if (!(id in classes)) missing[id] = `missing:${['hang', 'error', 'empty'].includes(reasons[id]) ? reasons[id] : 'other'}`;
  if (Object.keys(classes).length + Object.keys(missing).length !== roster.ids.length) throw new Error('verdicts + missing != roster n');
  return { classes, missing };
}

// ---- categories (PREREG 2.3) -------------------------------------------------------------------------------------------
const lv = (m, ...l) => l.includes(m.level);
export const CATEGORY_DEFS = {
  'easy': (r, m) => r === 'b1' && m.class === 'E',
  'hard main': (r, m) => r === 'b1' && m.class === 'H',
  'follow-up': (r, m) => (r === 'b1' ? ['QF', 'AF'].includes(m.class) : lv(m, 'followup')),
  'reasoning': (r, m) => (r === 'b1' ? m.class === 'H' : lv(m, 'reasoning')),
  'coding': (r, m) => r !== 'b1' && (lv(m, 'coding', 'codingHeavy', 'sql') || (r === 'h40d' && m.topic === 'Algorithms & data structures, spoken')),
  'design/cloud': (r, m) => r !== 'b1' && lv(m, 'design', 'cloud'),
  'b1': (r) => r === 'b1', 'h40d': (r) => r === 'h40d', 's50m': (r) => r === 's50m',
};
export const CATEGORY_SIZES = { easy: 20, 'hard main': 9, 'follow-up': 46, reasoning: 30, coding: 13, 'design/cloud': 15, b1: 43, h40d: 44, s50m: 39 };
export function categoryMembers(rosters) {
  const out = {};
  for (const [name, pred] of Object.entries(CATEGORY_DEFS)) out[name] = ROSTERS.flatMap((r) => rosters[r].ids.filter((id) => pred(r, rosters[r].meta[id] || {})).map((id) => ({ roster: r, id })));
  return out;
}

// ---- matched repeats (PREREG 2.1, r3) ----------------------------------------------------------------------------------
// files: {model:'B'|'Q', repeat, mode:'NAT'|'ER', roster, ...}. Complete repeat = all three rosters present. If counts differ:
// (1) exactly one model lacks its ER repeat -> the other model's ER repeat is dropped first; (2) the model with more drops
// its extra repeats, latest first.
export function matchRepeats(files) {
  const complete = { B: [], Q: [] }, er = new Set();
  for (const f of files) if (f.mode === 'ER') er.add(f.repeat);
  for (const m of ['B', 'Q']) {
    const by = new Map(); for (const f of files) if (f.model === m) (by.get(f.repeat) ?? by.set(f.repeat, new Set()).get(f.repeat)).add(f.roster);
    complete[m] = [...by].filter(([, s]) => ROSTERS.every((r) => s.has(r))).map(([r]) => r).sort((a, b) => a - b);
  }
  const all = { B: complete.B.slice(), Q: complete.Q.slice() }, dropped = { B: [], Q: [] };
  if (complete.B.length !== complete.Q.length) {
    const lacks = (m) => er.size > 0 && !complete[m].some((r) => er.has(r));
    if (lacks('B') !== lacks('Q')) { const o = lacks('B') ? 'Q' : 'B'; for (const r of complete[o].filter((x) => er.has(x))) { complete[o] = complete[o].filter((x) => x !== r); dropped[o].push(r); } }
    for (const m of ['B', 'Q']) { const o = m === 'B' ? 'Q' : 'B'; while (complete[m].length > complete[o].length) dropped[m].push(complete[m].pop()); }
  }
  return { B: complete.B, Q: complete.Q, dropped, complete: all };
}

// ---- quality (PREREG 2.1, 1.7) -----------------------------------------------------------------------------------------
function bootD(strata, gB, gQ, R, nboot, seed) {
  const rnd = rng(seed), out = new Float64Array(nboot), rb = new Int32Array(R), rq = new Int32Array(R);
  for (let b = 0; b < nboot; b++) {
    for (let k = 0; k < R; k++) { rb[k] = Math.floor(rnd() * R); rq[k] = Math.floor(rnd() * R); }
    let s = 0, cnt = 0;
    for (const st of strata) for (let j = 0; j < st.length; j++) {
      const i = st[Math.floor(rnd() * st.length)]; let a = 0, c = 0;
      for (let k = 0; k < R; k++) { a += gB[rb[k]][i]; c += gQ[rq[k]][i]; }
      s += (a - c) / R; cnt++;
    }
    out[b] = 43 * s / cnt;
  }
  return out.sort();
}
const ci = (bs) => ({ p05: quantileSorted(bs, 0.05), p10: quantileSorted(bs, 0.10), p30: quantileSorted(bs, 0.30), p90: quantileSorted(bs, 0.90), p95: quantileSorted(bs, 0.95) });

export function computeQuality({ rosters, files, nboot = 10000, seed = 1204 }) {
  const match = matchRepeats(files), R = Math.min(match.B.length, match.Q.length);
  const qIdx = [], qRef = []; // global question list
  for (const r of ROSTERS) for (const id of rosters[r].ids) { qIdx.push(qRef.length); qRef.push({ roster: r, id }); }
  const NQ = qRef.length, offset = {}; { let o = 0; for (const r of ROSTERS) { offset[r] = o; o += rosters[r].ids.length; } }
  const fileOf = (m, rep, r) => files.find((f) => f.model === m && f.repeat === rep && f.roster === r);
  const res = { R, matched: { B: match.B, Q: match.Q }, dropped: match.dropped, NQ };
  const perFile = [];
  for (const f of files) {
    const v = Object.values(f.classes); perFile.push({ tag: f.tag, model: f.model, repeat: f.repeat, mode: f.mode, roster: f.roster, good: v.filter((c) => c === 'g').length, weak: v.filter((c) => c === 'k').length, wrong: v.filter((c) => c === 'w').length + Object.keys(f.missing).length, missing: Object.keys(f.missing).length });
  }
  res.perFile = perFile;
  if (R === 0) return { ...res, D: NaN };
  // per model: [repeatIdx][q] good / wrong indicators over the matched repeats
  const ind = { B: { g: [], w: [] }, Q: { g: [], w: [] } };
  for (const m of ['B', 'Q']) for (const rep of match[m]) {
    const g = new Uint8Array(NQ), w = new Uint8Array(NQ);
    for (const r of ROSTERS) { const f = fileOf(m, rep, r); rosters[r].ids.forEach((id, k) => { const c = f.classes[id]; if (c === 'g') g[offset[r] + k] = 1; if (c === undefined || c === 'w') w[offset[r] + k] = 1; }); }
    ind[m].g.push(g); ind[m].w.push(w);
  }
  const mean = (arr, i) => arr.reduce((a, x) => a + x[i], 0) / arr.length;
  const gBar = { B: qIdx.map((i) => mean(ind.B.g, i)), Q: qIdx.map((i) => mean(ind.Q.g, i)) };
  const d = qIdx.map((i) => gBar.B[i] - gBar.Q[i]);
  res.D = 43 * d.reduce((a, b) => a + b, 0) / NQ;
  const wrongCount = (m, idxs) => idxs.reduce((a, i) => a + ind[m].w.reduce((s, x) => s + x[i], 0), 0);
  const stable = (m, idxs) => idxs.filter((i) => ind[m].w.reduce((s, x) => s + x[i], 0) > ind[m].w.length / 2).length;
  res.W = { B: wrongCount('B', qIdx), Q: wrongCount('Q', qIdx) };
  res.SW = { B: stable('B', qIdx), Q: stable('Q', qIdx) };
  const strataOf = (idxs) => ROSTERS.map((r) => idxs.filter((i) => qRef[i].roster === r)).filter((s) => s.length);
  res.ci = ci(bootD(strataOf(qIdx), ind.B.g, ind.Q.g, R, nboot, seed));
  // categories
  res.categories = {};
  for (const [name, mem] of Object.entries(categoryMembers(rosters))) {
    const idxs = mem.map((x) => offset[x.roster] + rosters[x.roster].ids.indexOf(x.id));
    res.categories[name] = { n: idxs.length, D: 43 * idxs.reduce((a, i) => a + d[i], 0) / idxs.length, W: { B: wrongCount('B', idxs), Q: wrongCount('Q', idxs) },
      SW: { B: stable('B', idxs), Q: stable('Q', idxs) }, ci: ci(bootD(strataOf(idxs), ind.B.g, ind.Q.g, R, nboot, seed)) };
  }
  // sign test, over-dispersion, drift, ER effect (reported only)
  const bGt = d.filter((x) => x > 1e-12).length, qGt = d.filter((x) => x < -1e-12).length;
  res.sign = { bGt, qGt, p: signTestTwoSided(bGt, qGt) };
  res.chi = {};
  for (const m of ['B', 'Q']) {
    const fs = files.filter((f) => f.model === m && match[m].includes(f.repeat)), rate = {};
    for (const r of ROSTERS) { const rf = fs.filter((f) => f.roster === r); rate[r] = rf.reduce((a, f) => a + Object.values(f.classes).filter((c) => c === 'g').length, 0) / (rf.length * rosters[r].ids.length); }
    let x2 = 0; for (const f of fs) { const n = rosters[f.roster].ids.length, p = rate[f.roster]; if (p > 0 && p < 1) x2 += (Object.values(f.classes).filter((c) => c === 'g').length - n * p) ** 2 / (n * p * (1 - p)); }
    const df = fs.length - ROSTERS.length; res.chi[m] = df >= 1 ? { chi2: x2, df, p: chiSquareSf(x2, df) } : null;
  }
  res.drift = {}; res.erEffect = {};
  for (const m of ['B', 'Q']) {
    res.drift[m] = match.complete[m].map((rep) => ({ repeat: rep, goodPer43: 43 * ROSTERS.reduce((a, r) => a + Object.values(fileOf(m, rep, r).classes).filter((c) => c === 'g').length, 0) / NQ }));
    const rate = (reps) => reps.length ? reps.reduce((a, rep) => a + ROSTERS.reduce((s, r) => s + Object.values(fileOf(m, rep, r).classes).filter((c) => c === 'g').length, 0), 0) / (reps.length * NQ) : null;
    const isEr = (rep) => fileOf(m, rep, 'b1').mode === 'ER';
    res.erEffect[m] = { er: rate(match[m].filter(isEr)), nat: rate(match[m].filter((x) => !isEr(x))) };
  }
  res.perQuestion = Object.fromEntries(qRef.map((q, i) => [`${q.roster}/${q.id}`, { B: ind.B.g.map((g, k) => (g[i] ? 'g' : ind.B.w[k][i] ? 'w' : 'k')).join(''), Q: ind.Q.g.map((g, k) => (g[i] ? 'g' : ind.Q.w[k][i] ? 'w' : 'k')).join('') }]));
  return res;
}

// ---- quality gates (3.1, 3.3) ------------------------------------------------------------------------------------------
export function qualityGates(q, { g1ok }) {
  const decided = q.R >= 3 && g1ok;
  const U = (why) => ({ state: 'UNDECIDED', why });
  const why = q.R < 3 ? `matched R = ${q.R} < 3` : 'G1 calibration failed';
  const g = { R: { state: q.R >= 3 ? 'PASS' : 'INCONCLUSIVE', matched: q.R } };
  if (!decided) { for (const k of ['Q1', 'W1', 'W2', 'cat']) g[k] = U(why); return g; }
  const { p30, p95 } = q.ci;
  g.Q1 = { state: p95 < -3 ? 'KEEP' : p30 >= -3 ? 'PASS' : 'INCONCLUSIVE', D: q.D, p30, p95 };
  const wp = binomTailGE(q.W.B, q.W.B + q.W.Q);
  g.W1 = { state: wp < 0.05 ? 'KEEP' : q.W.B <= q.W.Q + 5 ? 'PASS' : 'INCONCLUSIVE', WB: q.W.B, WQ: q.W.Q, p: wp };
  g.W2 = { state: q.SW.B >= q.SW.Q + 2 ? 'KEEP' : 'PASS', SWB: q.SW.B, SWQ: q.SW.Q };
  const hits = Object.entries(q.categories).filter(([, c]) => c.n >= 10 && (c.D < -10 || c.W.B >= c.W.Q + 5)).map(([n]) => n);
  g.cat = { state: hits.length ? 'INCONCLUSIVE' : 'PASS', hits };
  return g;
}

// G1 (4): each calibration pair {orig, regrade} of {classes, missing}; per file on roster n: same class on >= n - 6 (37 of 43),
// |delta good| <= 2, |delta wrong| <= 1. The original verdicts count; the re-grades only decide G1.
export function gateG1(pairs) {
  if (!pairs.length) return { state: 'UNDECIDED', why: 'no calibration pairs' };
  const rows = pairs.map(({ orig, regrade }) => {
    const all = { ...Object.fromEntries(Object.keys(orig.missing).map((k) => [k, 'w'])), ...orig.classes };
    const re = { ...Object.fromEntries(Object.keys(regrade.missing).map((k) => [k, 'w'])), ...regrade.classes };
    const ids = Object.keys(all), n = ids.length, same = ids.filter((id) => all[id] === re[id]).length;
    const cnt = (o, c) => ids.filter((id) => o[id] === c).length;
    const dg = Math.abs(cnt(all, 'g') - cnt(re, 'g')), dw = Math.abs(cnt(all, 'w') - cnt(re, 'w'));
    return { n, same, dGood: dg, dWrong: dw, ok: same >= n - 6 && dg <= 2 && dw <= 1 };
  });
  return { state: rows.every((r) => r.ok) ? 'PASS' : 'FAIL', rows };
}

// ---- speed gates (3.2). FW arrays are ms with +Infinity for "no first word" (counted, never dropped) ----------------------
const misses = (a) => a.filter((x) => x > DEADLINE_MS).length;
const U = (why) => ({ state: 'UNDECIDED', why });
function ernBand(bFW, qFW) { // S1's band, shared with S4's FW part
  const bP = p90(bFW), qP = p90(qFW), bM = misses(bFW), qM = misses(qFW);
  const pass = bP <= Math.max(1500, qP + 300) && bM === 0;
  const keep = bP > Math.max(2500, qP + 300) || (bM >= 1 && bM > qM);
  return { state: keep ? 'KEEP' : pass ? 'PASS' : 'INCONCLUSIVE', bP90: bP, qP90: qP, bMiss: bM, qMiss: qM };
}
export function gateS1({ bFW, qFW, c1ok }) {
  if (!c1ok) return U('C1 failed: the early-read measurement is suspect');
  if (!bFW.length || !qFW.length) return U('no early-read samples');
  const r = ernBand(bFW, qFW); return r.state === 'INCONCLUSIVE' ? { ...r, named: 'usefulness' } : r;
}
function coldBand(bFW, qFW) {
  const bP = p90(bFW), qP = p90(qFW), bM = misses(bFW), qM = misses(qFW);
  return { state: bP <= Math.max(7500, qP + 300) && bM <= qM ? 'PASS' : 'KEEP', bP90: bP, qP90: qP, bMiss: bM, qMiss: qM };
}
export function gateS2({ bFW, qFW }) {
  if (bFW.length < 35 || qFW.length < 35) return U(`valid samples B ${bFW.length} Q ${qFW.length} < 35`);
  return coldBand(bFW, qFW);
}
export function gateS3({ bFW, qFW }) { if (!bFW.length || !qFW.length) return U('no natural-mode samples'); return coldBand(bFW, qFW); }
export function gateS4({ baseline, bFps, qFps, bFW, qFW, bDecode, bNatRef, started, effect, c1ok }) {
  if (!c1ok) return U('C1 failed');
  if (!started) return U('Broadcast could not start');
  if (effect !== 'on') return U(`Broadcast effect state is ${effect}`);
  if (!(baseline >= 24)) return U(`camera baseline ${baseline} fps < 24`);
  if (!bFps.length || !qFps.length || !bFW.length || !qFW.length || !(bDecode > 0) || !(bNatRef > 0)) return U('missing LOAD data');
  const bP10 = p10(bFps), qP10 = p10(qFps);
  const fpsOk = bP10 >= 0.85 * baseline && bP10 >= qP10 - 2, decOk = bDecode >= 0.9 * bNatRef, fw = ernBand(bFW, qFW);
  const state = !fpsOk || !decOk || fw.state === 'KEEP' ? 'KEEP' : fw.state === 'INCONCLUSIVE' ? 'INCONCLUSIVE' : 'PASS';
  return { state, bP10fps: bP10, qP10fps: qP10, baseline, fpsOk, decOk, bDecode, bNatRef, fw };
}
export function gateC1({ qErFW, qCacheHit }) {
  if (!qErFW.length || !qCacheHit.length) return U('no Qwen early-read data');
  const hit = qCacheHit.filter(Boolean).length / qCacheHit.length, q = p90(qErFW);
  return { state: q <= 1000 && hit >= 0.9 ? 'PASS' : 'FAIL', qP90: q, cacheHit: hit };
}
export function gateM1({ fB, fQ, bOnGpu }) {
  if (!Number.isFinite(fB) || !Number.isFinite(fQ)) return U('no footprint data');
  return { state: fB <= fQ - 3000 && bOnGpu ? 'PASS' : 'KEEP', fB, fQ, bOnGpu };
}
// L1: answers = [{empty, words}] for EVERY roster id of the matched repeats. Empty/missing fails the budget.
export function gateL1({ B, Q }) {
  const rate = (a) => a.filter((x) => !x.empty && x.words <= SPOKEN_WORD_BUDGET).length / a.length;
  const med = (a) => median(a.filter((x) => !x.empty).map((x) => x.words));
  if (!B.length || !Q.length) return U('no answers');
  const bRate = rate(B), qRate = rate(Q), bMedian = med(B), qMedian = med(Q);
  const over150 = (a) => a.filter((x) => !x.empty && x.words > 150).length;
  return { state: bRate >= qRate - 0.10 - 1e-9 && bMedian <= 1.25 * qMedian + 1e-9 ? 'PASS' : 'FAIL', bRate, qRate, bMedian, qMedian, bOver150: over150(B), qOver150: over150(Q) };
}
export function gateF1({ B, Q }) {
  if (!B.length || !Q.length) return U('no answers');
  const names = [...new Set([...B, ...Q].flatMap((c) => Object.keys(c)))].filter((n) => n !== 'budget');
  const rate = (a, n) => { const app = a.filter((c) => n in c); return app.length ? app.filter((c) => !c[n]).length / app.length : 0; };
  const rows = names.map((n) => ({ name: n, bRate: rate(B, n), qRate: rate(Q, n) }));
  const bad = rows.filter((r) => r.bRate > r.qRate + 0.05 + 1e-9).map((r) => r.name);
  return { state: bad.length ? 'KEEP' : 'PASS', rows, bad };
}
// 3.4: counts objects {garbage, language, runaway, leak, empty, errors, restarts}
export function fails34({ B, Q }) {
  const hits = [];
  if (B.garbage >= 2 && B.garbage > Q.garbage) hits.push('garbage');
  if (B.language >= 2 && B.language > Q.language) hits.push('language');
  if (B.runaway > Q.runaway + 2) hits.push('runaway');
  if (B.leak >= 2 && B.leak > Q.leak) hits.push('leak');
  if (B.empty > Q.empty + 2) hits.push('empty');
  if (B.errors >= 2 || (B.errors >= 1 && B.restarts >= 1) || B.restarts >= 1) hits.push('crash/hang/error');
  return { state: hits.length ? 'KEEP' : 'PASS', hits, B, Q };
}

// ---- verdict (3) ------------------------------------------------------------------------------------------------------
export function decide(gates) {
  const by = (s) => Object.entries(gates).filter(([, g]) => g.state === s).map(([k]) => k);
  const keeps = by('KEEP'), undecided = by('UNDECIDED'), inconclusive = by('INCONCLUSIVE'), failed = by('FAIL');
  const rest = { keeps, undecided, inconclusive, failed };
  if (keeps.length) return { verdict: 'KEEP QWEN', ...rest };
  const notPass = Object.entries(gates).filter(([, g]) => g.state !== 'PASS').map(([k]) => k);
  if (!notPass.length) return { verdict: 'SWITCH-WORTHY', ...rest };
  if (notPass.length === 1 && notPass[0] === 'L1' && gates.L1.state === 'FAIL') return { verdict: 'SWITCH-WORTHY (conditional on length)', ...rest };
  return { verdict: 'INCONCLUSIVE', ...rest };
}
