// Known answers for falsefail-a8.mjs. The strongest calibration is that the exact model reproduces the figures the amendments
// registered (25 rows); the cases below pin the pieces it is made of: the distributions on cases with a known closed form,
// falsefail-eq.mjs's own printed calibration, and the two parsers on the real files (counts only).
//   node falsefail-a8.cal.mjs > falsefail-a8.cal.txt
import { makeChecker } from './a8-cal-util.mjs';
const F = await import(process.env.A8_FALSEFAIL ?? './falsefail-a8.mjs');
const c = makeChecker('falsefail-a8 known answers');
const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t;

c.ok('binom(10, .3) sums to 1 and has mean 3', near(F.binom(10, 0.3).reduce((a, b) => a + b, 0), 1) && near(F.binom(10, 0.3).reduce((s, p, k) => s + p * k, 0), 3));
c.ok('P(Binom_B(1,.5) > Binom_A(1,.5)) = 0.25 (falsefail-eq.mjs calibration n=1 p=.5)', near(F.pgt(1, 0.5), 0.25));
c.ok('P(B > A) at p = 0 is 0 (falsefail-eq.mjs calibration)', near(F.pgt(10, 0), 0));
c.ok('P(B > A) at n=70, p=.01 is 30.9 % (falsefail-eq.mjs: "expect 30.9%")', Math.abs(100 * F.pgt(70, 0.01) - 30.9) < 0.05, `${(100 * F.pgt(70, 0.01)).toFixed(2)} %`);
c.ok('diffDist sums to 1, is symmetric when p = q, has mean n(p - q)', (() => { const d = F.diffDist(8, 0.4, 0.4); return near(d.probs.reduce((a, b) => a + b, 0), 1) && near(d.probs[3], d.probs[13]) && near(F.meanOf(F.diffDist(8, 0.6, 0.3)), 8 * 0.3); })());
c.ok('convolution adds means and variances', (() => { const a = F.diffDist(8, 0.6, 0.3), b = F.diffDist(16, 0.2, 0.5), s = F.convolve(a, b); return near(F.meanOf(s), F.meanOf(a) + F.meanOf(b)) && near(F.sdOf(s) ** 2, F.sdOf(a) ** 2 + F.sdOf(b) ** 2, 1e-9); })());
c.ok('clamp: 0/5 -> 0.001, 5/5 -> 0.999, 2/5 -> 0.4', F.clamp(0, 5) === 0.001 && F.clamp(5, 5) === 0.999 && F.clamp(2, 5) === 0.4);
c.ok('a point-mass check: p = 0.001 vs 0.999 over 8 pairs gives F-B <= -8 with probability ~1', F.pLE(F.diffDist(8, 0.001, 0.999), -7) > 0.99);
const fb = F.parseFrontBack((await import('node:fs')).readFileSync(`${(await import('./a8-common.mjs')).FT_R}/RESULT-front-back.txt`, 'utf8'));
c.ok('RESULT-front-back parser: 14 front items and 8 back items; s50m:S2Q08F front N 1 B 5 of 5; s50l:S1Q06F back N 1 B 3 of 3', Object.keys(fb.front).length === 14 && Object.keys(fb.back).length === 8 && JSON.stringify(fb.front['s50m:S2Q08F']) === '{"N":1,"B":5,"of":5}' && JSON.stringify(fb.back['s50l:S1Q06F']) === '{"N":1,"B":3,"of":3}');
const rates = F.loadRates();
const gs = ['S1Q04F', 'S1Q06F', 'S2Q05F', 'S2Q08F'].map((i) => rates.front[`eq:${i}`]);
c.ok('G-sitting parser: front block/no-block 2/0, 4/1, 0/4, 4/2 (RESULT per-item table)', gs.map((x) => `${x.B}/${x.N}`).join(' ') === '2/0 4/1 0/4 4/2', gs.map((x) => `${x.B}/${x.N}`).join(' '));
const gb = ['S1Q04F', 'S1Q06F', 'S2Q05F', 'S2Q08F'].map((i) => rates.back[`eq:${i}`]);
c.ok('G-sitting parser: back block/no-block 2/1, 3/0, 1/1, 1/0', gb.map((x) => `${x.B}/${x.N}`).join(' ') === '2/1 3/0 1/1 1/0', gb.map((x) => `${x.B}/${x.N}`).join(' '));
c.ok('entry structure: S has 9 entries (3 questions x 3 sources), D 2 pooled entries of 16 pairs, S\' = 104 pairs, S = 72', (() => { const P = F.entryParts(rates, 8); return P.S.length === 9 && P.D.length === 2 && P.D.every((e) => e.pairs === 16) && P.S.reduce((s, e) => s + e.pairs, 0) === 72 && [...P.S, ...P.D].reduce((s, e) => s + e.pairs, 0) === 104; })());
const rep = F.report(rates);
c.ok('the exact model reproduces every registered figure (25 rows MATCH, 0 DIFFER)', rep.rows.length === 25 && rep.rows.every((r) => r.match === true), `${rep.rows.filter((r) => r.match).length} of ${rep.rows.length} match`);
c.ok('known-wrong control: a model with F at N\'s rate (no gain) gives R4 FAIL ~ 87 %, and at B\'s rate PASS ~ 100 %: the two differ', rep.p8.r4.none.fail > 0.8 && rep.p8.r4.full.pass > 0.99 && rep.p8.r4.none.pass < 0.001);
c.ok('known-wrong control: break the rates (every entry at p = .5) and R4 PASS-with-no-effect no longer reads < 0.1 % vs the registered shape', (() => { const flat = F.sumDiffs(Array.from({ length: 9 }, () => ({ n: 8, p: 0.5, q: 0.5 }))); return F.pGE(flat, 15) < 0.05 && F.pLE(flat, 4) > 0.5 && Math.abs(F.pLE(flat, 4) - rep.p8.r4.none.fail) > 0.001; })());
const fin = c.done();
process.exit(fin.fail ? 1 : 0);
