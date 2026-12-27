// sim-gates.mjs - bq-1204 PREREG r2: whole-gate simulation (Q1 bootstrap, W1, W2, category red flags).
// Pure computation, no dependencies. Reads ONLY the correctness/on_topic fields of the 12-04 verdict files
// (never the reasons). Prints numbers only.
// Usage: node sim-gates.mjs [--nsim 600] [--nboot 300] [--seed 1204]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VDIR = path.join(HERE, '..', 'qsmall-1204', 'grade', 'verdicts');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? Number(process.argv[i + 1]) : d; };
const NSIM = arg('nsim', 600), NBOOT = arg('nboot', 300), SEED = arg('seed', 1204);

// ---------- rng ----------
let st = SEED >>> 0;
const rnd = () => { st = (st + 0x6D2B79F5) >>> 0; let t = st; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const randn = () => { let u = 0; while (u === 0) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); };
const ri = n => Math.floor(rnd() * n);
const sig = x => 1 / (1 + Math.exp(-x));
const logit = p => Math.log(p / (1 - p));
const clamp = p => Math.min(0.999, Math.max(0.001, p));

// ---------- 12-04 data (class fields only) ----------
const cls = v => (v.correctness === 0 || v.on_topic === 0) ? 'w' : (v.correctness === 2 && v.on_topic === 2) ? 'g' : 'k';
const FILES = ['q3-control', 'q3-control2', 'bonsai-q2', 'iq3-xxs', 'q2-k-xl'];
const runs = FILES.map(f => JSON.parse(fs.readFileSync(path.join(VDIR, `verdicts.${f}.json`), 'utf8')));
const ids = Object.keys(runs[0]);
const N43 = ids.length;
const C = ids.map(id => { const c = { g: 0, k: 0, w: 0 }; for (const r of runs) c[cls(r[id])]++; return c; });
const tot = k => runs.map(r => ids.filter(id => cls(r[id]) === k).length);
const goods = tot('g'), wrongs = tot('w');
console.log('DATA runs good', goods.join(' '), 'wrong', wrongs.join(' '), 'n', N43);

// per-question profile: Dirichlet posterior mean, prior alpha=2 on pooled shares
const nR = runs.length, A = 2;
const share = { g: goods.reduce((a, b) => a + b) / (nR * N43), w: wrongs.reduce((a, b) => a + b) / (nR * N43) };
share.k = 1 - share.g - share.w;
let base = C.map(c => ({ pg: (c.g + A * share.g) / (nR + A), pw: (c.w + A * share.w) / (nR + A) }));

// calibrate to target mean good / wrong per answer
function calibrate(prof, G, W) {
  const mw = prof.reduce((a, p) => a + p.pw, 0) / prof.length;
  const pw = prof.map(p => Math.min(0.9, p.pw * W / mw));
  const q0 = prof.map(p => clamp(p.pg / (1 - p.pw)));
  const meanG = s => q0.reduce((a, q, i) => a + (1 - pw[i]) * sig(logit(q) + s), 0) / q0.length;
  let lo = -8, hi = 8; for (let it = 0; it < 60; it++) { const m = (lo + hi) / 2; if (meanG(m) < G) lo = m; else hi = m; }
  return q0.map((q, i) => ({ q: clamp(sig(logit(q) + lo)), pw: pw[i] }));
}
const varSum = prof => prof.reduce((a, p) => { const g = (1 - p.pw) * p.q; return a + g * (1 - g); }, 0);

// over-dispersion evidence: two Qwen control runs, same model + prompts, differ by |35-42|
{
  const qp = calibrate(base, (goods[0] + goods[1]) / (2 * N43), Math.max(0.002, (wrongs[0] + wrongs[1]) / (2 * N43)));
  const v = varSum(qp), diff = Math.abs(goods[0] - goods[1]);
  let hit = 0; const M = 20000;
  for (let s = 0; s < M; s++) { let a = 0, b = 0; for (const p of qp) { const g = (1 - p.pw) * p.q; if (rnd() < g) a++; if (rnd() < g) b++; } if (Math.abs(a - b) >= diff) hit++; }
  const all5 = goods.reduce((a, b) => a + b) / nR, var5 = goods.reduce((a, b) => a + (b - all5) ** 2, 0) / (nR - 1);
  const p3 = goods.slice(0, 3), m3 = p3.reduce((a, b) => a + b) / 3, var3 = p3.reduce((a, b) => a + (b - m3) ** 2, 0) / 2;
  console.log('OVERDISP binomSD43', Math.sqrt(v).toFixed(2), 'P(|diff|>=' + diff + '|no run effect)', (hit / M).toFixed(4),
    'sigmaRun_est pair', Math.sqrt(Math.max(0, diff * diff / 2 - v)).toFixed(2),
    '3runs', Math.sqrt(Math.max(0, var3 - v)).toFixed(2), '5runs', Math.sqrt(Math.max(0, var5 - v)).toFixed(2));
}

