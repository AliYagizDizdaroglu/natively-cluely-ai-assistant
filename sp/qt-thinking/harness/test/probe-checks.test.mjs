// Phase 0 checks on synthetic records. Every check gets a known-PASS and a known-FAIL (and the P4 mutant) so a check that cannot fail cannot hide.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { QCLOSE } from '../config.mjs';
import * as P from '../lib/probe-checks.mjs';

const IDS = ['RH09', 'RH05', 'RH13', 'RE01', 'EF03'];
const base = (o = {}) => ({ arm: 'LOW', id: 'RH09', status: 'ok', nContent: 5, nReasoning: 100, thinkTokDeltas: 100, thinkTokAcct: 100, thinkChars: 400, reasoning: 'x '.repeat(100), finish: 'stop', leak: { tags: false, headSpan: 0 }, cap: null, tContent: 900, tAny: 300, promptTokens: 80, cachedTokens: 4920, evalTokens: 105, ...o });
const set = (f) => Object.fromEntries(IDS.map((id, i) => [id, base({ id, ...f(i, id) })]));
const TMSG = 20;

// P0 (A1.1) is calibrated in p0-a1.test.mjs

const E = (text, http = true) => ({ status: 'error', errClass: http ? 'HTTP 400' : 'server-error', errMatch: { 'Conflicting thinking settings': text === 'C', 'Unexpected reasoning effort': text === 'U' } });
const OK = { status: 'ok', nContent: 5, errMatch: null };
test('C14 P1: each template string -> match -> pass; OFF-a 200 clean; a generic 400 body does not match -> rerun, then stop', () => {
  const good = { 'V-a': E('C'), 'V-b': E('U'), 'V-c': E('C') };
  assert.equal(P.p1Decide({ vs: good, off: OK, fb: OK }).verdict, 'pass');
  const swapped = { 'V-a': E('U'), 'V-b': E('C'), 'V-c': E('C') };   // the wrong string for V-a and V-b: no match
  assert.equal(P.p1Decide({ vs: swapped, off: OK, fb: OK, attempt: 1 }).verdict, 'rerun');
  const generic = { 'V-a': E('-'), 'V-b': E('U'), 'V-c': E('C') };
  assert.equal(P.p1Decide({ vs: generic, off: OK, fb: OK, attempt: 1 }).verdict, 'rerun');
  assert.equal(P.p1Decide({ vs: { ...generic, 'V-a': E('-', false) }, off: OK, fb: OK, attempt: 2 }).verdict, 'stop', 'an SSE error that is not an HTTP error twice: stop');
  const offDirty = { status: 'ok', nContent: 5, errMatch: { 'Conflicting thinking settings': true } };
  assert.equal(P.p1Decide({ vs: good, off: offDirty, fb: OK }).verdict, 'rerun', 'the matcher is miscalibrated when OFF-a carries error text');
  assert.equal(P.p1Decide({ vs: good, off: { status: 'error', errClass: 'HTTP 500' }, fb: OK, attempt: 2 }).verdict, 'stop');
});
test('P1: a V that returns 200 = STOP (kwargs do not reach the template)', () => {
  const r = P.p1Decide({ vs: { 'V-a': E('C'), 'V-b': OK, 'V-c': E('C') }, off: OK, fb: OK }); assert.equal(r.verdict, 'stop'); assert.match(r.why, /kwargs do not reach/);
});
test('C14 P1 wrapped-error path: three generic 500s with OFF-a and F-b at 200 -> held open; P9 pass -> pass "template text unverified"; P9 fail -> STOP', () => {
  const g = { status: 'error', errClass: 'HTTP 500', errMatch: { 'Conflicting thinking settings': false, 'Unexpected reasoning effort': false } };
  const d = P.p1Decide({ vs: { 'V-a': g, 'V-b': g, 'V-c': g }, off: OK, fb: OK, attempt: 2 }); assert.equal(d.verdict, 'held-open');
  assert.equal(P.p1Final(d, true).verdict, 'pass'); assert.match(P.p1Final(d, true).note, /template text unverified/); assert.equal(P.p1Final(d, false).verdict, 'stop');
  assert.equal(P.p1Decide({ vs: { 'V-a': g, 'V-b': g, 'V-c': g }, off: OK, fb: { status: 'error', errClass: 'HTTP 500' }, attempt: 2 }).verdict, 'stop', 'F-b not 200: not held open');
  assert.equal(P.p1Decide({ vs: { 'V-a': g, 'V-b': g, 'V-c': g }, off: OK, fb: OK, attempt: 1 }).verdict, 'rerun');
});

