// guard.mjs (empty-answer guard), flags.mjs (llama-server args), eye.mjs (eye contact required for EVERY GPU unit), common.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const NIGHT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (f) => import(pathToFileURL(path.join(NIGHT, f)).href);
const G = await imp('guard.mjs'), F = await imp('flags.mjs'), E = await imp('eye.mjs'), K = await imp('common.mjs'), C = await imp('config.mjs');

// ---------------- flags ----------------
test('R0 args are byte-identical to the night-q2 LLAMA_ARGS (plus -m model and port)', () => {
  const a = F.buildArgs({ gguf: 'M.gguf', flags: C.S1_CONFIGS.R0 });
  assert.deepEqual(a, ['-m', 'M.gguf', '-ngl', '99', '-c', '16384', '-fa', 'on', '-b', '2048', '-ub', '1024', '-np', '1', '--cache-ram', '24576', '--jinja', '--port', '8091']);
});
test('R1 adds -lm none; R2 also lowers --cache-ram to 2048; G3 = F* with -ub 512', () => {
  const r1 = F.buildArgs({ gguf: 'M', flags: C.S1_CONFIGS.R1 }), r2 = F.buildArgs({ gguf: 'M', flags: C.S1_CONFIGS.R2 });
  assert.equal(r1[r1.indexOf('-lm') + 1], 'none'); assert.equal(r1[r1.indexOf('--cache-ram') + 1], '24576');
  assert.equal(r2[r2.indexOf('-lm') + 1], 'none'); assert.equal(r2[r2.indexOf('--cache-ram') + 1], '2048');
  const g3 = F.buildArgs({ gguf: 'M', flags: { ...C.S1_CONFIGS.R2, ub: 512 } });
  assert.equal(g3[g3.indexOf('-ub') + 1], '512'); assert.equal(g3[g3.indexOf('-lm') + 1], 'none');
});
test('flagsForArm: g2 = F* with its -ub, g3 = F* with -ub 512', () => {
  const star = C.S1_CONFIGS.R1;
  assert.equal(F.flagsForArm('g2', star).ub, 1024); assert.equal(F.flagsForArm('g3', star).ub, 512);
  assert.equal(F.flagsForArm('g3', star).lm, 'none');
});
test('F* is read back from out/s1.json: a missing file gives R0', () => {
  assert.deepEqual(F.flagsFromS1(null), C.S1_CONFIGS.R0);
  assert.deepEqual(F.flagsFromS1({ chosen: 'R2' }), C.S1_CONFIGS.R2);
  assert.throws(() => F.flagsFromS1({ chosen: 'R9' }), /unknown/);
});

// ---------------- common ----------------
test('fwOf: no first word, a first attempt not ok, or a guard fire all count as +Infinity', () => {
  assert.equal(K.fwOf({ ttft: 500 }), 500);
  assert.equal(K.fwOf({ ttft: null }), Infinity);
  assert.equal(K.fwOf({ ttft: 500, firstAttempt: { status: 'hang' } }), Infinity);
  assert.equal(K.fwOf({ ttft: 500, guard: { fired: true } }), Infinity);
});

// ---------------- guard ----------------
const rec = (o) => ({ id: 'X', roster: 'b1', mode: 'NAT', status: 'ok', ttft: 300, words: 40, spoken: 'hello', offers: null, cues: [], ...o });
function fakeReplayer(script) {
  const calls = []; let i = 0;
  return { calls, runQuestion: async (item) => { calls.push(item.id); const s = script[item.id]; return typeof s === 'function' ? s(i++) : Array.isArray(s) ? s.shift() : rec({ id: item.id }); } };
}
const ctx = (o = {}) => ({ guard: () => null, timeUp: () => false, beforeQuestion: async () => ({ startTemp: 50, waitedMs: 0 }), cpu: () => 5, ...o });
const clock = { now: () => 0, sleep: async () => {} };

test('guard: an empty record is re-asked once at once; the retry is the record, guard.first keeps the empty attempt', async () => {
  const rp = fakeReplayer({ A: [rec({ id: 'A', status: 'empty', ttft: null, words: 0, spoken: '', offers: ['o1', 'o2'], cues: ['c'] }), rec({ id: 'A', ttft: 400 })] });
  const r = await G.runItemsGuarded({ replayer: rp, items: [{ mode: 'NAT', roster: 'b1', id: 'A' }], ctx: ctx(), clock });
  assert.deepEqual(rp.calls, ['A', 'A']);
  assert.equal(r.records.length, 1); assert.equal(r.records[0].status, 'ok');
  assert.equal(r.records[0].guard.fired, true); assert.equal(r.records[0].guard.first.status, 'empty');
  assert.equal(r.records[0].guard.first.offers, 2); assert.equal(r.records[0].guard.first.cues, 1);
  assert.equal(r.guardFires, 1);
});
test('guard: both attempts empty -> one record, status empty, still a hole, 2 calls only', async () => {
  const e = (id) => rec({ id, status: 'empty', ttft: null, words: 0, spoken: '' });
  const rp = fakeReplayer({ A: [e('A'), e('A')] });
  const r = await G.runItemsGuarded({ replayer: rp, items: [{ mode: 'NAT', roster: 'b1', id: 'A' }], ctx: ctx(), clock });
  assert.equal(rp.calls.length, 2); assert.equal(r.records[0].status, 'empty'); assert.equal(r.records[0].guard.fired, true);
});
test('guard: ok, hang and error records are never retried', async () => {
  const rp = fakeReplayer({ A: [rec({ id: 'A' })], B: [rec({ id: 'B', status: 'hang', ttft: null })], C: [rec({ id: 'C', status: 'error', ttft: null })] });
  const r = await G.runItemsGuarded({ replayer: rp, items: ['A', 'B', 'C'].map((id) => ({ mode: 'NAT', roster: 'b1', id })), ctx: ctx(), clock });
  assert.equal(rp.calls.length, 3); assert.equal(r.guardFires, 0); assert.equal(r.records[0].guard, undefined);
});
test('guard: 3 hang/error records void the block as request-errors (as replay.mjs)', async () => {
  const rp = fakeReplayer({ A: () => rec({ status: 'hang', ttft: null }) });
  const items = [1, 2, 3, 4].map(() => ({ mode: 'NAT', roster: 'b1', id: 'A' }));
  const r = await G.runItemsGuarded({ replayer: rp, items, ctx: ctx(), clock });
  assert.equal(r.records.length, 3); assert.deepEqual(r.voided, { kind: 'request', cause: 'request-errors' });
});
test('guard: ctx.guard() void stops the block before the question is sent', async () => {
  const rp = fakeReplayer({});
  const r = await G.runItemsGuarded({ replayer: rp, items: [{ mode: 'NAT', roster: 'b1', id: 'A' }], ctx: ctx({ guard: () => ({ kind: 'external', cause: 'wow' }) }), clock });
  assert.equal(rp.calls.length, 0); assert.equal(r.voided.cause, 'wow');
});
test('guard: the thermal wait runs before each question', async () => {
  let n = 0; const rp = fakeReplayer({});
  await G.runItemsGuarded({ replayer: rp, items: ['A', 'B'].map((id) => ({ mode: 'NAT', roster: 'b1', id })), ctx: ctx({ beforeQuestion: async () => { n++; return { startTemp: 50, waitedMs: 0 }; } }), clock });
  assert.equal(n, 2);
});

