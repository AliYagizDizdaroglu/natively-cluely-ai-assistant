// Recomputes A8's false-fail prices exactly (rev1 A8r.3), by convolution, from the per-item rates in
// followup-turn/R/RESULT-front-back.txt (the 10-04 replay's A/B arms) and E/RESULT-flight-eq.md (the G sitting), and prints each
// beside the figure the amendments registered. The bars never move with these figures (rev1 A8r.3); this is the sitting's cost read.
//
// Model (as falsefail-eq.mjs and rev1 A8r.3 state it): no effect, independent arms, per-entry acceptable rate p_e from the
// arm's own count (a rate of 0/n or n/n clamped to 0.001/0.999); D1 and D3 are one entry each with two sources pooled (16 front
// pairs); R1/R2 take an ASSUMED per-answer rate (wrong 0.1/0.2/0.5 %, off-topic 1/2/5 %), not a measured one.
//   node falsefail-a8.mjs                    prints the table
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { E, FT_R } from './a8-common.mjs';
import { r3Lines, r4Lines } from './a8-decide.mjs';

// ── exact distributions ──────────────────────────────────────────────────────────────────────────────────────────────
export const binom = (n, p) => { const a = []; let c = 1; for (let k = 0; k <= n; k++) { if (k > 0) c = c * (n - k + 1) / k; a.push(c * p ** k * (1 - p) ** (n - k)); } return a; };
/** pmf of X - Y, X~Binom(n,p), Y~Binom(n,q), as {offset, probs}: probs[i] = P(X-Y = i - offset). */
export function diffDist(n, p, q) {
    const a = binom(n, p), b = binom(n, q), probs = new Array(2 * n + 1).fill(0);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) probs[i - j + n] += a[i] * b[j];
    return { offset: n, probs };
}
export function convolve(d1, d2) {
    const probs = new Array(d1.probs.length + d2.probs.length - 1).fill(0);
    for (let i = 0; i < d1.probs.length; i++) if (d1.probs[i]) for (let j = 0; j < d2.probs.length; j++) probs[i + j] += d1.probs[i] * d2.probs[j];
    return { offset: d1.offset + d2.offset, probs };
}
export const sumDiffs = (parts) => parts.map(({ n, p, q }) => diffDist(n, p, q)).reduce(convolve);
export const pLE = (d, x) => { let s = 0; for (let i = 0; i < d.probs.length; i++) if (i - d.offset <= x) s += d.probs[i]; return s; };
export const pGE = (d, x) => { let s = 0; for (let i = 0; i < d.probs.length; i++) if (i - d.offset >= x) s += d.probs[i]; return s; };
export const meanOf = (d) => d.probs.reduce((s, p, i) => s + p * (i - d.offset), 0);
export const sdOf = (d) => { const m = meanOf(d); return Math.sqrt(d.probs.reduce((s, p, i) => s + p * (i - d.offset - m) ** 2, 0)); };
export const clamp = (k, n) => (k === 0 ? 0.001 : k === n ? 0.999 : k / n);
/** falsefail-eq.mjs's pgt: P(Binom_B(n,p) > Binom_A(n,p)). */
export const pgt = (n, p) => pGE(diffDist(n, p, p), 1);

// ── the data ──────────────────────────────────────────────────────────────────────────────────────────────────────────
/** { 'src:id': { A, B, of } } for the front leg of RESULT-front-back.txt, plus the back section's. */
export function parseFrontBack(text) {
    const front = {}, back = {};
    let sec = null;
    for (const l of text.split('\n')) {
        if (/^front leg, per item/.test(l)) sec = front; else if (/^back leg, per item/.test(l)) sec = back;
        const m = /^\s+(s50[ml]:\w+)\s+\w+\s+A\s+\S+\s+B\s+\S+\s+acceptable A (\d+) B (\d+) of (\d+)/.exec(l);
        if (m && sec) sec[m[1]] = { N: Number(m[2]), B: Number(m[3]), of: Number(m[4]) };
    }
    return { front, back };
}
/** The G sitting's per-item table in RESULT-flight-eq.md: front block / no-block acceptable of 5; back from the last cell. */
export function parseGSitting(text) {
    const front = {}, back = {};
    for (const l of text.split('\n')) {
        const m = /^\|\s*(S\d+Q\d+F)\s*\|[^|]*\|[^|]*\|[^|]*\|\s*\**(\d+)\s*\/\s*(\d+)\**\s*\|\s*[A-Za-z ]+\/[A-Za-z ]+=\s*(\d+)\s*\/\s*(\d+)\s*\|/.exec(l);
        if (m) { front[`eq:${m[1]}`] = { B: Number(m[2]), N: Number(m[3]), of: 5 }; back[`eq:${m[1]}`] = { B: Number(m[4]), N: Number(m[5]), of: 3 }; }
    }
    return { front, back };
}
export function loadRates() {
    const fb = parseFrontBack(fs.readFileSync(path.join(FT_R, 'RESULT-front-back.txt'), 'utf8'));
    const g = parseGSitting(fs.readFileSync(path.join(E, 'RESULT-flight-eq.md'), 'utf8'));
    return { front: { ...fb.front, ...g.front }, back: { ...fb.back, ...g.back } };
}