// ---- P4 -------------------------------------------------------------------------------------------------------------------------------------
const N = 64, LIMIT = N + TMSG + 4;
const refs = set((i) => ({ thinkTokDeltas: [300, 250, 40, 30, 200][i], thinkTokAcct: [300, 250, 40, 30, 200][i] }));   // exceeds 88 on 3 of 5
const capS = (over = {}) => set((i) => ({ arm: 'CAP-64', thinkTokDeltas: Math.min([300, 250, 40, 30, 200][i], N + TMSG), thinkTokAcct: Math.min([300, 250, 40, 30, 200][i], N + TMSG), reasoning: [300, 250, 40, 30, 200][i] > N ? `thought${QCLOSE}` : 'short thought', ...over }));
const mutants = set((i) => ({ arm: 'CAP-64', thinkTokDeltas: [300, 250, 40, 30, 200][i], thinkTokAcct: [300, 250, 40, 30, 200][i], reasoning: 'x '.repeat(50) }));
const run = (method, caps, mut = mutants, rf = refs) => P.p4Method({ method, Tmsg: TMSG, sets: { 64: { low: { caps, refs: rf } } }, mutants: { 64: mut } });

test('P4 S: caps bound + binding on 3 of 5 + QCLOSE mechanism + a failing mutant -> pass', () => {
  const r = run('S', capS()); assert.equal(r.pass, true); assert.equal(r.per[64].binding, 3); assert.equal(r.per[64].i, true); assert.equal(r.per[64].iii, true); assert.equal(r.per[64].mutant.calibrated, true);
});
test('P4 (i) fails: a capped record thinks past N + T_msg + 4; or content empty; or finish length; or </think> in the content', () => {
  assert.equal(run('S', capS()).per[64].i, true);
  assert.equal(run('S', set((i) => ({ thinkTokDeltas: [300, 250, 40, 30, LIMIT + 1][i], thinkTokAcct: [300, 250, 40, 30, LIMIT + 1][i], reasoning: QCLOSE }))).per[64].i, false);
  assert.equal(run('S', capS({ nContent: 0 })).per[64].i, false); assert.equal(run('S', capS({ finish: 'length' })).per[64].i, false); assert.equal(run('S', capS({ leak: { tags: true } })).per[64].i, false);
  assert.equal(run('S', capS({ thinkTokDeltas: LIMIT, thinkTokAcct: LIMIT })).per[64].i, true, 'exactly at the limit holds');
});
test('P4 (ii): fewer than 2 binding prompts -> the N is dropped as "cap unproven"; the high re-run can rescue it, read against HIGH', () => {
  const weakRefs = set((i) => ({ thinkTokDeltas: [300, 20, 40, 30, 20][i], thinkTokAcct: [300, 20, 40, 30, 20][i] }));
  const r = P.p4Method({ method: 'S', Tmsg: TMSG, sets: { 64: { low: { caps: capS(), refs: weakRefs } } }, mutants: { 64: mutants } }); assert.equal(r.per[64].dropped, 'cap unproven at N'); assert.equal(r.pass, false);
  const hi = P.p4Method({ method: 'S', Tmsg: TMSG, sets: { 64: { low: { caps: capS(), refs: weakRefs }, high: { caps: capS(), refs: refs } } }, mutants: { 64: mutants } });
  assert.equal(hi.per[64].effort, 'high'); assert.equal(hi.pass, true);
});
test('P4 (iii) fails: S without QCLOSE at the end of the reasoning; C without a success; A with too little cache -> mechanism fails', () => {
  assert.equal(run('S', capS({ reasoning: 'no closing line here' })).per[64].iii, false);
  const cOk = (o = {}) => set((i) => ({ arm: 'CAP-64', thinkTokDeltas: Math.min([300, 250, 40, 30, 200][i], N), thinkTokAcct: Math.min([300, 250, 40, 30, 200][i], N), cap: { method: 'C', N, ctl: { success: true, sentAtDeltas: N, tResp: 100, ...o } }, tContent: 200 }));
  assert.equal(run('C', cOk()).per[64].iii, true); assert.equal(run('C', cOk({ success: false })).per[64].iii, false); assert.equal(run('C', cOk({ tResp: 500 })).per[64].iii, false, 'success after the content began');
  const aRec = (cache) => set((i) => ({ arm: 'CAP-64', thinkTokDeltas: Math.min([300, 250, 40, 30, 200][i], N), thinkTokAcct: null, cap: { method: 'A', N, aborted: true, phase2: { cachedTokens: cache } } }));
  assert.equal(run('A', aRec(5000 + N - 4)).per[64].iii, true, 'cache >= phase-1 prompt (80 + 4920) + N - 4'); assert.equal(run('A', aRec(5000 + N - 5)).per[64].iii, false);
});
test('P4 calibration: a mutant that does NOT overrun (a broken mutant) makes the method UNCALIBRATED; a capped-like mutant ending in QCLOSE fails the (iii) calibration', () => {
  const tame = set((i) => ({ arm: 'CAP-64', thinkTokDeltas: 30, thinkTokAcct: 30, reasoning: 'x' }));
  const r = run('S', capS(), tame); assert.equal(r.calibrated, false); assert.equal(r.pass, false); assert.equal(r.per[64].mutant.failsI, false);
  const spoof = set((i) => ({ arm: 'CAP-64', thinkTokDeltas: [300, 250, 40, 30, 200][i], thinkTokAcct: [300, 250, 40, 30, 200][i], reasoning: `x${QCLOSE}` }));
  const r2 = run('S', capS(), spoof); assert.equal(r2.per[64].mutant.failsIII, false); assert.equal(r2.pass, false);
});
test('P4 method pass = (i)+(iii) for every kept N, (ii) for at least one N; none kept = no pass', () => {
  const sets = { 64: { low: { caps: capS(), refs } }, 192: { low: { caps: capS(), refs: set(() => ({ thinkTokDeltas: 100, thinkTokAcct: 100 })) } } };   // N 192: refs never exceed -> unproven
  const r = P.p4Method({ method: 'S', Tmsg: TMSG, sets, mutants: { 64: mutants, 192: mutants } }); assert.deepEqual(r.kept, [64]); assert.equal(r.pass, true); assert.equal(r.per[192].dropped, 'cap unproven at N');
  assert.equal(P.p4Method({ method: 'S', Tmsg: TMSG, sets: { 192: sets[192] }, mutants: {} }).pass, false);
  assert.equal(P.p4Method({ method: 'S', Tmsg: TMSG, sets: { 64: sets[64] }, mutants: { 64: mutants }, redundant: [64] }).pass, false, 'redundant N dropped');
});

