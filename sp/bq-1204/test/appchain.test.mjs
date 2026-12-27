import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadAppChain } from '../lib/app-chain.mjs';

test('the app chain loads from MAIN dist and is applied to a captured prompt\'s known answer text', async () => {
  const { post, checks, P } = await loadAppChain();
  assert.equal(P.SPOKEN_WORD_BUDGET, 70);                                  // PREREG 2.2: MAIN prompts.ts:181
  const out = await post('A pod is the smallest unit in Kubernetes. A deployment manages replicas.');
  assert.ok(out.spoken.startsWith('A pod is')); assert.ok(Array.isArray(out.cues));
  const code = await post('Here you go:\n```python\nprint(1)\n```\nDone.'); assert.ok(!code.spoken.includes('print(1)'), 'code fences are filtered as in the app');
  const sys = JSON.parse(fs.readFileSync(new URL('../data/prompts.b1.json', import.meta.url), 'utf8')).RE01.system;
  const c = checks({ spoken: out.spoken, offers: out.offers, cues: out.cues, wordCount: 14 }, sys);
  assert.equal(c.budget, true); assert.equal(c.nonempty, true);
  const long = checks({ spoken: 'w '.repeat(80), offers: null, cues: [], wordCount: 80 }, sys); assert.equal(long.budget, false);   // the check can fail
});