/** The entries of a subset with their rates and pair counts at `reps` front reps. D1/D3 pool s50m+s50l (counts add, 2 x reps pairs). */
export function entryParts(rates, reps) {
    const f = rates.front;
    const one = (key) => ({ key, pairs: reps, N: clamp(f[key].N, f[key].of), B: clamp(f[key].B, f[key].of) });
    const pooled = (id) => { const a = f[`s50m:${id}`], b = f[`s50l:${id}`]; return { key: `D-pooled:${id}`, pairs: 2 * reps, N: clamp(a.N + b.N, a.of + b.of), B: clamp(a.B + b.B, a.of + b.of) }; };
    const q = (id) => ['eq', 's50m', 's50l'].map((s) => one(`${s}:${id}`));
    return {
        S: ['S1Q04F', 'S1Q06F', 'S2Q08F'].flatMap(q),
        D: [pooled('D1'), pooled('D3')],
        questions: { S1Q04F: q('S1Q04F'), S1Q06F: [...q('S1Q06F'), pooled('D1')], S2Q08F: [...q('S2Q08F'), pooled('D3')] },
    };
}

// ── the prices ────────────────────────────────────────────────────────────────────────────────────────────────────────
export function prices(rates, { reps = 8 } = {}) {
    const P = entryParts(rates, reps), out = {};
    const Sprime = [...P.S, ...P.D];
    const nS = P.S.reduce((s, e) => s + e.pairs, 0), nSp = Sprime.reduce((s, e) => s + e.pairs, 0);
    out.nS = nS; out.nSprime = nSp;
    // R3: no effect (F ~ B), S' complete pairs
    const d3 = sumDiffs(Sprime.map((e) => ({ n: e.pairs, p: e.B, q: e.B })));
    const L3 = r3Lines(nSp);
    out.r3 = { lines: L3, nonPass: pLE(d3, L3.pass - 1), fail: pLE(d3, L3.fail), sd: sdOf(d3) };
    // R4: F = N no effect; full gain F ~ B; half gain
    const L4 = r4Lines(nS);
    const mk = (fRate) => sumDiffs(P.S.map((e) => ({ n: e.pairs, p: fRate(e), q: e.N })));
    const d0 = mk((e) => e.N), dFull = mk((e) => e.B), dHalf = mk((e) => (e.N + e.B) / 2);
    out.r4 = { lines: L4, none: { fail: pLE(d0, L4.fail), pass: pGE(d0, L4.pass) }, full: { pass: pGE(dFull, L4.pass), fail: pLE(dFull, L4.fail), mean: meanOf(dFull) }, half: { pass: pGE(dHalf, L4.pass), fail: pLE(dHalf, L4.fail) } };
    // item-level spread: a harm confined to one question = F at N's rate there, B at B's rate: expected F - B
    out.spread = Object.fromEntries(Object.entries(P.questions).map(([q, es]) => [q, es.reduce((s, e) => s + e.pairs * (e.N - e.B), 0)]));
    // R1 / R2 at assumed rates
    const cells = reps === 8 ? [104, 40, 27, 9] : [65, 25, 27, 9];
    out.r1 = {}; for (const r of [0.001, 0.002, 0.005]) { const per = cells.map((n) => pgt(n, r)); out.r1[r] = { cells: per, either: 1 - per.reduce((a, x) => a * (1 - x), 1) }; }
    const n2 = reps === 8 ? 144 : 90;
    out.r2 = {}; for (const r of [0.01, 0.02, 0.05]) out.r2[r] = { fail4: pGE(diffDist(n2, r, r), 4), fail3: pGE(diffDist(n2, r, r), 3) };
    // F6: P(park a harmless framing): any of R1 FAIL, R2 FAIL, R3 non-PASS, R4 non-PASS (F ~ B)
    out.f6 = {}; for (const [w, o] of [[0.001, 0.01], [0.002, 0.02], [0.005, 0.05]]) { const r4np = 1 - out.r4.full.pass; out.f6[w] = 1 - (1 - out.r1[w].either) * (1 - out.r2[o].fail4) * (1 - out.r3.nonPass) * (1 - r4np); }
    return out;
}