test('E_cap: LOW p90 (= the max over 5) <= 192 -> high; above -> low. Redundant caps: reference max <= N drops that arm', () => {
  assert.equal(P.chooseEcap(set(() => ({ thinkTokDeltas: 192, thinkTokAcct: 192 }))), 'high'); assert.equal(P.chooseEcap(set((i) => ({ thinkTokDeltas: i === 4 ? 193 : 10, thinkTokAcct: i === 4 ? 193 : 10 }))), 'low');
  assert.deepEqual(P.redundantCaps(set((i) => ({ thinkTokDeltas: [300, 250, 40, 30, 200][i], thinkTokAcct: [300, 250, 40, 30, 200][i] }))), ['CAP-512']);
  assert.deepEqual(P.redundantCaps(set(() => ({ thinkTokDeltas: 600, thinkTokAcct: 600 }))), []);
});

test('P5: block hits (requests 2-5 with prompt_n <= 4000) at least OFF-a minus 1; the switch penalties are read on t_any', () => {
  const blk = (hits) => [base({ promptTokens: 5000 }), ...[0, 1, 2, 3].map((i) => base({ promptTokens: i < hits ? 80 : 5000, tAny: 300 }))];
  const r = P.p5Blocks({ 'OFF-a': blk(4), LOW: blk(3), HIGH: blk(2) }); assert.deepEqual([r.perArm['OFF-a'].ok, r.perArm.LOW.ok, r.perArm.HIGH.ok], [true, true, false]);
  const seq = [900, 2100, 880, 2200, 890].map((t) => base({ tAny: t })), sw = P.p5Switch({ seq, blocks: { 'OFF-a': blk(4), LOW: [base(), ...[1, 2, 3, 4].map(() => base({ promptTokens: 80, tAny: 400 }))] } });
  assert.equal(sw.penaltyOFF, 885 - 300); assert.equal(sw.penaltyLOW, 2150 - 400);
});
test('P6: OFF |predicted - content| <= 2, thinking |predicted - (reasoning + content)| <= 3 on >= 95 %; a broken accounting fails and labels approximate', () => {
  const good = [...Array(20)].map(() => base({ nReasoning: 0, nContent: 50, evalTokens: 51, thinkTokAcct: 1, thinkTokDeltas: 0 })).concat([...Array(20)].map(() => base({ nReasoning: 100, nContent: 50, evalTokens: 152 })));
  assert.equal(P.p6(good).pass, true);
  const bad = good.map((r, i) => (i % 2 ? { ...r, evalTokens: r.evalTokens + 20 } : r)); const b = P.p6(bad); assert.equal(b.pass, false); assert.equal(b.approx, true);
  assert.equal(P.p6([]).pass, false);
});
test('P7: max_tokens 48 on LOW: finish length with no content passes; content or finish stop fails', () => {
  assert.equal(P.p7(base({ finish: 'length', nContent: 0 })).pass, true); assert.equal(P.p7(base({ finish: 'length', nContent: 3 })).pass, false); assert.equal(P.p7(base({ finish: 'stop', nContent: 0 })).pass, false);
});
test('P8: every thinking record has reasoning chars and no tags; OFF has none', () => {
  const recs = [base({ arm: 'LOW' }), base({ arm: 'OFF-a', thinkChars: 0 })]; assert.equal(P.p8(recs).pass, true);
  assert.equal(P.p8([...recs, base({ arm: 'HIGH', thinkChars: 0 })]).pass, false); assert.equal(P.p8([...recs, base({ arm: 'HIGH', leak: { tags: true } })]).pass, false); assert.equal(P.p8([...recs, base({ arm: 'OFF-b', thinkChars: 5 })]).pass, false);
});
test('P9: LOW < HIGH on >= 4 of 5 AND median ratio >= 1.5', () => {
  const low = set(() => ({ thinkTokDeltas: 100, thinkTokAcct: 100 }));
  assert.equal(P.p9(low, set(() => ({ thinkTokDeltas: 400, thinkTokAcct: 400 }))).pass, true);
  assert.equal(P.p9(low, set(() => ({ thinkTokDeltas: 120, thinkTokAcct: 120 }))).pass, false, 'ratio 1.2');
  assert.equal(P.p9(low, set((i) => ({ thinkTokDeltas: i < 3 ? 400 : 50, thinkTokAcct: i < 3 ? 400 : 50 }))).pass, false, '3 of 5 only');
  assert.equal(P.p9(set(() => ({ thinkTokDeltas: 0, thinkTokAcct: 0 })), set(() => ({ thinkTokDeltas: 100, thinkTokAcct: 100 }))).pass, true);
});
test('P10: estimate over 5.0 h applies the cut order LOW-ns, HIGH, CAP-512, CAP-64 until it fits; never the protected arms', () => {
  const per = { 'OFF-a': 5000, 'OFF-b': 5000, LOW: 30000, 'CAP-192': 20000, 'LOW-ns': 30000, HIGH: 90000, 'CAP-512': 40000, 'CAP-64': 15000 };
  const kept = Object.keys(per); const r = P.p10({ perArmMs: Object.fromEntries(kept.map((a) => [a, per[a] * 1.8])), keptArms: kept, loadMs: 60000 });
  assert.ok(r.estimateH > 5); assert.deepEqual(r.cuts, ['LOW-ns']); assert.equal(r.fits, true); assert.ok(r.finalH < r.estimateH);
  const small = P.p10({ perArmMs: Object.fromEntries(kept.map((a) => [a, 1000])), keptArms: kept }); assert.deepEqual(small.cuts, []); assert.equal(small.fits, true);
  const huge = P.p10({ perArmMs: Object.fromEntries(kept.map((a) => [a, 600000])), keptArms: kept }); assert.deepEqual(huge.cuts, ['LOW-ns', 'HIGH', 'CAP-512', 'CAP-64']); assert.deepEqual(huge.arms.sort(), ['CAP-192', 'LOW', 'OFF-a', 'OFF-b']); assert.equal(huge.fits, false);
});
test('P11: VRAM peak <= 15,360 MiB; private growth > 2,048 MB replaces R by peak + 2,048', () => {
  assert.equal(P.p11({ vramPeakMiB: 15000, privateAfterLoadMB: 18000, privateMaxMB: 19000, R: 18400 }).R, 18400);
  const g = P.p11({ vramPeakMiB: 15400, privateAfterLoadMB: 18000, privateMaxMB: 21000, R: 18400 }); assert.equal(g.vramOk, false); assert.equal(g.R, 23048); assert.equal(g.replaced, true);
});
test('C14 P12: identical -> same; one changed byte -> differs but the long common prefix fails the prefix clause; equal over 60 % fails; independent texts pass', () => {
  const t = (s) => Object.fromEntries(IDS.map((id) => [id, s]));
  const long = 'abcdefghij'.repeat(10);
  assert.equal(P.p12(t(long), t(long)).differ, 0); assert.equal(P.p12(t(long), t(long)).pass, false);
  const oneByte = P.p12(t(long), t(`${long.slice(0, 99)}Z`)); assert.equal(oneByte.differ, 5); assert.equal(oneByte.pass, false); assert.equal(oneByte.prefixOk, 0);
  const sixty = P.p12(t(long), t(long.slice(0, 60) + 'q'.repeat(40))); assert.equal(sixty.pass, false);
  const indep = P.p12(t(long), t('zyxwvutsrq'.repeat(10))); assert.equal(indep.pass, true);
  assert.equal(P.p12(Object.fromEntries(IDS.map((id, i) => [id, i < 3 ? long : 'k'.repeat(100)])), Object.fromEntries(IDS.map((id, i) => [id, i < 3 ? 'm'.repeat(100) : 'k'.repeat(100)]))).pass, false, 'differ on 3 of 5');
  assert.equal(P.p12Decide({ pass: false }, null).seedFallback, true); assert.equal(P.p12Decide({ pass: false }, { pass: false }).verdict, 'stop'); assert.equal(P.p12Decide({ pass: false }, { pass: true }).verdict, 'pass-with-seeds'); assert.equal(P.p12Decide({ pass: true }, null).verdict, 'pass');
});
test('stop/drop rules: P1 stop, LOW zero tokens, P8 stop, P9 drops HIGH, HIGH runaway >= 3 drops HIGH, no cap method drops the CAP arms, redundant arm dropped', () => {
  const okLow = set(() => ({ thinkTokDeltas: 100, thinkTokAcct: 100 })), p4ok = { per: { 64: {}, 192: {}, 512: {} } };
  const clean = { p0: { status: 'pass' }, p1: { verdict: 'pass' }, low: okLow, p8: { pass: true, bad: [] }, p9: { pass: true }, p12: { verdict: 'pass' }, highRunaway: 0, p4: p4ok, redundant: [] };
  assert.deepEqual(P.stopDrop(clean), { stops: [], drops: [], notes: [] });
  assert.equal(P.stopDrop({ ...clean, p1: { verdict: 'stop', why: 'x' } }).stops.length, 1);
  assert.equal(P.stopDrop({ ...clean, low: set(() => ({ thinkTokDeltas: 0, thinkTokAcct: 0 })) }).stops.length, 1);
  assert.equal(P.stopDrop({ ...clean, p8: { pass: false, bad: ['a'] } }).stops.length, 1);
  assert.deepEqual(P.stopDrop({ ...clean, p9: { pass: false } }).drops, ['HIGH']); assert.deepEqual(P.stopDrop({ ...clean, highRunaway: 3 }).drops, ['HIGH']); assert.deepEqual(P.stopDrop({ ...clean, highRunaway: 2 }).drops, []);
  assert.deepEqual(P.stopDrop({ ...clean, p4: null }).drops, ['CAP-64', 'CAP-192', 'CAP-512']);
  assert.deepEqual(P.stopDrop({ ...clean, p4: { per: { 64: {}, 192: { dropped: 'cap unproven at N' }, 512: {} } }, redundant: ['CAP-512'] }).drops.sort(), ['CAP-192', 'CAP-512']);
  assert.equal(P.stopDrop({ ...clean, p12: { verdict: 'stop' } }).stops.length, 1);
});
