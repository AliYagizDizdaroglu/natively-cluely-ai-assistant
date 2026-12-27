// The step 1 decision rule (PREREG 1.4): PASS / FAIL / INCONCLUSIVE paths, WoW present vs absent (N1), every criterion at its boundary, INFRA reasons, memory stop, U1-P.
import test from 'node:test';
import assert from 'node:assert/strict';
import { judgeStep1, judgeU1P, pressureCreated, infraReasons, disposition, latency, crashEvidence } from '../verdict1.mjs';

const fw60 = (f = (i) => 1000 + (i % 7) * 50) => Array.from({ length: 60 }, (_, i) => f(i));
const good = (o = {}) => ({
  wow: false, wowNames: [], n: 60, ok: 60, fw: fw60(), memStop: null, hostAlloc: 0, vramLines: 0, loadError: null, llamaAliveEnd: true, e2004: 0, events: [], exits: [],
  heartbeat: { live: true, fps: 29.5 }, eyeEnd: 'on', broadcastAliveEnd: true, thermalHot: false, foreignWork: false,
  ram: { valid: true, availMin: 5000, availP10: 6000, headroomMin: 9000 }, ...o,
});
const R1 = { fw: Array.from({ length: 20 }, (_, i) => 1000 + (i % 7) * 50), p50: 1723, p90: 2881 };
const j = (u1, extra = {}) => judgeStep1({ u1, u0: good(), u1p: { status: 'NOT-RUN', cause: 'WoW present' }, ...extra });
const U1P_OK = { status: 'DONE', pressure: { created: true }, loadOk: true, hostAlloc: 0, ok: 24, maxFw: 3000, crashExit: false };