const pct = (x) => `${(100 * x).toFixed(1)} %`;
export function report(rates) {
    const L = [];
    const p8 = prices(rates, { reps: 8 }), p5 = prices(rates, { reps: 5 });
    const row = (name, got, reg, tolPts = 0.6) => {
        const diff = reg === null ? null : 100 * got - reg;
        L.push(`${name.padEnd(62)} computed ${pct(got).padStart(8)}   registered ${reg === null ? '      -' : `${reg.toFixed(1)} %`.padStart(8)}   ${reg === null ? '' : Math.abs(diff) <= tolPts ? 'MATCH' : `DIFFERS by ${diff > 0 ? '+' : ''}${diff.toFixed(1)} pts`}`);
        return { name, got, reg, match: reg === null ? null : Math.abs(diff) <= tolPts };
    };
    const rows = [];
    L.push(`# false-fail prices, exact convolution; rates from RESULT-front-back.txt + RESULT-flight-eq.md; ${Object.keys(rates.front).length} front items`);
    L.push(`# front pairs: S' ${p8.nSprime}, S ${p8.nS} (8 reps; D1/D3 pooled, 16 pairs each)`);
    L.push('## calibration at A8\'s 5 reps (rev1 A8r.3: "R3 non-PASS 11.9 %, R4 F=N FAIL 87.1 % / PASS 0.3 %" reproduce)');
    rows.push(row('R3 non-PASS, no effect, 5 reps (lines ' + p5.r3.lines.pass + '/' + p5.r3.lines.fail + ', n=' + p5.nSprime + ')', p5.r3.nonPass, 11.9));
    rows.push(row('R4 FAIL with F = N, 5 reps (lines +' + p5.r4.lines.pass + '/+' + p5.r4.lines.fail + ', n=' + p5.nS + ')', p5.r4.none.fail, 87.1));
    rows.push(row('R4 PASS with F = N, 5 reps', p5.r4.none.pass, 0.3));
    L.push('## 8 reps (the registered bars)');
    rows.push(row('R3 non-PASS, no effect (lines ' + p8.r3.lines.pass + '/' + p8.r3.lines.fail + ')', p8.r3.nonPass, 7.5));
    rows.push(row('R3 FAIL, no effect', p8.r3.fail, 0.4));
    L.push(`   R3 sd of F-B under no effect ${p8.r3.sd.toFixed(1)} (registered 5.9)`);
    rows.push(row('R4 FAIL with F = N (lines +' + p8.r4.lines.pass + '/+' + p8.r4.lines.fail + ')', p8.r4.none.fail, 87.5));
    rows.push(row('R4 PASS with F = N (registered < 0.1 %)', p8.r4.none.pass, 0.0, 0.1));
    rows.push(row('R4 PASS at the block\'s earlier rates (F ~ B; mean ' + p8.r4.full.mean.toFixed(1) + ')', p8.r4.full.pass, 100.0, 0.5));
    rows.push(row('R4 PASS at half that gain', p8.r4.half.pass, 83.2));
    rows.push(row('R4 FAIL at half that gain', p8.r4.half.fail, 0.1));
    for (const [r, reg] of [[0.001, 15.4], [0.002, 26.8], [0.005, 47.5]]) rows.push(row(`R1 breach (any cell), wrong rate ${r * 100} %/answer, cells 104/40/27/9`, p8.r1[r].either, reg));
    for (const [r, reg] of [[0.01, 2.0], [0.02, 6.8], [0.05, 17.0]]) rows.push(row(`R2 FAIL (F-B >= +4 on 144), off-topic rate ${r * 100} %/answer`, p8.r2[r].fail4, reg));
    for (const [r, reg] of [[0.01, 6.5], [0.02, 14.1], [0.05, 24.8]]) rows.push(row(`R2 if the line were +3 (rev1's comparison)`.padEnd(40) + ` ${r * 100} %`, p8.r2[r].fail3, reg));
    L.push('## F6: P(a harmless framing is parked), approximately, bars treated as independent (an upper estimate)');
    for (const [w, reg] of [[0.001, 23.3], [0.002, 36.9], [0.005, 59.7]]) rows.push(row(`P(park) 8 reps, wrong ${w * 100} % / off-topic ${w * 10 * 100} %`, p8.f6[w], reg));
    L.push('## item-level spread: expected F-B on S\' if a harm erased the block on ONE question (registered -9.6 / -12.8 / -25.6)');
    for (const [q, reg] of [['S2Q08F', -9.6], ['S1Q04F', -12.8], ['S1Q06F', -25.6]]) { const v = p8.spread[q]; L.push(`${q.padEnd(62)} computed ${v.toFixed(1).padStart(8)}   registered ${reg.toFixed(1).padStart(8)}   ${Math.abs(v - reg) <= 0.15 ? 'MATCH' : `DIFFERS by ${(v - reg).toFixed(1)}`}`); rows.push({ name: `spread ${q}`, got: v, reg, match: Math.abs(v - reg) <= 0.15 }); }
    L.push(`# ${rows.filter((r) => r.match === true).length} figures MATCH the registered ones, ${rows.filter((r) => r.match === false).length} DIFFER (differences are reported, the bars do not move with them)`);
    return { lines: L, rows, p8, p5 };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const r = report(loadRates());
    for (const l of r.lines) console.log(l);
}
