// tally-g.mjs: step 5 (WG vs W38 + 4) and step 6 (CANDIDATE if a-d). Pure functions + a synthetic 14-file fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const NIGHT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = await import(pathToFileURL(path.join(NIGHT, 'tally-g.mjs')).href);

// ---- the rules, at the PREREG-gsq numbers -------------------------------------------------------------------------------------------
test('PREREG-gsq constants', () => {
  assert.deepEqual(T.RULES, { w38Margin: 4, maxWrong: 10, minMeanAcceptable: 78.0, deadlineMs: 8333, noiseBand: 8 });
});

test('step 5: PASS iff WG <= W38 + 4 (boundary), INCOMPLETE without W38', () => {
  assert.equal(T.decideStep5({ wg: 10, w38: 6 }).state, 'PASS');
  assert.equal(T.decideStep5({ wg: 11, w38: 6 }).state, 'FAIL');
  assert.equal(T.decideStep5({ wg: 0, w38: 0 }).state, 'PASS');
  assert.equal(T.decideStep5({ wg: 4, w38: 0 }).state, 'PASS');
  assert.equal(T.decideStep5({ wg: 5, w38: 0 }).state, 'FAIL');
  const i = T.decideStep5({ wg: 3, w38: null, reason: 'tally-fu refused' });
  assert.equal(i.state, 'INCOMPLETE'); assert.match(i.reason, /tally-fu refused/);
});

const good = { step5State: 'PASS', wrong: 10, meanAcc: 78.0, allOk: true, fwP90: 8333 };
test('step 6: CANDIDATE only when a-d all hold; every boundary is inclusive', () => {
  assert.equal(T.decideStep6(good).verdict, 'CANDIDATE');
  assert.equal(T.decideStep6({ ...good, step5State: 'FAIL' }).verdict, 'NOT A CANDIDATE (failing: a)');
  assert.equal(T.decideStep6({ ...good, wrong: 11 }).verdict, 'NOT A CANDIDATE (failing: b)');
  assert.equal(T.decideStep6({ ...good, meanAcc: 77.5 }).verdict, 'NOT A CANDIDATE (failing: c)');
  assert.equal(T.decideStep6({ ...good, allOk: false }).verdict, 'NOT A CANDIDATE (failing: d)');
  assert.equal(T.decideStep6({ ...good, fwP90: 8334 }).verdict, 'NOT A CANDIDATE (failing: d)');
  assert.equal(T.decideStep6({ ...good, fwP90: Infinity }).verdict, 'NOT A CANDIDATE (failing: d)');
  assert.equal(T.decideStep6({ ...good, wrong: 12, meanAcc: 70 }).verdict, 'NOT A CANDIDATE (failing: b, c)');
});

test('step 6: an incomplete step 5 can never produce CANDIDATE; a hard failure elsewhere still says NOT A CANDIDATE', () => {
  assert.equal(T.decideStep6({ ...good, step5State: 'INCOMPLETE' }).verdict, 'INCOMPLETE (a: step 5 has no W38)');
  assert.equal(T.decideStep6({ ...good, step5State: 'INCOMPLETE', wrong: 11 }).verdict, 'NOT A CANDIDATE (failing: b; a incomplete)');
});

// ---- fwOf / percentile --------------------------------------------------------------------------------------------------------------
test('fwOf: a missing first word, or a first attempt that was not ok, counts as +Infinity (never dropped)', () => {
  assert.equal(T.fwOf({ ttft: 900, status: 'ok' }), 900);
  assert.equal(T.fwOf({ ttft: null, status: 'error' }), Infinity);
  assert.equal(T.fwOf({ ttft: 900, status: 'ok', firstAttempt: { status: 'hang', ttft: null } }), Infinity);
  assert.equal(T.fwOf({ ttft: 900, status: 'ok', firstAttempt: { status: 'ok', ttft: 900 } }), 900);
});

// ---- W38 from the fu tally ----------------------------------------------------------------------------------------------------------
test('getW38 parses the Qwen38 line of tally-fu and runs the real script through an injected runner', () => {
  const calls = [];
  const out = 'Q4-r1 x\nQwen4 : acceptable 100/124  wrong 9  holes 0  wrong+holes 9\nQwen38: acceptable 110/124  wrong 6  holes 1  wrong+holes 7\nPRIMARY RULE: W4 9 <= W38 6 + 4 = 10 ? PASS\n';
  const r = T.getW38({ run: (exe, args) => { calls.push(args); return { status: 0, stdout: out, stderr: '' }; } });
  assert.equal(r.w38, 6); assert.equal(calls.length, 1); assert.match(calls[0][0], /fu[\\/]tally-fu\.mjs$/);
});

test('getW38: a refusing tally-fu gives INCOMPLETE with the reason, an unparseable success throws', () => {
  const r = T.getW38({ run: () => ({ status: 1, stdout: '', stderr: 'Error: REFUSED (INCOMPLETE): no verdicts for abc123\n   at x' }) });
  assert.equal(r.w38, null); assert.match(r.reason, /REFUSED \(INCOMPLETE\): no verdicts for abc123/); assert.ok(!/at x/.test(r.reason));
  assert.throws(() => T.getW38({ run: () => ({ status: 0, stdout: 'something else', stderr: '' }) }), /could not read W38/);
});

