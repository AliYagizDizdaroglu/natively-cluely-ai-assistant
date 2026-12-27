// bq-1204 stats helpers: pure, no dependencies. The rng and the percentile index rule are the ones sim-gates.mjs uses.

// mulberry32, exactly as sim-gates.mjs (seed 1204).
export function rng(seed) {
  let st = seed >>> 0;
  return () => { st = (st + 0x6D2B79F5) >>> 0; let t = st; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// PREREG r3 2.2: nearest rank. Sorted ascending, element ceil(X/100 * n) (1-based) -> index ceil(q*n) - 1.
// (sim-gates.mjs used floor(q*N); r3 changed this, the simulation was not rerun - PREREG says so.) 1e-9 guards float noise.
export const pctIdx = (n, q) => Math.max(0, Math.min(n - 1, Math.ceil(q * n - 1e-9) - 1));
export const quantileSorted = (sorted, q) => sorted[pctIdx(sorted.length, q)];
// Infinity (no first word) sorts last and is never dropped.
export const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[pctIdx(s.length, p)]; };
export const p90 = (a) => pct(a, 0.9);
export const p10 = (a) => pct(a, 0.1);
export const median = (a) => { if (!a.length) return NaN; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// log-factorial table for exact binomials (n up to a few thousand).
const lf = [0]; for (let i = 1; i < 5000; i++) lf[i] = lf[i - 1] + Math.log(i);
const pmf = (x, n) => Math.exp(lf[n] - lf[x] - lf[n - x] - n * Math.LN2); // p = 0.5
// P(X >= k), X ~ Binomial(n, 0.5).  n = 0 -> 1 (sim-gates: no wrong answers at all -> p = 1).
export function binomTailGE(k, n) { if (n === 0) return 1; let s = 0; for (let x = k; x <= n; x++) s += pmf(x, n); return Math.min(1, s); }
// exact two-sided sign test (p = 0.5): twice the smaller tail, capped at 1.
export function signTestTwoSided(a, b) {
  const n = a + b; if (n === 0) return 1;
  const lo = Math.min(a, b); let s = 0; for (let x = 0; x <= lo; x++) s += pmf(x, n);
  return Math.min(1, 2 * s);
}

// chi-square survival function via the regularised upper incomplete gamma Q(df/2, x/2).
export function chiSquareSf(x, df) {
  if (x <= 0) return 1;
  const a = df / 2, xx = x / 2;
  const lg = (z) => { // Lanczos
    const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    let y = z, t = z + 5.5; t -= (z + 0.5) * Math.log(t); let ser = 1.000000000190015; for (const cj of c) ser += cj / ++y; return -t + Math.log(2.5066282746310005 * ser / z);
  };
  if (xx < a + 1) { // series for P, Q = 1 - P
    let ap = a, sum = 1 / a, del = sum; for (let n = 0; n < 500; n++) { ap += 1; del *= xx / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-14) break; }
    return Math.max(0, Math.min(1, 1 - sum * Math.exp(-xx + a * Math.log(xx) - lg(a))));
  }
  let b = xx + 1 - a, c = 1 / 1e-300, d = 1 / b, h = d; // continued fraction for Q
  for (let i = 1; i < 500; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-14) break; }
  return Math.max(0, Math.min(1, Math.exp(-xx + a * Math.log(xx) - lg(a)) * h));
}
