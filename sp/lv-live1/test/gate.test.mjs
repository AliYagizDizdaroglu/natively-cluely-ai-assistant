import test from 'node:test';
import assert from 'node:assert/strict';
import { probeVerdict, gateWithRetries } from '../lib/gate-core.mjs';

const W = (n) => Array(n).fill('w').join(' ');
const good = (n = 5) => ({ results: Array.from({ length: n }, () => ({ firstWordMs: 1000, text: W(30), abnormal: false, closed: { code: 1000 } })) });
test('probeVerdict: 5/5 answered with no abnormal close passes; each failure kind fails', () => {
  assert.equal(probeVerdict(good()).pass, true);
  const a = good(); a.results[2].text = 'short'; assert.equal(probeVerdict(a).pass, false);
  const b = good(); b.results[0].text = `system error ${W(30)}`; assert.equal(probeVerdict(b).pass, false);
  const c = good(); c.results[1].closed = { code: 1011 }; c.results[1].abnormal = true; const v = probeVerdict(c); assert.equal(v.pass, false); assert.equal(v.closes1011, 1);
  const d = good(); d.results[4].firstWordMs = null; assert.equal(probeVerdict(d).pass, false);
  assert.equal(probeVerdict(good(4)).pass, false);
});
test('gateWithRetries: pass first; fail then pass after +1 h; two fails then pass after +1 h and +2 h; three fails = fail', async () => {
  const run = (seq) => { let i = 0; const slept = []; return { slept, p: gateWithRetries({ runProbe: async () => seq[i++], sleep: async (ms) => { slept.push(ms / 3600e3); } }) }; };
  const bad = { results: [] };
  let r = run([good()]); let x = await r.p; assert.equal(x.state, 'pass'); assert.deepEqual(r.slept, []);
  r = run([bad, good()]); x = await r.p; assert.equal(x.state, 'pass'); assert.deepEqual(r.slept, [1]);
  r = run([bad, bad, good()]); x = await r.p; assert.equal(x.state, 'pass'); assert.deepEqual(r.slept, [1, 2]);
  r = run([bad, bad, bad]); x = await r.p; assert.equal(x.state, 'fail'); assert.deepEqual(r.slept, [1, 2]); assert.equal(x.tries.length, 3);
});
