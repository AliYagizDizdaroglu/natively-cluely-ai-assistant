// Fix round 1, group F: S15 section 12 metrics (known answers on synthetic records).
import test from 'node:test';
import assert from 'node:assert/strict';
import { armClassMetrics, heatCarryover, privateGrowth, verbalFailures, secondCues, offersBeforeAnswer } from '../lib/metrics.mjs';
import { mk, L, IDS } from './synth.mjs';

const R = (o = {}) => ({ id: 'RH01', fw: 1000, hole: null, words: 40, thinkTokAcct: 100, tokPerSThinking: 50, tokPerSAnswering: 30, promptTokens: 100, cachedTokens: 900, raw: 'answer text', spoken: 'answer text', ...o });
test('S15: percentiles, cache share, overruns at 8.3/20/30 s, second __CUES__, offers before the answer', () => {
  const m = armClassMetrics([R(), R({ fw: 9000, words: 80, thinkTokAcct: 300 }), R({ fw: 25000 }), R({ fw: 31000, raw: '__CUES__ a __CUES__ b', spoken: 'x' }), R({ hole: 'empty' })]);
  assert.deepEqual(m.overruns, { s8_3: 4, s20: 3, s30: 2 }); assert.equal(m.thinkTok.p90, 300); assert.equal(m.words.p90, 80); assert.equal(m.cacheHitShare, 0.9); assert.equal(m.secondCues, 1); assert.equal(m.tokPerSThinking, 50);
  assert.equal(secondCues(R({ raw: '__CUES__ x' })), false); assert.equal(offersBeforeAnswer(R({ raw: '__MORE__ offer a. The real answer starts here', spoken: 'The real answer starts here' })), true); assert.equal(offersBeforeAnswer(R({ raw: 'The real answer starts here __MORE__ offer', spoken: 'The real answer starts here' })), false);
});
test('S15: mean correctness/delivery and class counts from grades; heat carryover OFF-b minus OFF-a; private-MB growth per arm', () => {
  const g = { RH01: { correctness: 2, on_topic: 2, delivery: 2 }, RH02: { correctness: 0, on_topic: 2, delivery: 1 } };
  const m = armClassMetrics([R({ id: 'RH01' }), R({ id: 'RH02' })], g); assert.equal(m.meanCorrectness, 1); assert.equal(m.meanDelivery, 1.5); assert.deepEqual(m.classes, { g: 1, k: 0, w: 1 });
  const d = mk({ 'OFF-a': { RH: L(18), RE: L(20), EF: L(6), speed: { fw: 1000 } }, 'OFF-b': { RH: L(18), RE: L(20), EF: L(6), speed: { fw: 1300 } } }); const h = heatCarryover(d, IDS.RH); assert.equal(h.fwDiff, 300);
  assert.deepEqual(privateGrowth([{ kind: 'block-end', arm: 'LOW', privateMB: { before: 100, after: 150 } }, { kind: 'block-end', arm: 'LOW', privateMB: { before: 150, after: 170 } }, { kind: 'block-end', arm: 'X', privateMB: { before: null, after: 1 } }]), { LOW: 70 });
});
test('S15: VERBAL_CHECKS from the frozen module run over spoken answers; a check that throws is n/a; the real module loads', async () => {
  const load = async () => ({ VERBAL_CHECKS: { nonempty: ({ spoken }) => ({ ok: spoken.trim().length > 0 }), boom: () => { throw new Error('needs more input'); } } });
  assert.deepEqual(await verbalFailures([R(), R({ spoken: '  ' })], { load }), { nonempty: 1, boom: 'n/a' });
  const real = await verbalFailures([R()]); assert.ok('nonempty' in real && real.nonempty === 0 && real.sentinel_clean === 0);
});
