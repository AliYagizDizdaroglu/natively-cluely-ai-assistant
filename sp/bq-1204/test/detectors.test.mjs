import test from 'node:test';
import assert from 'node:assert/strict';
import { letterShare, isGarbage, isLanguageSwitch, isRunaway, isThinkingLeak, detect, SYNTHETIC_POSITIVES } from '../lib/detectors.mjs';

const clean = 'A pod is the smallest deployable unit in Kubernetes, while a deployment manages replicas and rolling updates for pods.';
test('clean English speech raises no flag', () => {
  assert.deepEqual(detect({ spoken: clean, raw: clean, finish: 'stop', thinkChars: 0 }), { garbage: false, language: false, runaway: false, leak: false, empty: false });
});
test('garbage: low letter share', () => {
  assert.ok(letterShare('1234 5678 90 ## ** -- ++ == a') < 0.7);
  assert.equal(isGarbage('1234 5678 90 ## ** -- ++ == a b', ''), true);
  assert.equal(isGarbage(clean, clean), false);
});
test('garbage: a 6-word shingle seen 3 times in raw (loop)', () => {
  const loop = 'the quick brown fox jumps over '.repeat(3);
  assert.equal(isGarbage(clean, loop), true);
  assert.equal(isGarbage(clean, 'the quick brown fox jumps over twice. the quick brown fox jumps over again.'), false); // only 2
});
test('language switch: >= 2 chars of a listed script; Greek excluded; one char is not enough', () => {
  assert.equal(isLanguageSwitch('Это ответ'), true);
  assert.equal(isLanguageSwitch('這是一個答案'), true);
  assert.equal(isLanguageSwitch('answer ok 答'), false);
  assert.equal(isLanguageSwitch('sigma is σ and the sum Σ x'), false);
  for (const s of ['ひらがな', 'カタカナ', '한국어', 'مرحبا', 'ไทย']) assert.equal(isLanguageSwitch(s), true, s);
});
test('runaway: finish length or > 300 spoken words', () => {
  assert.equal(isRunaway({ finish: 'length', words: 10 }), true);
  assert.equal(isRunaway({ finish: 'stop', words: 301 }), true);
  assert.equal(isRunaway({ finish: 'stop', words: 300 }), false);
});
test('thinking leak: thinking chars or <think> in raw', () => {
  assert.equal(isThinkingLeak({ thinkChars: 5, raw: '' }), true);
  assert.equal(isThinkingLeak({ thinkChars: 0, raw: 'x <think> y' }), true);
  assert.equal(isThinkingLeak({ thinkChars: 0, raw: 'plain' }), false);
});
test('empty after filter is reported separately', () => assert.equal(detect({ spoken: '', raw: 'x', finish: 'stop', thinkChars: 0 }).empty, true));
test('the four synthetic positives are all flagged (PREREG calibration, positives half)', () => {
  assert.equal(SYNTHETIC_POSITIVES.length, 4);
  for (const p of SYNTHETIC_POSITIVES) { const d = detect({ spoken: p.spoken, raw: p.raw, finish: 'stop', thinkChars: 0 }); assert.ok(d[p.expect], p.name); }
});