// ---------- 126-question world ----------
const ROSTER = [43, 44, 39];
const NQ = 126;
const pick = Array.from({ length: NQ }, (_, i) => i < 43 ? i : ri(43)); // h40d/s50m profiles resampled from b1
const rosterOf = i => i < 43 ? 0 : i < 87 ? 1 : 2;
const rosterIdx = [0, 1, 2].map(r => Array.from({ length: NQ }, (_, i) => i).filter(i => rosterOf(i) === r));
// categories with n>=10 (sizes from PREREG 2.3; members assigned deterministically)
const others = Array.from({ length: 83 }, (_, k) => 43 + k);
const CATS = [
  Array.from({ length: 20 }, (_, k) => k),                                      // easy (b1 E)
  [...Array.from({ length: 14 }, (_, k) => 29 + k), ...others.slice(0, 32)],     // follow-up 46
  [...Array.from({ length: 9 }, (_, k) => 20 + k), ...others.slice(32, 53)],     // reasoning 30
  others.slice(53, 66),                                                          // coding 13
  others.slice(66, 81),                                                          // design/cloud 15
  rosterIdx[0], rosterIdx[1], rosterIdx[2],
];

function world(G, W) { const p = calibrate(base, G, W); return pick.map(j => ({ ...p[j] })); }
function shiftGood(prof, dPer43) { // lower mean good by dPer43/43, moving good -> weak
  const target = prof.reduce((a, p) => a + (1 - p.pw) * p.q, 0) / NQ - dPer43 / 43;
  const m = s => prof.reduce((a, p) => a + (1 - p.pw) * sig(logit(p.q) + s), 0) / NQ;
  let lo = -8, hi = 0; for (let it = 0; it < 60; it++) { const md = (lo + hi) / 2; if (m(md) < target) lo = md; else hi = md; }
  return prof.map(p => ({ q: clamp(sig(logit(p.q) + hi)), pw: p.pw }));
}
function addWrongConc(prof, per126) { // +per126 wrong per repeat, on per126*2 questions at +0.5 each
  const out = prof.map(p => ({ ...p })); const chosen = new Set(); while (chosen.size < per126 * 2) chosen.add(ri(NQ));
  for (const i of chosen) out[i].pw = Math.min(0.95, out[i].pw + 0.5); return out;
}
function addWrongDiff(prof, per126) { return prof.map(p => ({ q: p.q, pw: Math.min(0.95, p.pw + per126 / NQ) })); }
function tauFor(prof, sd43) { // logit run-effect SD giving SD(expected good per 43) = sd43
  if (sd43 <= 0) return 0;
  const us = Array.from({ length: 4000 }, () => randn());
  const sdAt = t => { const xs = us.map(u => prof.reduce((a, p) => a + (1 - p.pw) * sig(logit(p.q) + t * u), 0) * 43 / NQ); const m = xs.reduce((a, b) => a + b) / xs.length; return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length); };
  let lo = 0, hi = 5; for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2; if (sdAt(m) < sd43) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

