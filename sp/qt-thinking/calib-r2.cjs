// qt-thinking PREREG rev2 arithmetic (offline; numbers only). Extends REVIEW-r1's chk.cjs with a seeded RNG.
// Usage: node calib-r2.cjs ../q4-1214/A8/tally.json
const t = require(require('path').resolve(process.argv[2]));
let seed = 20261215;
function R() { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }
const N = 300000;
const f3 = (x) => x.toFixed(3);
function bin(n, q) { let s = 0; for (let i = 0; i < n; i++) s += R() < q; return s; }
function pois(l) { const L = Math.exp(-l); let k = 0, pp = 1; do { k++; pp *= R(); } while (pp > L); return k - 1; }
function C(n, r) { let c = 1; for (let i = 0; i < r; i++) c = c * (n - i) / (i + 1); return c; }
function btail(n, q, k) { let s = 0; for (let i = k; i <= n; i++) s += C(n, i) * q ** i * (1 - q) ** (n - i); return s; }

// --- A8 per-id RH rates
const rh = t.items.filter((i) => i.id.startsWith('RH'));
const p = rh.map((i) => (i.o + i.m) / 6);
const pm = p.reduce((a, b) => a + b) / p.length;
const p18 = [...p, ...Array(18 - p.length).fill(pm)];
console.log('A8 RH ids', rh.length, 'mean p', f3(pm), '(F2 has 18; the', 18 - p.length, 'others get the mean)');

// N1: binomial tails
console.log('N1 P(A>=16 of 18) p.80', f3(btail(18, .8, 16)), 'p.84', f3(btail(18, .84, 16)), '| RE P(A>=18 of 20, p.9)', f3(btail(20, .9, 18)));

// N2: +3 from .75, exact with OFF-b clause and CEILING exclusion
{ let pass = 0, c = 0; for (let s = 0; s < N; s++) { const A = bin(18, .75), Bb = bin(18, .75), X = bin(18, .917); const B = Math.max(Math.abs(A - Bb), 3); if (18 - A < B) { c++; continue; } if (X - A >= B && X - Bb >= 1) pass++; } console.log('N2 +3 from .75 g1 pass (both clauses, CEILING = fail)', f3(pass / N), 'P(CEILING)', f3(c / N)); }

// S1: LEAD under CEILING, per-id A8 rates
function sim(shift) { let lead = 0, ceil = 0, leadC = 0, unreach = 0; for (let s = 0; s < N; s++) { let A = 0, Bb = 0, rep = 0, brk = 0, both = 0; for (const q0 of p18) { const a = R() < q0, b = R() < q0, x = R() < Math.min(1, q0 + shift(q0)); A += a; Bb += b; if (!a && !b) { both++; if (x) rep++; } if (a && b && !x) brk++; } const B = Math.max(Math.abs(A - Bb), 3); const L = rep - brk >= 2; lead += L; if (18 - A < B) { ceil++; leadC += L; unreach += both < 2; } } return `P(LEAD) ${f3(lead / N)} P(CEILING) ${f3(ceil / N)} P(LEAD|CEILING) ${f3(leadC / ceil)} P(unreachable|CEILING) ${f3(unreach / ceil)}`; }
console.log('S1 null        ', sim(() => 0));
console.log('S1 halve fails ', sim((q) => (1 - q) / 2));
console.log('S1 fix fails   ', sim((q) => 1 - q));

// R1: routing pass on routed ids (policy a = 18 RH), B_route = max(|Aa-Ab|,3), CEILING if n-Aa < B, plus X-Ab >= 1
function route(n, pOff, pX) { let pass = 0, ceil = 0, old = 0; for (let s = 0; s < N; s++) { const Aa = bin(n, pOff), Ab = bin(n, pOff), X = bin(n, pX); const B = Math.max(Math.abs(Aa - Ab), 3); if (n - Aa < B) { ceil++; } else if (X - Aa >= B && X - Ab >= 1) pass++; const Ao = bin(26, .88), Bo = bin(26, .88); if (X - Aa >= Math.max(Math.abs(Aa + Ao - Ab - Bo), 4)) old++; } return `pass ${f3(pass / N)} CEILING ${f3(ceil / N)} | rev1 total-gain rule pass ${f3(old / N)}`; }
console.log('R1 (a) 18 null p.80      ', route(18, .80, .80));
console.log('R1 (a) 18 p.80 -> .917   ', route(18, .80, .917));
console.log('R1 (a) 18 p.84 -> .95    ', route(18, .84, .95));
console.log('R1 (a) 18 p.75 -> .917   ', route(18, .75, .917));

// Z (unchanged rule) null and power: S6, N8
function z(l, k, mult) { let f = 0; for (let s = 0; s < N; s++) { const a = pois(l), b = pois(l), x = pois(l * mult); f += x > Math.max(a, b) + k; } return f3(f / N); }
for (const [nm, l, k] of [['RH', 0.6, 1], ['RE', 0.476, 1], ['EF', 0.174, 1], ['all', 1.276, 2]]) console.log('S6 Z', nm, 'lambda', l, 'null', z(l, k, 1), 'x2', z(l, k, 2), 'x3', z(l, k, 3));
function one(l, k) { let f = 0; for (let s = 0; s < N; s++) f += pois(l) > pois(l) + k; return f3(f / N); }
function two(l, k) { let f = 0; for (let s = 0; s < N; s++) f += Math.abs(pois(l) - pois(l)) > k; return f3(f / N); }
console.log('N8 Z null check one-sided RH', one(0.6, 1), 'RE', one(0.476, 1), 'EF', one(0.174, 1), 'all', one(1.276, 2), '| two-sided RH', two(0.6, 1), 'all', two(1.276, 2));

// R2: holes and cue-wrong, count form X <= max(OFFa,OFFb)+1; null check OFFb <= OFFa+1 (one-sided)
for (const l of [0.1, 0.3, 0.5, 1.0, 2.0]) {
  let strict = 0; for (let s = 0; s < N; s++) strict += pois(l) > pois(l);
  console.log('R2 rate', l, 'rev1 strict null fail', f3(strict / N), '| count form null', z(l, 1, 1), 'x2', z(l, 1, 2), 'x3', z(l, 1, 3), '| null check fail', one(l, 1));
}
// R2 add-on: cue-good >= OFF-a - 2 null (23 cue items, binomial, equal arms)
for (const q of [0.5, 0.7, 0.9]) { let f = 0; for (let s = 0; s < N; s++) f += bin(23, q) < bin(23, q) - 2; console.log('R2 cue-good rule null fail, p good', q, f3(f / N)); }