test('step 1: everything good, WoW absent, U0 paired, U1-P not run = PASS with the label naming the untested pressure', () => {
  const r = j(good()); assert.equal(r.verdict, 'PASS'); assert.match(r.label, /^PASS \(commit pressure untested: /); assert.deepEqual(r.fails, []); assert.deepEqual(r.incs, []);
});
test('step 1: U1-P tested and held = plain PASS; the criterion 6 note says so', () => {
  const r = j(good(), { u1p: U1P_OK }); assert.equal(r.verdict, 'PASS'); assert.equal(r.label, 'PASS'); assert.equal(r.criteria.c6.tested, true);
});
test('c2: 59/60 ok = FAIL (WoW absent or present); 60/60 with n 60 passes', () => {
  assert.equal(j(good({ ok: 59 })).verdict, 'FAIL'); assert.equal(j(good({ ok: 59, wow: true })).verdict, 'FAIL'); assert.equal(j(good({ n: 59, ok: 59 })).verdict, 'FAIL');
});
test('c1: a host allocation line = FAIL with WoW present or absent', () => {
  assert.equal(j(good({ hostAlloc: 1 })).verdict, 'FAIL'); assert.equal(j(good({ hostAlloc: 1, wow: true })).verdict, 'FAIL');
});
test('c1: a watched main pid exiting with crash evidence = FAIL (a 1000/1001 event naming it, a non-zero code, or event 2004 in U1); WoW does not soften it', () => {
  for (const o of [{ exits: [{ name: 'Natively.exe', code: null }], events: [{ id: 1000, proc: 'natively.exe' }] }, { exits: [{ name: 'chrome.exe', code: null }], events: [{ id: 1001, proc: 'Chrome.exe' }] },
    { exits: [{ name: 'claude.exe', code: 3 }] }, { exits: [{ name: 'NVIDIA Broadcast.exe', code: null }], e2004: 1 }]) {
    assert.equal(j(good(o)).verdict, 'FAIL', JSON.stringify(o)); assert.equal(j(good({ ...o, wow: true })).verdict, 'FAIL');
  }
});
test('c1: a watched exit with NO crash evidence (code 0 / unknown, no event) = INCONCLUSIVE (closed by user?), never FAIL', () => {
  const r = j(good({ exits: [{ name: 'chrome.exe', code: 0 }] })); assert.equal(r.verdict, 'INCONCLUSIVE'); assert.match(r.incs.join(), /closed by user/);
  assert.equal(j(good({ exits: [{ name: 'chrome.exe', code: null }], events: [{ id: 1000, proc: 'other.exe' }] })).verdict, 'INCONCLUSIVE');
});
test('c1: event 2004 alone: WoW absent = FAIL, WoW present = INCONCLUSIVE (foreign load)', () => {
  assert.equal(j(good({ e2004: 1 })).verdict, 'FAIL'); const w = j(good({ e2004: 2, wow: true })); assert.equal(w.verdict, 'INCONCLUSIVE'); assert.match(w.incs.join(), /foreign load/);
});
test('c3: Available min >= 2,048 AND p10 >= 4,096 (boundaries); failing = FAIL without WoW, INCONCLUSIVE with it', () => {
  const ram = (a, b) => ({ valid: true, availMin: a, availP10: b, headroomMin: 9000 });
  assert.equal(j(good({ ram: ram(2048, 4096) })).verdict, 'PASS'); assert.equal(j(good({ ram: ram(2047, 4096) })).verdict, 'FAIL'); assert.equal(j(good({ ram: ram(2048, 4095) })).verdict, 'FAIL');
  assert.equal(j(good({ ram: ram(2047, 4096), wow: true })).verdict, 'INCONCLUSIVE'); assert.equal(j(good({ ram: ram(2048, 4095), wow: true })).verdict, 'INCONCLUSIVE');
});
test('c4: commit headroom min >= 4,096 (boundary); FAIL without WoW, INCONCLUSIVE with it', () => {
  const ram = (h) => ({ valid: true, availMin: 5000, availP10: 6000, headroomMin: h });
  assert.equal(j(good({ ram: ram(4096) })).verdict, 'PASS'); assert.equal(j(good({ ram: ram(4095) })).verdict, 'FAIL'); assert.equal(j(good({ ram: ram(4095), wow: true })).verdict, 'INCONCLUSIVE');
});
test('c5 with U0: median paired diff <= max(0.15 x p50_U0, 100 ms): p50_U0 = 1,000 -> 150 ok, 151 fails; the floor 100 applies when p50 is small', () => {
  const u0 = good({ fw: Array(60).fill(1000) });
  assert.equal(judgeStep1({ u1: good({ fw: Array(60).fill(1150) }), u0 }).verdict, 'PASS'); assert.equal(judgeStep1({ u1: good({ fw: Array(60).fill(1151) }), u0 }).verdict, 'FAIL');
  const u0s = good({ fw: Array(60).fill(300) }); assert.equal(judgeStep1({ u1: good({ fw: Array(60).fill(400) }), u0: u0s }).verdict, 'PASS'); assert.equal(judgeStep1({ u1: good({ fw: Array(60).fill(401) }), u0: u0s }).verdict, 'FAIL');
});
test('c5 with U0: p90_U1 <= max(1.15 x p90_U0, p90_U0 + 300): 10 slow slots of 60 push p90; each side of the bound', () => {
  const u0 = good({ fw: Array(60).fill(1000) });
  const slow = (v) => fw60((i) => (i < 7 ? v : 1000));   // 7 of 60 above -> p90 (index 54) is the slow value
  assert.equal(judgeStep1({ u1: good({ fw: slow(1300) }), u0 }).verdict, 'PASS'); assert.equal(judgeStep1({ u1: good({ fw: slow(1301) }), u0 }).verdict, 'FAIL');
  assert.equal(judgeStep1({ u1: good({ fw: slow(1301), wow: true }), u0 }).verdict, 'INCONCLUSIVE');
});
test('c5 always: max first word <= 8,333 (8,333 passes, 8,334 fails: FAIL without WoW, INCONCLUSIVE with it); a missing first word (null) is +Infinity and fails', () => {
  const u0 = good({ fw: Array(60).fill(1000) }), at = (v) => fw60((i) => (i === 3 ? v : 1000));
  assert.equal(judgeStep1({ u1: good({ fw: at(8333) }), u0, ref: R1 }).verdict, 'PASS'); assert.equal(judgeStep1({ u1: good({ fw: at(8334) }), u0 }).verdict, 'FAIL');
  assert.equal(judgeStep1({ u1: good({ fw: at(8334), wow: true }), u0 }).verdict, 'INCONCLUSIVE'); assert.equal(judgeStep1({ u1: good({ fw: at(null) }), u0 }).verdict, 'FAIL');
});
test('c5: Infinity vs Infinity pairs to a 0 difference (both missed), so a guarded retry in both units does not itself fail the median', () => {
  const both = fw60((i) => (i % 2 ? null : 1000)); assert.equal(judgeStep1({ u1: good({ fw: both }), u0: good({ fw: both }) }).criteria.latency.medianDiff, 0);
  assert.equal(latency([1000], { label: 'U0', fw: [null] }).medianDiff, -Infinity);
});
test('c5 U0 skipped (WoW absent at U0 or U0 never ran): the reference is R1 by POSITION over U1\'s first 20 slots, labelled; p50/p90 come from the file', () => {
  const u1 = good({ fw: fw60((i) => (i < 20 ? 1000 + (i % 7) * 50 : 3000)) });
  const r = judgeStep1({ u1, u0: null, ref: R1 }); assert.equal(r.verdict, 'PASS'); assert.match(r.notes.join(), /s1-R1\.json/); assert.equal(r.criteria.latency.ref, 'R1');
  const dLim = Math.max(0.15 * 1723, 100);   // 258.45
  const worse = good({ fw: fw60((i) => (i < 20 ? R1.fw[i] + 259 : 3000)) }); assert.equal(judgeStep1({ u1: worse, ref: R1 }).verdict, 'FAIL'); assert.ok(dLim < 259);
  const ok = good({ fw: fw60((i) => (i < 20 ? R1.fw[i] + 258 : 3000)) }); assert.equal(judgeStep1({ u1: ok, ref: R1 }).verdict, 'PASS');
  const wowU1 = good({ fw: fw60((i) => (i < 20 ? R1.fw[i] + 259 : 3000)), wow: true }); assert.equal(judgeStep1({ u1: wowU1, ref: R1 }).verdict, 'INCONCLUSIVE');
});
test('c5: U0 with WoW present, with a memory stop or with INFRA reasons is NOT used as the reference (R1 is); U0 reported, not judged', () => {
  const u1 = good({ fw: Array(60).fill(1000) });
  for (const bad of [good({ wow: true, fw: Array(60).fill(10) }), good({ memStop: { why: 'x' }, fw: Array(60).fill(10) }), good({ foreignWork: true, fw: Array(60).fill(10) })]) { const r = judgeStep1({ u1, u0: bad, ref: R1 }); assert.equal(r.criteria.latency.ref, 'R1'); }
});
test('c5: no reference at all (no U0, no R1) = INCONCLUSIVE "no latency reference usable"; the 8,333 ms max is still enforced', () => {
  const r = judgeStep1({ u1: good(), u0: null, ref: null }); assert.equal(r.verdict, 'INCONCLUSIVE'); assert.match(r.incs.join(), /no latency reference usable/);
  assert.equal(judgeStep1({ u1: good({ fw: fw60((i) => (i === 0 ? 9000 : 1000)) }), u0: null, ref: null }).verdict, 'FAIL');
});
test('INFRA reasons each make U1 INCONCLUSIVE (never PASS, never FAIL): RAM invalid, eye off/unknown, Broadcast dead, thermal, heartbeat, foreign work, load error w/o host line, VRAM fit failure, llama died', () => {
  const cases = { ram: { ram: { valid: false } }, eye: { eyeEnd: 'off' }, eyeUnknown: { eyeEnd: 'unknown' }, bc: { broadcastAliveEnd: false }, thermal: { thermalHot: true }, hb: { heartbeat: { live: false } }, foreign: { foreignWork: true },
    load: { loadError: 'exit 1' }, vram: { vramLines: 2 }, died: { llamaAliveEnd: false } };
  for (const [k, o] of Object.entries(cases)) { const r = j(good(o)); assert.equal(r.verdict, 'INCONCLUSIVE', k); assert.equal(infraReasons(good(o)).length > 0, true, k); assert.equal(disposition(good(o)), 'infra', k); }
  assert.deepEqual(infraReasons(good()), []); assert.equal(disposition(good()), 'valid');
});
test('INFRA does not hide a hard result: a load error WITH a host allocation line is a RESULT (FAIL), not infra; a host line beats an invalid RAM metric', () => {
  assert.equal(j(good({ loadError: 'exit 1', hostAlloc: 2 })).verdict, 'FAIL'); assert.equal(j(good({ hostAlloc: 1, ram: { valid: false } })).verdict, 'FAIL');
  assert.deepEqual(infraReasons(good({ loadError: 'x', hostAlloc: 1 })), []);
});
test('memory stop: WoW absent = FAIL (criteria 3/4 failed by definition); WoW present = INCONCLUSIVE "stopped to protect WoW"; a host line still FAILs; disposition is final (no rerun)', () => {
  const ms = { why: 'Available 800 MB < 1024' };
  assert.equal(j(good({ memStop: ms, ok: 20, llamaAliveEnd: false })).verdict, 'FAIL'); const w = j(good({ memStop: ms, wow: true, ok: 20, llamaAliveEnd: false })); assert.equal(w.verdict, 'INCONCLUSIVE'); assert.match(w.incs.join(), /protect WoW/);
  assert.equal(j(good({ memStop: ms, wow: true, hostAlloc: 1 })).verdict, 'FAIL'); assert.equal(disposition(good({ memStop: ms })), 'final');
});
test('c6: pressure created and U1-P fails = FAIL (each part); pressure not created / untested / not run never blocks PASS and is named', () => {
  const run = (o) => j(good(), { u1p: { ...U1P_OK, ...o } });
  assert.equal(run({}).verdict, 'PASS');
  for (const o of [{ loadOk: false }, { loadOk: false, hostAlloc: 3 }, { hostAlloc: 1 }, { ok: 23 }, { maxFw: 8334 }, { crashExit: true }]) assert.equal(run(o).verdict, 'FAIL', JSON.stringify(o));
  assert.equal(run({ maxFw: 8333 }).verdict, 'PASS');
  for (const o of [{ pressure: { created: false, why: 'hog hit its cap' } }, { status: 'UNTESTED', cause: 'WoW started' }, { status: 'NOT-RUN', cause: 'WoW present' }]) { const r = run(o); assert.equal(r.verdict, 'PASS'); assert.match(r.label, /commit pressure untested/); }
  assert.equal(run({ pressure: { created: false, why: 'x' }, ok: 3, loadOk: false }).verdict, 'PASS', 'an untested leg is never judged');
  assert.match(judgeU1P({ status: 'DONE', pressure: { created: true }, loadOk: false, hostAlloc: 1 }).note, /host allocation line/);
});
test('c6: event 2004 in U1-P is RECORDED, not judged (the hog causes it): a clean U1-P with e2004 recorded still passes', () => {
  assert.equal(judgeU1P({ ...U1P_OK, e2004: 5 }).pass, true);
});
test('pressure created (N10): headroom at spawn < 16,384 AND % committed >= 85 in >= 80% of the hold (boundaries); a load failure under the headroom counts as created', () => {
  const hold = (n85, n) => [...Array(n85).fill(86), ...Array(n - n85).fill(70)];
  assert.equal(pressureCreated({ headroomAtSpawnMB: 16383, holdCommitPcts: hold(80, 100) }).created, true); assert.equal(pressureCreated({ headroomAtSpawnMB: 16384, holdCommitPcts: hold(100, 100) }).created, false);
  assert.equal(pressureCreated({ headroomAtSpawnMB: 5000, holdCommitPcts: hold(79, 100) }).created, false); assert.equal(pressureCreated({ headroomAtSpawnMB: 5000, holdCommitPcts: [] }).created, false);
  assert.equal(pressureCreated({ headroomAtSpawnMB: 5000, holdCommitPcts: [], loadFailed: true }).created, true); assert.equal(pressureCreated({ headroomAtSpawnMB: 20000, loadFailed: true }).created, false);
  assert.equal(pressureCreated({ headroomAtSpawnMB: 5000, holdCommitPcts: [85, 85] }).created, true);
});
test('crash evidence unit: event 1000 or 1001 naming the process, non-zero code, event 2004 only for U1', () => {
  const f = { events: [{ id: 1001, proc: 'Chrome.exe' }], e2004: 0 };
  assert.equal(crashEvidence({ name: 'chrome.exe', code: null }, f), true); assert.equal(crashEvidence({ name: 'claude.exe', code: null }, f), false); assert.equal(crashEvidence({ name: 'claude.exe', code: 1 }, f), true); assert.equal(crashEvidence({ name: 'claude.exe', code: 0 }, f), false);
  assert.equal(crashEvidence({ name: 'claude.exe', code: null }, { ...f, e2004: 1 }), true); assert.equal(crashEvidence({ name: 'claude.exe', code: null }, { ...f, e2004: 1 }, { u1: false }), false);
  assert.equal(crashEvidence({ name: 'claude.exe', code: null }, { events: [{ id: 1002, proc: 'claude.exe' }] }), false);
});
test('the verdict names WoW: with WoW seen the result carries "wow" and the image names, so every number is footnoted', () => {
  const r = j(good({ wow: true, wowNames: ['Wow.exe', 'WowVoiceProxy.exe'], ram: { valid: true, availMin: 1500, availP10: 6000, headroomMin: 9000 } })); assert.equal(r.wow, true); assert.deepEqual(r.wowNames, ['Wow.exe', 'WowVoiceProxy.exe']);
});
