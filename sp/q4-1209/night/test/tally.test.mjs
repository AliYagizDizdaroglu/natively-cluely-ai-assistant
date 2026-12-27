// tally-q4.mjs: the PREREG S5 decision rules, calibrated edge by edge. Synthetic data with exactly controlled W / A / holes / first-word numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const NIGHT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (f) => import(pathToFileURL(path.join(NIGHT, f)).href);
const T = await imp('tally-q4.mjs'), C = await imp('config.mjs'), RU = await imp('runs.mjs');

const mkRoster = () => ({
  b1: { ids: Array.from({ length: 43 }, (_, i) => `B${String(i).padStart(2, '0')}`), meta: {} },
  h40d: { ids: Array.from({ length: 44 }, (_, i) => (i < 20 ? `H${String(i).padStart(2, '0')}F` : `H${String(i).padStart(2, '0')}`)), meta: {} },
  s50m: { ids: Array.from({ length: 39 }, (_, i) => (i < 11 ? `S${String(i).padStart(2, '0')}F` : `S${String(i).padStart(2, '0')}`)), meta: {} },
});
const ALL = mkRoster();
// spec per arm: { w, a, holes, ttft, p50, hang, guard, incomplete:[run keys], loadMs } -> builds runs (records) and key tags and verdicts
function build(spec, { gates, s1, s0, skipVerdict } = {}) {
  const runs = {}, tags = {}, verdicts = {}, holes = [], excludedRuns = []; let n = 0;
  for (const [arm, s] of Object.entries(spec)) {
    const slots = []; // every answer of the arm in order: [run, roster, id]
    for (const run of Object.keys(C.RUN_SPEC)) {
      const items = RU.itemsFor(run, ALL);
      const complete = !(s.incomplete ?? []).includes(run);
      const id = `${arm}-${run}`;
      const records = items.map((it, i) => ({ id: it.id, roster: it.roster, status: 'ok', ttft: s.ttft ?? 500, words: 40, spoken: 'x', tokPerS: 70, guard: undefined }));
      runs[id] = { header: { id, arm, run, set: C.RUN_SPEC[run].set, repeat: C.RUN_SPEC[run].repeat, status: complete ? 'complete' : 'INCONCLUSIVE', loadMs: s.loadMs ?? 8000, guardFires: 0, eye: { start: { ok: true, state: 'on' }, end: 'on' }, gpuPeakMiB: 14000 }, records: complete ? records : [] };
      if (!complete) { excludedRuns.push(id); continue; }
      items.forEach((it, i) => slots.push({ run, it, rec: records[i] }));
    }
    slots.forEach((sl, k) => {   // class assignment over the arm's answers: holes first, then wrong, then acceptable, rest weak
      if (k < (s.holes ?? 0)) { sl.rec.spoken = ''; sl.rec.status = 'empty'; sl.rec.ttft = null; holes.push({ arm, run: sl.run, repeat: C.RUN_SPEC[sl.run].repeat, set: C.RUN_SPEC[sl.run].set, roster: sl.it.roster, id: sl.it.id }); sl.cls = null; }
      else if (k < (s.holes ?? 0) + (s.hang ?? 0)) { sl.rec.status = 'hang'; sl.rec.ttft = null; sl.rec.spoken = ''; holes.push({ arm, run: sl.run, repeat: C.RUN_SPEC[sl.run].repeat, set: C.RUN_SPEC[sl.run].set, roster: sl.it.roster, id: sl.it.id }); sl.cls = null; }
      else { const j = k - (s.holes ?? 0) - (s.hang ?? 0); sl.cls = j < s.w ? 'w' : j < s.w + s.a ? 'g' : 'k'; }
    });
    for (let k = 0; k < (s.guard ?? 0); k++) { const sl = slots.filter((x) => x.cls)[k]; sl.rec.guard = { fired: true, first: { status: 'empty' } }; runs[`${arm}-${sl.run}`].header.guardFires++; }
    if (s.p90ttft !== undefined) { const live = slots.filter((x) => x.cls); const nHigh = Math.ceil(0.12 * slots.length); live.slice(-nHigh).forEach((sl) => { sl.rec.ttft = s.p90ttft; }); }
    for (const sl of slots.filter((x) => x.cls)) {
      const tag = `${arm}-${sl.run}-${sl.it.roster}`.replace(/[^a-z0-9-]/gi, '');
      (tags[tag] ??= {})[sl.it.id] = { arm, run: `${arm}-${sl.run}`, repeat: C.RUN_SPEC[sl.run].repeat, roster: sl.it.roster };
      const c = sl.cls === 'w' ? { correctness: 0, on_topic: 2 } : sl.cls === 'g' ? { correctness: 2, on_topic: 2 } : { correctness: 1, on_topic: 2 };
      (verdicts[tag] ??= {})[sl.it.id] = c;
    }
    n += slots.length;
  }
  if (skipVerdict) { const t = Object.keys(verdicts)[0], id = Object.keys(verdicts[t])[0]; delete verdicts[t][id]; }
  const key = tags;
  const pass = (a) => ({ verdict: 'PASS', pass: true, peakMiB: 15000, riseMiB: 13000, eye: { start: { ok: true, state: 'on' }, end: 'on' } });
  return { all: ALL, key, verdicts, runs, gates: gates ?? { g2: pass(), g3: pass() }, s1: s1 ?? { chosen: 'R0', concernOpen: true, units: {}, notes: [] }, s0: s0 ?? { status: 'PASS' } };
}
const base = { w: 7, a: 280 };
const tally = (spec, o) => T.tallyQ4(build(spec, o));
const outcome = (spec, o) => tally(spec, o).outcome.verdict;