// ---------------- eye contact ----------------
function fakeEye(o = {}) {
  const s = { broadcast: true, camera: true, effect: 'on', calls: [], ...o };
  return Object.assign(s, {
    broadcastAlive: () => s.broadcast, cameraAlive: () => s.camera, effectState: () => s.effect,
    cameraStop: async () => { s.calls.push('cameraStop'); s.camera = false; },
    cameraStart: async () => { s.calls.push('cameraStart'); s.camera = !s.cameraDies; if (s.effectAfterCamera) s.effect = s.effectAfterCamera; },
    startBroadcast: async () => { s.calls.push('startBroadcast'); s.broadcast = !s.bcWontStart; if (s.effectAfterStart) s.effect = s.effectAfterStart; return s.broadcast; },
    sleep: async () => {}, now: (() => { let t = 0; return () => (t += 5000); })(), log: () => {}, writeEvent: (e) => s.calls.push(e.type),
  });
}
test('eye: everything on -> ok, nothing restarted', async () => {
  const e = fakeEye(); const r = await E.ensureEyeContact(e, { unit: 'u' });
  assert.equal(r.ok, true); assert.equal(r.state, 'on'); assert.equal(r.restored, false); assert.ok(!e.calls.includes('cameraStart'));
});
test('eye: effect off -> the unit is refused (ok false) after one restore attempt', async () => {
  const e = fakeEye({ effect: 'off' }); const r = await E.ensureEyeContact(e, { unit: 'u' });
  assert.equal(r.ok, false); assert.equal(r.state, 'off'); assert.ok(e.calls.includes('cameraStart')); assert.ok(!e.calls.includes('startBroadcast'));
});
test('eye: effect off then on after the camera restart -> ok and restored', async () => {
  const e = fakeEye({ effect: 'off', effectAfterCamera: 'on' }); const r = await E.ensureEyeContact(e, { unit: 'u' });
  assert.equal(r.ok, true); assert.equal(r.restored, true);
});
test('eye: Broadcast not running -> started (as night-q2 does), camera started, effect checked', async () => {
  const e = fakeEye({ broadcast: false, camera: false, effect: 'unknown', effectAfterStart: 'on' }); const r = await E.ensureEyeContact(e, { unit: 'u' });
  assert.ok(e.calls.indexOf('startBroadcast') < e.calls.indexOf('cameraStart'));   // Broadcast first
  assert.equal(r.ok, true); assert.equal(r.restored, true);
});
test('eye: Broadcast cannot start -> refused, never loads', async () => {
  const e = fakeEye({ broadcast: false, camera: false, bcWontStart: true }); const r = await E.ensureEyeContact(e, { unit: 'u' });
  assert.equal(r.ok, false); assert.match(r.reason, /Broadcast/);
});
test('eye: camera reader dead and cannot restart -> refused', async () => {
  const e = fakeEye({ camera: false, cameraDies: true }); const r = await E.ensureEyeContact(e, { unit: 'u' });
  assert.equal(r.ok, false); assert.match(r.reason, /camera/);
});
test('eye: every check writes an eye-check event (state per unit in events.jsonl)', async () => {
  const e = fakeEye(); await E.ensureEyeContact(e, { unit: 'q38-fu1' });
  assert.ok(e.calls.includes('eye-check'));
});
test('eye guard (mid-run): Broadcast, camera or effect going off voids with a named cause', () => {
  assert.equal(E.eyeGuard(fakeEye()), null);
  assert.equal(E.eyeGuard(fakeEye({ broadcast: false })).cause, 'broadcast');
  assert.equal(E.eyeGuard(fakeEye({ camera: false })).cause, 'broadcast-camera');
  assert.equal(E.eyeGuard(fakeEye({ effect: 'off' })).cause, 'broadcast-effect');
  assert.equal(E.eyeGuard(fakeEye({ effect: 'unknown' })), null);   // as night-q2: only a measured 'off' voids
});
