import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { deriveChains, trimChain, classOf } from '../lib/items-core.mjs';
import { wavFromPcm, cutWavFile, wavSeconds, parseHeader } from '../lib/wav.mjs';

const T = (id, level) => ({ id, level });
test('deriveChains: a main plus the follow-ups that directly follow it', () => {
  assert.deepEqual(deriveChains([T('A', 'main'), T('A1', 'followup'), T('B', 'coding'), T('C', 'verbal'), T('C1', 'followup'), T('C2', 'followup')]), [['A', 'A1'], ['B'], ['C', 'C1', 'C2']]);
});
test('trimChain: a not-scored parent is played, a not-scored leaf is not, an all-unscored chain is dropped', () => {
  const sc = new Set(['A1', 'C']);
  assert.deepEqual(trimChain(['A', 'A1'], sc), { played: ['A', 'A1'], scored: ['A1'] });            // parent unscored but its child is scored
  assert.deepEqual(trimChain(['C', 'C1'], sc), { played: ['C'], scored: ['C'] });                    // unscored leaf not played
  assert.equal(trimChain(['Z'], sc), null);
  assert.deepEqual(trimChain(['A', 'M', 'A1'], new Set(['A1'])), { played: ['A', 'M', 'A1'], scored: ['A1'] }); // an unscored middle item stays
});
test('classOf', () => {
  assert.equal(classOf({ roster: 'live40', item: { id: 'x' }, live40Class: 'E' }), 'EASY');
  assert.equal(classOf({ roster: 'live40', item: { id: 'x' }, live40Class: 'H' }), 'HARD');
  assert.equal(classOf({ roster: 'live40', item: { id: 'x' }, live40Class: 'AF' }), 'FU');
  assert.equal(classOf({ roster: 'holdout40', item: { level: 'followup' } }), 'FU');
  assert.equal(classOf({ roster: 'scenario50', item: { level: 'reasoning' } }), 'HARD');
  assert.throws(() => classOf({ roster: 'live40', item: { id: 'x' }, live40Class: '?' }));
});
test('cutWavFile cuts the requested window out of a roster wav, and refuses a cut past the end', () => {
  const rate = 1000, pcm = Buffer.alloc(rate * 2 * 10); for (let i = 0; i < rate * 10; i++) pcm.writeInt16LE(i % 30000, i * 2);
  const f = path.join(os.tmpdir(), `lv1205-cut-${process.pid}.wav`);
  fs.writeFileSync(f, wavFromPcm({ ch: 1, rate }, pcm));
  const cut = cutWavFile(f, 2, 3);
  assert.equal(wavSeconds(cut), 3); assert.equal(parseHeader(cut).rate, rate);
  const h = parseHeader(cut); assert.equal(cut.readInt16LE(h.dataOff), 2000);       // sample 2000 = start
  assert.throws(() => cutWavFile(f, 9, 3), /past the data/);
  fs.unlinkSync(f);
});