// -------- rule 1: W edge --------
test('rule 1 wrong edge (rev1: margin +2): W_G = W_38 + 2 qualifies; W_G = W_38 + 3 does not', () => {
  assert.equal(outcome({ q38: base, g2: { ...base, w: 9 } }, { gates: { g2: pass(), g3: fail() } }), 'REPLACE g2');
  const t = tally({ q38: base, g2: { ...base, w: 10 } }, { gates: { g2: pass(), g3: fail() } });
  assert.equal(t.outcome.verdict, 'KEEP'); assert.match(t.arms.g2.reasons.join(), /wrong/);
});
test('grey zone: an eligible arm with W_G - W_38 = 3 or 4 is KEEP (grey zone); 5 is a plain KEEP; 2 replaces', () => {
  for (const w of [10, 11]) { const t = tally({ q38: base, g2: { ...base, w } }, { gates: { g2: pass(), g3: fail() } }); assert.equal(t.outcome.verdict, 'KEEP'); assert.deepEqual(t.outcome.grey, ['g2']); assert.match(T.formatTally(t), /KEEP \(grey zone/); }
  const t5 = tally({ q38: base, g2: { ...base, w: 12 } }, { gates: { g2: pass(), g3: fail() } }); assert.equal(t5.outcome.verdict, 'KEEP'); assert.deepEqual(t5.outcome.grey, []);
  assert.deepEqual(tally({ q38: base, g2: { ...base, w: 9 } }, { gates: { g2: pass(), g3: fail() } }).outcome.grey, []);
});
test('grey zone needs ELIGIBILITY: an ineligible arm with W diff 3 is a plain KEEP, not grey', () => {
  const t = tally({ q38: base, g2: { ...base, w: 10, holes: 1 } }, { gates: { g2: pass(), g3: fail() } }); assert.deepEqual(t.outcome.grey, []);
});
// -------- rule 1: A edge --------
test('rule 1 acceptable edge: A_G = A_38 - 13 qualifies; A_G = A_38 - 14 does not', () => {
  assert.equal(outcome({ q38: base, g2: { ...base, a: 267 } }, { gates: { g2: pass(), g3: fail() } }), 'REPLACE g2');
  const t = tally({ q38: base, g2: { ...base, a: 266 } }, { gates: { g2: pass(), g3: fail() } });
  assert.equal(t.outcome.verdict, 'KEEP'); assert.match(t.arms.g2.reasons.join(), /acceptable/);
});
// -------- eligibility --------
test('eligibility p90: first-word p90 = 8,333 ms qualifies, 8,334 does not', () => {
  assert.equal(outcome({ q38: base, g2: { ...base, ttft: 500, p90ttft: 8333 } }, { gates: { g2: pass(), g3: fail() } }), 'REPLACE g2');
  const t = tally({ q38: base, g2: { ...base, ttft: 500, p90ttft: 8334 } }, { gates: { g2: pass(), g3: fail() } });
  assert.equal(t.outcome.verdict, 'KEEP'); assert.match(t.arms.g2.reasons.join(), /p90/);
});
test('eligibility holes: 0 holes qualifies; ONE hole (empty after the guard) makes the arm ineligible (KEEP)', () => {
  const t = tally({ q38: base, g2: { ...base, holes: 1 } }, { gates: { g2: pass(), g3: fail() } });
  assert.equal(t.arms.g2.state, 'INELIGIBLE'); assert.equal(t.outcome.verdict, 'KEEP'); assert.match(t.arms.g2.reasons.join(), /hole/);
});
test('eligibility: a hang/error that survived the retry makes the arm ineligible', () => {
  const t = tally({ q38: base, g2: { ...base, hang: 1 } }, { gates: { g2: pass(), g3: fail() } });
  assert.equal(t.arms.g2.state, 'INELIGIBLE'); assert.match(t.arms.g2.reasons.join(), /hang|error/);
});
test('guard fires are reported and do NOT disqualify; a REPLACE with fires > 0 says the app needs an equivalent retry', () => {
  const t = tally({ q38: base, g2: { ...base, guard: 3 } }, { gates: { g2: pass(), g3: fail() } });
  assert.equal(t.outcome.verdict, 'REPLACE g2'); assert.equal(t.arms.g2.guardFires, 3);
  assert.match(T.formatTally(t), /equivalent retry/);
});
test('an arm whose runs are not all complete is INCONCLUSIVE (not KEEP); with a hole in the complete runs it is already INELIGIBLE', () => {
  const t = tally({ q38: base, g2: { ...base, incomplete: ['full2'] } }, { gates: { g2: pass(), g3: fail() } });
  assert.equal(t.arms.g2.state, 'INCONCLUSIVE'); assert.equal(t.outcome.verdict, 'INCONCLUSIVE');
  const t2 = tally({ q38: base, g2: { ...base, incomplete: ['full2'], holes: 1 } }, { gates: { g2: pass(), g3: fail() } });
  assert.equal(t2.arms.g2.state, 'INELIGIBLE'); assert.equal(t2.outcome.verdict, 'KEEP');
});
// -------- outcome --------
function pass() { return { verdict: 'PASS', pass: true, peakMiB: 15000, riseMiB: 13000, eye: { start: { ok: true, state: 'on' }, end: 'on' } }; }
function fail() { return { verdict: 'FAIL', pass: false, peakMiB: 15500, reasons: ['peak'] }; }
function inc() { return { verdict: 'INCONCLUSIVE', pass: false, reasons: ['sampler'] }; }
test('outcome: both gates FAIL -> KEEP without any S3 run (Q38 never ran)', () => {
  const t = T.tallyQ4({ all: ALL, key: null, verdicts: {}, runs: {}, gates: { g2: fail(), g3: fail() }, s1: null, s0: { status: 'PASS' } });
  assert.equal(t.outcome.verdict, 'KEEP');
});
test('outcome: one gate FAIL and the other INCONCLUSIVE -> INCONCLUSIVE', () => {
  const t = T.tallyQ4({ all: ALL, key: null, verdicts: {}, runs: {}, gates: { g2: fail(), g3: inc() }, s1: null, s0: { status: 'PASS' } });
  assert.equal(t.outcome.verdict, 'INCONCLUSIVE');
});
test('outcome: S0 STOP -> INCONCLUSIVE whatever else exists', () => {
  assert.equal(outcome({ q38: base, g2: base }, { gates: { g2: pass(), g3: fail() }, s0: { status: 'STOP', reasons: ['x'] } }), 'INCONCLUSIVE');
});
test('outcome: Q38 incomplete -> INCONCLUSIVE', () => {
  assert.equal(outcome({ q38: { ...base, incomplete: ['fu3'] }, g2: base }, { gates: { g2: pass(), g3: fail() } }), 'INCONCLUSIVE');
});
test('outcome: a GSQ arm that failed rule 1 while the other is INCONCLUSIVE -> INCONCLUSIVE; with both final-failed -> KEEP', () => {
  assert.equal(outcome({ q38: base, g2: { ...base, w: 30 } }, { gates: { g2: pass(), g3: inc() } }), 'INCONCLUSIVE');
  assert.equal(outcome({ q38: base, g2: { ...base, w: 30 }, g3: { ...base, w: 30 } }), 'KEEP');
});
test('outcome: REPLACE when at least one arm qualifies even if the other failed or is INCONCLUSIVE', () => {
  assert.equal(outcome({ q38: base, g2: base }, { gates: { g2: pass(), g3: inc() } }), 'REPLACE g2');
});
// -------- rule 3 --------
test('rule 3: both qualify: fewer wrong if |W diff| >= 5 (edge 5 decides, 4 does not)', () => {
  assert.equal(outcome({ q38: { w: 12, a: 280 }, g2: { w: 12, a: 280 }, g3: { w: 7, a: 280 } }), 'REPLACE g3');
  // |dW| = 4 does not decide by wrong: falls through to acceptable (gap < 13), p50 (equal), then the lower gate peak
  const o = build({ q38: { w: 12, a: 280 }, g2: { w: 11, a: 280 }, g3: { w: 7, a: 280 } }); o.gates.g2.peakMiB = 14000; o.gates.g3.peakMiB = 15000;
  assert.equal(T.tallyQ4(o).outcome.verdict, 'REPLACE g2');
});
test('rule 3: acceptable decides at |dA| >= 13 (edge), not at 12', () => {
  assert.equal(outcome({ q38: base, g2: { w: 7, a: 280 }, g3: { w: 7, a: 293 } }), 'REPLACE g3');
  const o = build({ q38: base, g2: { w: 7, a: 280 }, g3: { w: 7, a: 292 } }); o.gates.g2.peakMiB = 14000;
  assert.equal(T.tallyQ4(o).outcome.verdict, 'REPLACE g2');   // 12 apart = tie -> p50 equal -> lower gate peak (g2)
});
test('rule 3: first-word p50 decides at a gap >= 100 ms (edge), not at 99', () => {
  assert.equal(outcome({ q38: base, g2: { ...base, ttft: 600 }, g3: { ...base, ttft: 500 } }), 'REPLACE g3');
  const o = build({ q38: base, g2: { ...base, ttft: 599 }, g3: { ...base, ttft: 500 } }); o.gates.g2.peakMiB = 14000;
  assert.equal(T.tallyQ4(o).outcome.verdict, 'REPLACE g2');
});
test('rule 3 last resort: the LOWER gate peak wins, either side (g3 lower -> g3)', () => {
  const o = build({ q38: base, g2: base, g3: base }); o.gates.g2.peakMiB = 15000; o.gates.g3.peakMiB = 14000;
  assert.equal(T.tallyQ4(o).outcome.verdict, 'REPLACE g3');
});
test('fit: a run over 15,360 MiB (peakOver) or fitNotHeld makes the arm INELIGIBLE; headroom < 512 MiB prints fit marginal', () => {
  const o = build({ q38: base, g2: base }, { gates: { g2: pass(), g3: fail() } }); o.runs['g2-fu1'].header.peakOver = true; o.runs['g2-fu1'].header.gpuPeakMiB = 15400;
  assert.equal(T.tallyQ4(o).arms.g2.state, 'INELIGIBLE');
  const m = build({ q38: base, g2: base }, { gates: { g2: pass(), g3: fail() } }); m.runs['g2-fu1'].header.gpuPeakMiB = 15000;
  assert.match(T.formatTally(T.tallyQ4(m)), /fit marginal/);
});
// -------- refusals --------
test('a missing verdict REFUSES the tally (never dropped, never counted)', () => {
  assert.throws(() => T.tallyQ4(build({ q38: base, g2: base }, { gates: { g2: pass(), g3: fail() }, skipVerdict: true })), /REFUSED.*verdict/i);
});
test('a verdict file with no entry at all for a tag REFUSES', () => {
  const o = build({ q38: base, g2: base }, { gates: { g2: pass(), g3: fail() } }); delete o.verdicts[Object.keys(o.verdicts)[0]];
  assert.throws(() => T.tallyQ4(o), /REFUSED/);
});
test('an unreadable verdict (correctness 3) REFUSES; a verdict for an id not in the file REFUSES', () => {
  const o = build({ q38: base, g2: base }, { gates: { g2: pass(), g3: fail() } }); const t = Object.keys(o.verdicts)[0], id = Object.keys(o.verdicts[t])[0];
  o.verdicts[t][id] = { correctness: 3, on_topic: 2 }; assert.throws(() => T.tallyQ4(o), /REFUSED|unreadable/);
  const o2 = build({ q38: base, g2: base }, { gates: { g2: pass(), g3: fail() } }); o2.verdicts[Object.keys(o2.verdicts)[0]].NOPE = { correctness: 2, on_topic: 2 };
  assert.throws(() => T.tallyQ4(o2), /REFUSED/);
});
test('answers must add up: 376 per arm (graded + holes) or the tally refuses', () => {
  const o = build({ q38: base, g2: base }, { gates: { g2: pass(), g3: fail() } }); const t = Object.keys(o.key).find((x) => x.startsWith('g2')); delete o.key[t][Object.keys(o.key[t])[0]];
  assert.throws(() => T.tallyQ4(o), /REFUSED/);
});
// -------- classification and counts --------
test('classes follow gates.mjs classOf: wrong = correctness 0 or on_topic 0; acceptable = 2 and 2; else weak; holes are neither', () => {
  const t = tally({ q38: { w: 5, a: 100, holes: 2 }, g2: base }, { gates: { g2: pass(), g3: fail() } });
  assert.deepEqual([t.arms.q38.W, t.arms.q38.A, t.arms.q38.K, t.arms.q38.H], [5, 100, 376 - 5 - 100 - 2, 2]);
  assert.equal(t.arms.q38.answers, 376);
});
test('wrong ids repeated in >= 2 runs are listed (reported, not deciding)', () => {
  const t = tally({ q38: base, g2: base }, { gates: { g2: pass(), g3: fail() } }); assert.ok(Array.isArray(t.arms.g2.repeatWrong));
});
test('first-word stat counts a guard fire as +Infinity (p90 over the arm\'s NAT records)', () => {
  const t = tally({ q38: base, g2: { ...base, guard: 60 } }, { gates: { g2: pass(), g3: fail() } });   // 60 / 376 = 16% Infinity > 10% -> p90 Infinity
  assert.equal(t.arms.g2.fwP90, Infinity); assert.equal(t.arms.g2.state, 'INELIGIBLE');
});
// -------- output --------
test('the report prints noise bands beside the differences, the S1 table with the RAM verdict, and eye contact per run and per gate', () => {
  const t = tally({ q38: base, g2: { ...base, w: 9 } }, { gates: { g2: pass(), g3: fail() }, s1: { chosen: 'R1', concernOpen: false, notes: ['R1 chosen'], units: { R0: { status: 'DONE', cost: 5000, fwP50: 800, tpsMean: 70, loadMs: 7000, allOk: true, onGpu: true, ramValid: true, metrics: { minAvail: 100 }, eye: { start: { state: 'on' }, end: 'on' } }, R1: { status: 'DONE', cost: 3000, fwP50: 800, tpsMean: 70, loadMs: 7000, allOk: true, onGpu: true, ramValid: true, metrics: { minAvail: 3000 }, eye: { start: { state: 'on' }, end: 'on' } } } } });
  const txt = T.formatTally(t);
  assert.match(txt, /within noise band 2/); assert.match(txt, /noise band 13/); assert.match(txt, /RAM VERDICT/); assert.match(txt, /F\* = R1/); assert.match(txt, /eye contact/i); assert.match(txt, /OUTCOME: REPLACE g2/);
  assert.match(txt, /g2-fu1.*eye on\/on/);
});
test('the outcome line names the failing condition for KEEP', () => {
  const t = tally({ q38: base, g2: { ...base, w: 30 } }, { gates: { g2: pass(), g3: fail() } }); assert.match(T.formatTally(t), /KEEP.*wrong/s);
});
test('review 5: string-typed scores ("0", "2") classify exactly like numbers (Number() coercion as buildFile)', () => {
  const o = build({ q38: base, g2: { ...base, w: 9 } }, { gates: { g2: pass(), g3: fail() } }); const ref = T.tallyQ4(o);
  for (const tag of Object.keys(o.verdicts)) for (const id of Object.keys(o.verdicts[tag])) { const v = o.verdicts[tag][id]; o.verdicts[tag][id] = { correctness: String(v.correctness), on_topic: String(v.on_topic) }; }
  const t = T.tallyQ4(o); assert.deepEqual([t.arms.g2.W, t.arms.g2.A, t.arms.q38.W], [ref.arms.g2.W, ref.arms.g2.A, ref.arms.q38.W]); assert.equal(t.arms.g2.W, 9);
});
// -------- PREREG amendment 3: G-arm peaks recomputed from gpu samples (q38 untouched) --------
test('amend 3: G peaks come from gpu samples, not the header: inherited 15,326 header -> own 14,482 -> not ineligible, not marginal; header printed beside', () => {
  const o = build({ q38: base, g2: base }, { gates: { g2: pass(), g3: fail() }, s0: { status: 'PASS', record: { gpuMiB: 1000 } } });
  const gpu = [];
  Object.values(o.runs).forEach((r, i) => { r.header.startedAtMs = 1000 * (i + 1); r.header.endedAtMs = 1000 * (i + 1) + 900; });
  for (const r of Object.values(o.runs)) {
    const s = r.header.startedAtMs;
    if (r.header.arm === 'g2') { r.header.gpuPeakMiB = 15326; r.header.peakOver = true; gpu.push({ t: s + 10, memMB: 15326 }, { t: s + 100, memMB: 1100 }, { t: s + 200, memMB: 14482 }); }
    else gpu.push({ t: s + 10, memMB: 20000 }, { t: s + 100, memMB: 1100 });   // q38 runs would blow the gate if they were recomputed
  }
  o.gpu = gpu;
  const t = T.tallyQ4(o);
  assert.equal(t.arms.g2.vramPeakMiB, 14482); assert.equal(t.arms.g2.peakOver, false); assert.equal(t.arms.g2.fitMarginal, false); assert.equal(t.arms.g2.state, 'QUALIFIES');
  assert.equal(t.arms.g2.handoffNotSeen.length, 0);
  assert.equal(t.arms.q38.vramPeakMiB, 14000, 'q38 keeps its header peak');
  const txt = T.formatTally(t); assert.match(txt, /g2-fu1 .*VRAM peak 15326 .*own 14482/);
});
test('amend 3: own peak above 15,360 makes the arm INELIGIBLE; headroom < 512 prints fit marginal; handoff-not-seen runs are reported', () => {
  const mk = (peak, dropped) => {
    const o = build({ q38: base, g2: base }, { gates: { g2: pass(), g3: fail() }, s0: { status: 'PASS', record: { gpuMiB: 1000 } } }); const gpu = [];
    Object.values(o.runs).forEach((r, i) => { r.header.startedAtMs = 1000 * (i + 1); r.header.endedAtMs = 1000 * (i + 1) + 900; });
    for (const r of Object.values(o.runs)) { const s = r.header.startedAtMs; if (r.header.arm === 'g2') { r.header.gpuPeakMiB = 1; if (dropped) gpu.push({ t: s + 10, memMB: 1100 }); gpu.push({ t: s + 200, memMB: peak }); } }
    o.gpu = gpu; return o;
  };
  assert.equal(T.tallyQ4(mk(15400, true)).arms.g2.state, 'INELIGIBLE');
  assert.match(T.formatTally(T.tallyQ4(mk(15000, true))), /fit marginal/);
  const n = T.tallyQ4(mk(14000, false)); assert.equal(n.arms.g2.handoffNotSeen.length, 6);
  assert.match(T.formatTally(n), /handoff not seen.*g2-fu1/);
});
test('constants come from config.mjs', () => { assert.equal(C.S5.wrongMargin, 2); assert.equal(C.S5.accMargin, 13); assert.equal(C.S5.deadlineMs, 8333); assert.equal(C.ANSWERS_PER_ARM, 376); });