// ---------- one simulated night ----------
const lf = [0]; for (let i = 1; i < 2000; i++) lf[i] = lf[i - 1] + Math.log(i);
const binomTail = (k, n) => { let s = 0; for (let x = k; x <= n; x++) s += Math.exp(lf[n] - lf[x] - lf[n - x] - n * Math.LN2); return s; };
const LOWQ = [0.05, 0.10, 0.20, 0.30]; // lower one-sided quantiles: 90 %, 80 %, 60 %, 40 % two-sided CIs
function simNight(profQ, profB, tau, R) {
  const good = [new Uint8Array(R * NQ), new Uint8Array(R * NQ)], wrong = [new Uint8Array(R * NQ), new Uint8Array(R * NQ)];
  [profQ, profB].forEach((prof, m) => { for (let r = 0; r < R; r++) { const u = tau * randn(); for (let i = 0; i < NQ; i++) {
    const p = prof[i], x = rnd(); if (x < p.pw) wrong[m][r * NQ + i] = 1; else if (x < p.pw + (1 - p.pw) * sig(logit(p.q) + u)) good[m][r * NQ + i] = 1; } } });
  const gbar = m => { const a = new Float64Array(NQ); for (let r = 0; r < R; r++) for (let i = 0; i < NQ; i++) a[i] += good[m][r * NQ + i] / R; return a; };
  const gQ = gbar(0), gB = gbar(1), d = gB.map((x, i) => x - gQ[i]);
  const D = 43 * d.reduce((a, b) => a + b) / NQ;
  const res = { D };
  for (const kind of ['q', 'qr']) {
    const bs = new Float64Array(NBOOT); const rr = [new Int32Array(R), new Int32Array(R)];
    for (let b = 0; b < NBOOT; b++) {
      if (kind === 'qr') for (let m = 0; m < 2; m++) for (let k = 0; k < R; k++) rr[m][k] = ri(R) * NQ;
      let s = 0;
      for (const idx of rosterIdx) for (let k = 0; k < idx.length; k++) { const i = idx[ri(idx.length)];
        if (kind === 'q') s += d[i]; else { let a = 0, c = 0; for (let t = 0; t < R; t++) { a += good[1][rr[1][t] + i]; c += good[0][rr[0][t] + i]; } s += (a - c) / R; } }
      bs[b] = 43 * s / NQ;
    }
    bs.sort(); res[kind] = { low: LOWQ.map(q => bs[Math.floor(q * NBOOT)]), up95: bs[Math.floor(0.95 * NBOOT)] };
  }
  res.pt = { low: LOWQ.map(() => D), up95: res.qr.up95 }; // point rule: pass if D-hat >= -delta
  const W = [0, 1].map(m => wrong[m].reduce((a, b) => a + b, 0));
  const SW = [0, 1].map(m => { let n = 0; for (let i = 0; i < NQ; i++) { let w = 0; for (let r = 0; r < R; r++) w += wrong[m][r * NQ + i]; if (w > R / 2) n++; } return n; });
  res.W = W; res.SW = SW; res.pW = W[1] + W[0] > 0 ? binomTail(W[1], W[0] + W[1]) : 1;
  res.cat = CATS.map(ix => { let dd = 0, wq = 0, wb = 0; for (const i of ix) { dd += d[i]; for (let r = 0; r < R; r++) { wq += wrong[0][r * NQ + i]; wb += wrong[1][r * NQ + i]; } } return { D: 43 * dd / ix.length, dW: wb - wq }; });
  return res;
}

// ---------- rule set ----------
// cfg: boot 'q'|'qr', lvl index into LOWQ, delta, k (W1 pass W_B<=W_Q+k), sw (W2 pass SW_B<=SW_Q+sw), catD, catW
function verdict(r, c) {
  const b = r[c.boot];
  const keep = r.qr.up95 < -c.delta || // Q1 KEEP always on the two-level 90 % CI upper bound
 r.pW < 0.05 || r.SW[1] >= r.SW[0] + 2;
  if (keep) return 'K';
  const pass = b.low[c.lvl] >= -c.delta && r.W[1] <= r.W[0] + c.k && r.SW[1] <= r.SW[0] + c.sw &&
    !r.cat.some(x => x.D < -c.catD || x.dW >= c.catW);
  return pass ? 'S' : 'I';
}
const CFGS = [];
for (const boot of ['q', 'qr', 'pt']) for (let lvl = 0; lvl < (boot === 'pt' ? 1 : LOWQ.length); lvl++) for (const delta of [1.5, 2, 2.5, 3, 3.5, 4, 5, 6])
  for (const k of [3, 5, 7]) for (const sw of [0, 1]) for (const [catD, catW] of [[6, 3], [8, 4], [10, 5], [99, 99]])
    CFGS.push({ boot, lvl, delta, k, sw, catD, catW });

// ---------- scenarios ----------
const G0 = 37.7 / 43, W0 = 0.01; // 12-04: Qwen 35, 42, Bonsai 36 good of 43; wrong ~1 % per answer
const pQ = world(G0, W0);
const SCEN = {
  equal: pQ,
  worseQ4: shiftGood(pQ, 4),
  wrong3conc: addWrongConc(pQ, 3),
  wrong3diff: addWrongDiff(pQ, 3),
  both: addWrongConc(shiftGood(pQ, 4), 3),
};
const meanG = p => (43 * p.reduce((a, x) => a + (1 - x.pw) * x.q, 0) / NQ).toFixed(2);
const meanW = p => (p.reduce((a, x) => a + x.pw, 0)).toFixed(2);
for (const [k, p] of Object.entries(SCEN)) console.log('SCEN', k, 'good/43', meanG(p), 'wrong/126', meanW(p));