// ---- synthetic 14-file fixture ------------------------------------------------------------------------------------------------------
const ALL = { b1: { ids: ['A1', 'A2'] }, h40d: { ids: ['B1', 'B1F', 'B2'] }, s50m: { ids: ['C1', 'C1F'] } };
const SMALL = { fuN: 2, fullN: 7, rules: { ...T.RULES, maxWrong: 2, minMeanAcceptable: 5, noiseBand: 0 } };
const ACC = { correctness: 2, on_topic: 2 }, WEAK = { correctness: 1, on_topic: 2 }, WRONG = { correctness: 0, on_topic: 2 };

function fixture({ verdictOf = () => ACC, holes = {}, recOf = () => ({}) } = {}) {
  const key = {}, verdicts = {}, blocks = {}; let n = 0;
  const mk = (set, repeat, roster, block) => {
    const tag = `t${String(++n).padStart(2, '0')}`, ids = ALL[roster].ids.filter((id) => set === 'full' || /F$/.test(id)), h = holes[`${set}${repeat}:${roster}`] ?? [];
    key[tag] = { set, arm: `G-${set}-r${repeat}`, model: 'B', repeat, roster, block, n: ids.length, holes: h };
    verdicts[tag] = Object.fromEntries(ids.filter((id) => !h.includes(id)).map((id) => [id, verdictOf({ set, repeat, roster, id })]));
    (blocks[block] ??= { header: { id: block, loadMs: 1000 * (blocks[block]?.n ?? 1) }, records: [] });
    for (const id of ids) blocks[block].records.push({ id, roster, mode: 'NAT', status: 'ok', ttft: 1000, tokPerS: 50, words: 40, ...recOf({ set, repeat, roster, id }) });
  };
  for (const k of [1, 2, 3, 4]) for (const r of ['h40d', 's50m']) mk('fu', k, r, `g-fu${k}`);
  [[1, 1], [2, 3]].forEach(([k, rep]) => { for (const r of ['b1', 'h40d', 's50m']) mk('full', rep, r, `g-full${k}`); });
  return { key, verdicts, blocks };
}
const go = (f, o = {}) => T.tallyG({ all: ALL, ...f, gate0: { peakMiB: 14000 }, w38: { w38: 0 }, ...SMALL, ...o });

test('all acceptable: step 5 PASS, CANDIDATE, counts add up', () => {
  const r = go(fixture());
  assert.equal(r.step5.wg, 0); assert.equal(r.step5.state, 'PASS'); assert.equal(r.step6.verdict, 'CANDIDATE');
  assert.equal(r.fu.answers, 8); assert.equal(r.full.runs[0].acceptable, 7); assert.equal(r.full.meanAcceptable, 7);
  assert.equal(r.full.runs.length, 2); assert.deepEqual(r.full.runs.map((x) => x.repeat), [1, 3]);
});

test('WG counts only wrong (correctness 0 or on_topic 0) in the fu files; weak is not wrong', () => {
  const r = go(fixture({ verdictOf: ({ set, repeat, id }) => (set === 'fu' && repeat === 1 && id === 'B1F' ? WRONG : set === 'fu' && repeat === 2 && id === 'C1F' ? { correctness: 2, on_topic: 0 } : set === 'fu' && id === 'B1F' && repeat === 3 ? WEAK : ACC) }));
  assert.equal(r.step5.wg, 2);
  assert.equal(go(fixture({ verdictOf: () => WRONG })).step5.wg, 8);
});

test('step 5 FAIL then step 6 NOT A CANDIDATE (failing: a)', () => {
  const r = go(fixture({ verdictOf: ({ set }) => (set === 'fu' ? WRONG : ACC) }), { w38: { w38: 3 } });   // WG 8 > 3 + 4
  assert.equal(r.step5.state, 'FAIL'); assert.equal(r.step6.verdict, 'NOT A CANDIDATE (failing: a)');
});

test('full-run wrong is summed over the 2 runs; mean acceptable is the mean of the 2 run totals', () => {
  const r = go(fixture({ verdictOf: ({ set, repeat, id }) => (set === 'full' && repeat === 1 && id === 'A1' ? WRONG : set === 'full' && repeat === 3 && ['A1', 'A2', 'B1'].includes(id) ? WEAK : ACC) }));
  assert.equal(r.full.wrong, 1); assert.deepEqual(r.full.runs.map((x) => x.acceptable), [6, 4]); assert.equal(r.full.meanAcceptable, 5);
  assert.equal(r.step6.verdict, 'CANDIDATE');   // wrong 1 <= 2, mean 5 >= 5
  const r2 = go(fixture({ verdictOf: ({ set, repeat, id }) => (set === 'full' && repeat === 3 && ['A1', 'A2', 'B1', 'B2'].includes(id) ? WEAK : ACC) }));
  assert.equal(r2.full.meanAcceptable, (7 + 3) / 2);
});

