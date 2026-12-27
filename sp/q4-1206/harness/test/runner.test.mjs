// Runner logic with a fake environment on a virtual clock: block order, swap verification, void/abort rules, time rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runNight } from '../lib/runner.mjs';
import { makeFakeEnv } from '../lib/env-fake.mjs';

const MIN = 60000;
async function night(scn = {}, { hours = 9.5 } = {}) {
  const env = makeFakeEnv(scn);
  const stopAt = env.S.t + hours * 3600000;
  const out = await runNight({ env, stopAt, frozenSha: 'TESTSHA' });
  const nos = env.S.blocks.map((b) => `${b.header.blockNo}${b.header.rerunOf ? 'R' : ''}${b.header.status === 'complete' ? '' : ':' + b.header.status}`);
  return { env, out, nos, S: env.S, hdr: (id) => env.S.blocks.find((b) => b.id === id)?.header };
}

test('full night in table order: 1..12 then coding, every block complete, preflight steps done first', async () => {
  const { nos, S, out } = await night();
  assert.deepEqual(nos, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '14', '14']);
  assert.equal(out.status, 'DONE');
  assert.equal(S.calls.indexOf('sampler-start') < S.calls.indexOf('load-Q'), true);
  assert.ok(S.calls.includes('presence-probe')); assert.ok(S.calls.includes('er-probe'));
  assert.equal(S.calls.indexOf('er-probe') > S.calls.indexOf('run-2') && S.calls.indexOf('er-probe') < S.calls.indexOf('run-3'), true);
  assert.ok(S.lines[0].includes('TESTSHA'), 'frozen hash is logged at launch');
});
test('every block starts from a verified unload of BOTH runtimes and a fresh load of its own model', async () => {
  const { S } = await night();
  const seq = S.calls.filter((c) => /^(unload-qwen|stop-bonsai|load-|run-\d+$)/.test(c));
  for (let i = 0; i < seq.length; i++) if (/^run-\d+$/.test(seq[i]) && seq[i] !== 'run-14') assert.ok(/^load-/.test(seq[i - 1]), `${seq[i]} preceded by ${seq[i - 1]}`);
  assert.equal(S.loads.B, 6 + 1 /* b2 b3 b4 b8 b9 b12 + coding */ ); assert.equal(S.loads.Q, 6 + 1);
});
test('unload that cannot be verified (even after force) STOPS the night', async () => {
  const { out, nos, S } = await night({ qwenSticks: true, killFails: true });
  assert.equal(out.status, 'STOPPED'); assert.equal(out.reason, 'unload-unverified'); assert.deepEqual(nos, ['1']);   // block 2 never starts
  assert.ok(S.calls.includes('force-kill'));
});
test('unload verification: a stuck model is force-killed once, then passes', async () => {
  let n = 0;
  const { out, S } = await night({ bonsaiSticks: true, killFails: false });
  assert.equal(out.status, 'DONE'); assert.ok(S.calls.includes('force-kill'));
});
test('WoW at launch: wait in 2-minute polls until it exits, then start', async () => {
  const { S, out } = await night({ init: { wow: true }, onSleep: (S, ms) => { if (S.t - S.start0 > 5 * MIN) S.wow = false; }, });
  assert.equal(out.status, 'DONE'); assert.ok(S.lines.some((l) => l.includes('wow-wait')));
});
test('detector calibration missing: refuses before any block', async () => {
  const { out, nos } = await night({ calibration: false });
  assert.equal(out.status, 'STOPPED'); assert.equal(out.reason, 'calibration-missing'); assert.deepEqual(nos, []);
});
test('WoW mid-block voids it (external), waits for quiet, re-runs it ONCE at #13 (after block 12, before coding)', async () => {
  let fired = false;
  const { nos, hdr } = await night({ beforeQuestion: (S, b, i) => { if (b.no === 3 && i === 2 && !fired) { fired = true; S.wow = true; S.wowSince = S.t; } }, onSleep: (S) => { if (S.wow && S.t - S.wowSince > 10 * MIN) S.wow = false; } });
  assert.deepEqual(nos, ['1', '2', '3:void-external', '4', '5', '6', '7', '8', '9', '10', '11', '12', '3R', '14', '14']);
  assert.equal(hdr('b3').cause, 'wow'); assert.equal(hdr('b3-rerun').rerunOf, 3);
});
test('a re-run that voids again is not re-queued (once each)', async () => {
  const { nos } = await night({ beforeQuestion: (S, b, i) => { if (b.no === 3 && i === 2) { S.wow = true; S.wowSince = S.t; } }, onSleep: (S) => { if (S.wow && S.t - S.wowSince > 10 * MIN) S.wow = false; } });
  assert.equal(nos.filter((n) => n.startsWith('3')).length, 2);
});
test('GPU-memory guard: > post-warm-up + 1000 MB at a question start voids (external)', async () => {
  let fired = false;
  const { hdr } = await night({ beforeQuestion: (S, b, i) => { if (b.no === 9 && i === 1 && !fired) { fired = true; S.extraMem = 1500; } }, onSleep: (S) => { if (S.extraMem) S.extraMem = 0; } });
  assert.equal(hdr('b9').status, 'void-external'); assert.equal(hdr('b9').cause, 'gpu-mem');
});
test('request errors (>= 3) restart the runtime and void the block as NOT external; re-queued once', async () => {
  let first = true;
  const { hdr, nos, S } = await night({ errorsIn: (b, i) => b.no === 2 && !b.rerunOf && i < 3 });
  assert.equal(hdr('b2').status, 'void-request'); assert.equal(hdr('b2').restarts, 1); assert.ok(S.calls.includes('restart-B'));
  assert.ok(nos.includes('2R')); assert.equal(hdr('b2-rerun').status, 'complete');
});
test('Ollama version change during a Q block voids it (external), re-run records the new version', async () => {
  const { hdr, nos } = await night({ beforeQuestion: (S, b, i) => { if (b.no === 6 && i === 3 && S.ver === '0.13.0') S.ver = '0.13.1'; } });
  assert.equal(hdr('b6').status, 'void-external'); assert.equal(hdr('b6').cause, 'ollama-version'); assert.ok(nos.includes('6R'));
  assert.equal(hdr('b6-rerun').ollamaVersion, '0.13.1');
});
test('11+12 are a pair: voiding 11 re-runs BOTH', async () => {
  const { nos } = await night({ beforeQuestion: (S, b, i) => { if (b.no === 11 && !b.rerunOf && i === 1) { S.wow = true; S.wowSince = S.t; } }, onSleep: (S) => { if (S.wow && S.t - S.wowSince > 5 * MIN) S.wow = false; } });
  assert.ok(nos.includes('11R') && nos.includes('12R'));
});
test('model fails to load twice: that model\'s remaining blocks are skipped, an event is written, the other model continues', async () => {
  const { nos, S } = await night({ loadFails: (m, n) => m === 'B' && n >= 3 });   // B loads 1,2 ok (blocks 2,3), 3rd+ fail (retry also fails)
  assert.ok(nos.includes('2') && nos.includes('3') && !nos.includes('4') && !nos.includes('8') && !nos.includes('9') && !nos.includes('12'));
  assert.ok(nos.includes('10') && nos.includes('11')); assert.ok(S.events.some((e) => e.type === 'load-fail' && e.model === 'B'));
});
test('time rule: blocks running 2x slower than estimated stop later blocks from starting (no partial starts)', async () => {
  const { nos, S, hdr } = await night({ slow: 2 }, { hours: 8 });
  assert.ok(!nos.includes('14'));
  const last = S.blocks.filter((b) => b.header.status === 'complete').at(-1).header;
  assert.ok(last.endedAtMs <= S.start0 + 8 * 3600000 + 1, 'nothing completed after stop-at');
  assert.ok(S.lines.some((l) => l.includes('skip-time')));
});
test('launch cut drops coding then OVL then the pair when the night is short; logged', async () => {
  const { nos, S } = await night({}, { hours: 5.3 });         // 318 min: E(0-12 with OVL) = 328 > 318 >= E(without OVL) = 317 -> drops 14, then OVL
  assert.ok(!nos.includes('14')); assert.ok(nos.includes('12'));
  assert.ok(S.lines.some((l) => l.includes('launch-cut') && l.includes('dropped=14,OVL')));
});
test('coding info runs only with >= 40 min left', async () => {
  const slowNight = await night({ slow: 1.2 }, { hours: 6.2 });   // planned (E = 352 <= 372) but the blocks run 20 % long: < 40 min left at the coding step
  assert.ok(!slowNight.nos.includes('14')); assert.ok(slowNight.S.lines.some((l) => l.includes('coding-skipped')));
  assert.ok((await night({}, { hours: 9 })).nos.includes('14'));
});
test('thermal: 3 consecutive cool failures pause 10 min; start > 80 C after a pause STOPS the night', async () => {
  const { out, S } = await night({ temp: () => 82 });
  assert.equal(out.status, 'STOPPED'); assert.equal(out.reason, 'thermal');
  assert.ok(S.lines.some((l) => l.includes('thermal-pause')));
});
test('thermal: a sample >= 90 C stops at once', async () => {
  const { out } = await night({ temp: () => 91 });
  assert.equal(out.reason, 'thermal');
});
test('Broadcast idle-on: a failed preflight stop freezes "alive" for every block and voids nothing', async () => {
  const { nos, S, hdr } = await night({ bcStopFails: true, init: { bc: true } });
  assert.ok(!nos.some((n) => n.includes('void'))); assert.equal(hdr('b1').broadcastIdleOn, true);
  assert.ok(S.lines.some((l) => l.includes('broadcast-idle-on')));
});
test('LOAD blocks: Broadcast + camera started before the model, camera baseline taken, both stopped after block 8', async () => {
  const { S, hdr } = await night();
  assert.equal(hdr('b7').baselineFps, 30); assert.equal(hdr('b8').baselineFps, 30);
  assert.ok(S.calls.indexOf('bc-start') < S.calls.indexOf('run-7')); assert.ok(S.calls.indexOf('bc-stop') > S.calls.indexOf('run-8'));
  assert.equal(S.bc, false);
});
test('camera reader dying inside a LOAD block voids it (external, broadcast)', async () => {
  let fired = false;
  const { hdr } = await night({ beforeQuestion: (S, b, i) => { if (b.no === 7 && i === 2 && !fired) { fired = true; S.cam = false; } } });
  assert.equal(hdr('b7').status, 'void-external'); assert.equal(hdr('b7').cause, 'broadcast-camera');
});
test('Broadcast that cannot start: LOAD blocks skipped with broadcastStarted false (no void)', async () => {
  const { hdr, nos } = await night({ bcStartFails: true });
  assert.ok(!nos.includes('7') && !nos.includes('8')); assert.equal(hdr('b7').broadcastStarted, false); assert.equal(hdr('b7').status, 'skipped-broadcast');
});
test('run.log: one numbers-only line per event, never answer text, no line > 300 chars; block files keep the text', async () => {
  const { S } = await night();
  assert.ok(S.lines.length > 28); assert.ok(S.lines.every((l) => l.length < 300)); assert.ok(!S.lines.some((l) => l.includes('SECRET-ANSWER-TEXT')));
  assert.ok(S.blocks[0].records.some((r) => r.spoken.includes('SECRET')));
  assert.ok(S.lines.some((l) => /block-end no=1 status=complete/.test(l)));
});