const SIGMAS = [0, 2.5, 4.0];
function runGrid(R, sigmas, scens, cfgs) {
  const out = {};
  for (const s of sigmas) { const tau = tauFor(pQ, s); console.log('TAU sigmaRun43', s, 'logitSD', tau.toFixed(3));
    for (const sc of scens) { const counts = cfgs.map(() => ({ S: 0, K: 0, I: 0 }));
      for (let n = 0; n < NSIM; n++) { const r = simNight(pQ, SCEN[sc], tau, R); cfgs.forEach((c, j) => counts[j][verdict(r, c)]++); }
      out[s + '|' + sc] = counts.map(c => ({ S: c.S / NSIM, K: c.K / NSIM, I: c.I / NSIM }));
    } }
  return out;
}
const t0 = Date.now();
const scens = ['equal', 'worseQ4', 'wrong3conc', 'wrong3diff', 'both'];
const g4 = runGrid(4, SIGMAS, scens, CFGS);
const name = c => `${c.boot} ci${[90, 80, 60, 40][c.lvl]} d${c.delta} k${c.k} sw${c.sw} cat${c.catD}/${c.catW}`;
const row = (g, s, j) => scens.map(sc => { const x = g[s + '|' + sc][j]; return `${sc}:S${(100 * x.S).toFixed(0)}/K${(100 * x.K).toFixed(0)}`; }).join(' ');
for (const s of SIGMAS) {
  // feasible = equal S >= 0.80 and every worse scenario S <= 0.20; else best trade-off = max(equal S - max worse S)
  const sc = CFGS.map((c, j) => { const e = g4[s + '|equal'][j].S, w = Math.max(...scens.slice(1).map(x => g4[s + '|' + x][j].S)); return { j, e, w, ok: e >= 0.8 && w <= 0.2 }; });
  const ok = sc.filter(x => x.ok).sort((a, b) => (b.e - b.w) - (a.e - a.w));
  console.log(`R4 sigma${s} feasible ${ok.length}/${CFGS.length}`);
  const show = (ok.length ? ok : sc.sort((a, b) => (b.e - b.w) - (a.e - a.w))).slice(0, 6);
  for (const x of show) console.log(' ', name(CFGS[x.j]), '|', row(g4, s, x.j));
}
// fixed reference rows: the r1 rules, and named candidates, at every sigma
const find = o => CFGS.findIndex(c => Object.entries(o).every(([k, v]) => c[k] === v));
const REF = {
  r1: { boot: 'q', lvl: 0, delta: 3, k: 3, sw: 0, catD: 6, catW: 3 },
  A: { boot: 'qr', lvl: 3, delta: 3, k: 5, sw: 1, catD: 10, catW: 5 },
  B: { boot: 'qr', lvl: 3, delta: 3, k: 7, sw: 1, catD: 10, catW: 5 },
  C: { boot: 'qr', lvl: 2, delta: 3.5, k: 5, sw: 1, catD: 10, catW: 5 },
  D: { boot: 'qr', lvl: 1, delta: 4, k: 5, sw: 1, catD: 10, catW: 5 },
  E: { boot: 'qr', lvl: 3, delta: 2.5, k: 5, sw: 1, catD: 10, catW: 5 },
  P: { boot: 'pt', lvl: 0, delta: 2, k: 5, sw: 1, catD: 10, catW: 5 },
};
for (const [n, o] of Object.entries(REF)) for (const s of SIGMAS) { const j = find(o); if (j >= 0) console.log('REF', n, 'R4 sigma' + s, name(CFGS[j]), '|', row(g4, s, j)); }
// R = 3 (night cut) for the reference rules
const refC = Object.values(REF).map(o => CFGS[find(o)]);
const g3 = runGrid(3, SIGMAS, scens, refC);
Object.keys(REF).forEach((n, j) => { for (const s of SIGMAS) console.log('REF', n, 'R3 sigma' + s, '|', row(g3, s, j)); });
console.log('nsim', NSIM, 'nboot', NBOOT, 'seed', SEED, 'sec', ((Date.now() - t0) / 1000).toFixed(0));