test('a hole counts as not acceptable and not wrong, and is reported', () => {
  const r = go(fixture({ holes: { 'full1:b1': ['A2'] }, recOf: ({ set, repeat, roster, id }) => (set === 'full' && repeat === 1 && roster === 'b1' && id === 'A2' ? { spoken: '', status: 'empty' } : {}) }));
  assert.equal(r.full.runs[0].hole, 1); assert.equal(r.full.runs[0].acceptable, 6); assert.equal(r.full.wrong, 0);
});

test('(d): one non-ok record in a full run, or a slow p90, stops the candidate', () => {
  const bad = go(fixture({ recOf: ({ set, repeat, roster, id }) => (set === 'full' && repeat === 1 && roster === 'b1' && id === 'A1' ? { status: 'error', ttft: null } : {}) }));
  assert.equal(bad.full.allOk, false); assert.match(bad.step6.verdict, /failing: d/);
  const slow = go(fixture({ recOf: ({ set }) => (set === 'full' ? { ttft: 9000 } : {}) }));
  assert.equal(slow.full.fwP90, 9000); assert.match(slow.step6.verdict, /failing: d/);
  const okSlowFu = go(fixture({ recOf: ({ set }) => (set === 'fu' ? { ttft: 20000 } : {}) }));
  assert.equal(okSlowFu.step6.verdict, 'CANDIDATE');   // only the NAT records of step 6 decide (d)
});

test('first-word p90 treats a retried-after-failure request as a miss (+Infinity)', () => {
  const r = go(fixture({ recOf: ({ set }) => (set === 'full' ? { firstAttempt: { status: 'hang', ttft: null } } : {}) }));
  assert.equal(r.full.fwP90, Infinity); assert.match(r.step6.verdict, /failing: d/);
});

test('no W38: step 5 INCOMPLETE, step 6 cannot be CANDIDATE', () => {
  const r = go(fixture(), { w38: { w38: null, reason: 'fu verdicts missing' } });
  assert.equal(r.step5.state, 'INCOMPLETE'); assert.match(r.step6.verdict, /^INCOMPLETE/);
});

test('REFUSES: a missing verdict file, an unverdicted answered id, a verdict for a hole, a wrong KEY shape', () => {
  const f1 = fixture(); delete f1.verdicts.t05; assert.throws(() => go(f1), /REFUSED \(INCOMPLETE\): no verdicts for t05/);
  const f2 = fixture(); delete f2.verdicts.t03.B1F; assert.throws(() => go(f2), /REFUSED \(INCOMPLETE\): t03 has no verdict for B1F/);
  const f3 = fixture({ holes: { 'full1:b1': ['A2'] } }); f3.verdicts[Object.keys(f3.key).find((t) => f3.key[t].holes.length)].A2 = ACC; assert.throws(() => go(f3), /unknown verdict key/);
  const f4 = fixture(); delete f4.key.t01; assert.throws(() => go(f4), /REFUSED: KEY has 13 files, expected 14/);
  const f5 = fixture(); f5.key.t01.repeat = 2; assert.throws(() => go(f5), /REFUSED: KEY has \d+ files for fu r\d h40d/);
});

test('REFUSES: block records that do not cover the full roster of a full run', () => {
  const f = fixture(); f.blocks['g-full1'].records.pop(); assert.throws(() => go(f), /REFUSED: g-full1 has \d+ records, expected 7/);
});

test('the report prints reported-only numbers and the noise note, and no answer text', () => {
  const r = go(fixture(), { rules: { ...SMALL.rules, noiseBand: 8 } });
  const txt = T.formatTally(r);
  for (const want of ['STEP 5', 'STEP 6', 'CANDIDATE', 'first word p50', 'p90', 'tokens/s', 'load', 'GPU', 'Broadcast', 'answer length', 'within batch noise']) assert.ok(txt.toLowerCase().includes(want.toLowerCase()), `missing "${want}" in report`);
  assert.ok(!txt.includes('spoken'));
  assert.ok(JSON.stringify(r, (k, v) => (v === Infinity ? null : v)).length > 100);
});

test('step 5 line carries the cross-batch note (always printed) and not the 7 Dec text', () => {
  const t = T.formatTally(go(fixture(), { rules: { ...SMALL.rules, noiseBand: 8 } }));
  const l5 = t.split('\n').find((l) => /RULE: WG/.test(l));
  assert.ok(l5.includes('different grading batches (G graded tonight vs Qwen3.8 in the fu batch); batch drift up to 8 is larger than the +4 margin'), l5);
  assert.ok(!/7 Dec/.test(l5));
  const t2 = T.formatTally(go(fixture(), { w38: { w38: null, reason: 'x' } }));
  assert.ok(t2.split('\n').find((l) => /RULE: WG/.test(l)).includes('different grading batches'));
});
