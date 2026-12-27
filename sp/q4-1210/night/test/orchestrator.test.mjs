// entry points: argument rules, refusals BEFORE any env exists, markers, events.jsonl, resume, grade/tally sequencing.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runEntry, parseArgs } from '../orchestrator.mjs';
import { SCHEDULE } from '../config.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'q4-1210-orch-'));
const rosters = { b1: { run: 'r', ids: ['a'] } };
function mkDeps(o = {}) {
  const calls = [];
  const env = { killStaleHog: async () => calls.push('killStale'), killStaleLlama: async () => calls.push('killStaleLlama'), keepAwake: async () => calls.push('awake'), shutdown: async () => calls.push('shutdown') };
  return { calls, deps: {
    log: () => {}, clock: {}, refFile: 'x', loadRosters: () => rosters, loadQuestions: () => ({}), soakIds: () => [{ id: 'a' }],
    loadPrompts: () => { calls.push('prompts'); if (o.promptsFail) throw new Error('REFUSED: prompt differs'); return {}; },
    checkGuard: ({ guardSha }) => { calls.push('guard'); if (o.guardFail) throw new Error('REFUSED: guard'); return { head: guardSha, distSha256: 'x' }; },
    checkQuota: ({ callsUsed }) => { calls.push('quota'); if (o.quotaFail) throw new Error('REFUSED: quota'); return { callsUsed }; },
    readGemKey: () => { calls.push('key'); return 'k'; }, makeGemClient: () => { calls.push('gemClient'); return {}; },
    makeEnv: (opts) => { calls.push(`env:${opts.camera}`); return env; },
    runStep1: async () => { calls.push('runStep1'); return { verdict: 'PASS', label: 'PASS' }; },
    runSchedule3: async ({ only }) => { calls.push(`runSchedule3:${only ?? 'all'}`); return o.refused ? { refused: 'KEY exists' } : { results: [] }; },
    exportStep3: () => { calls.push('export'); fs.mkdirSync(path.join(o.root, 'blind'), { recursive: true }); fs.writeFileSync(path.join(o.root, 'blind', 'KEY.json'), '{}'); return { files: 10, answers: 378, holes: 0, excludedRuns: [] }; },
    judgeExport: () => {}, gradeAll: async () => { calls.push('grade'); return { status: o.gradeStatus ?? 'DONE', left: [] }; },
    tallyFromDisk: () => { calls.push('tally'); return { text: 'T' }; },
  } };
}
const finals = (outDir, st = 'complete') => { for (const s of SCHEDULE) fs.writeFileSync(path.join(outDir, `${s.id}.json`), JSON.stringify({ header: { id: s.id, status: st }, records: [] })); };

test('args: exactly one mode; --step 1|3 only; unknown flags and unknown --only ids REFUSE', () => {
  assert.equal(parseArgs(['--step', '1']).step, '1'); assert.deepEqual(parseArgs(['--step', '3', '--calls-used', '10', '--guard-sha', 'abc1234', '--only', 'gem-r1,q2g-r1']).only, ['gem-r1', 'q2g-r1']);
  for (const bad of [[], ['--step', '2'], ['--grade', '--tally'], ['--step', '1', '--grade'], ['--bogus'], ['--step', '3', '--only', 'nope']]) assert.throws(() => parseArgs(bad), /REFUSED/, JSON.stringify(bad));
});
test('step 1: wires clean-up, runs, shuts the env down (also on a throw), writes started/done markers and events', async () => {
  const out = tmp(), { deps, calls } = mkDeps(); const r = await runEntry({ argv: ['--step', '1'], deps, root: out, outDir: out });
  assert.equal(r.ok, true); assert.deepEqual(calls, ['prompts', 'env:both', 'killStale', 'killStaleLlama', 'awake', 'runStep1', 'shutdown']);
  assert.equal(JSON.parse(fs.readFileSync(path.join(out, 'marker-step1.json'), 'utf8')).status, 'done');
  const ev = fs.readFileSync(path.join(out, 'events.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((e) => e.type); assert.deepEqual(ev, ['entry-start', 'entry-end']);
  const o2 = tmp(), m = mkDeps(); m.deps.runStep1 = async () => { throw new Error('boom'); }; const r2 = await runEntry({ argv: ['--step', '1'], deps: m.deps, root: o2, outDir: o2 });
  assert.equal(r2.ok, false); assert.ok(m.calls.includes('shutdown')); assert.equal(JSON.parse(fs.readFileSync(path.join(o2, 'marker-step1.json'), 'utf8')).status, 'failed');
});
test('a done marker makes a relaunch a no-op (nothing is built, nothing runs)', async () => {
  const out = tmp(); await runEntry({ argv: ['--step', '1'], deps: mkDeps().deps, root: out, outDir: out });
  const m = mkDeps(); const r = await runEntry({ argv: ['--step', '1'], deps: m.deps, root: out, outDir: out }); assert.equal(r.skipped, true); assert.deepEqual(m.calls, []);
});
test('step 3: guard, quota, prompts, key are checked in that order BEFORE the env exists; any refusal leaves no env and a failed marker', async () => {
  for (const [o, why] of [[{ guardFail: true }, 'guard'], [{ quotaFail: true }, 'quota'], [{ promptsFail: true }, 'prompts']]) {
    const out = tmp(), m = mkDeps(o); const r = await runEntry({ argv: ['--step', '3', '--calls-used', '10', '--guard-sha', 'abc1234'], deps: m.deps, root: out, outDir: out });
    assert.equal(r.ok, false, why); assert.equal(r.refused, true); assert.equal(m.calls.some((c) => c.startsWith('env:')), false, why); assert.equal(m.calls.includes('runSchedule3:all'), false);
  }
  const out = tmp(), m = mkDeps(); await runEntry({ argv: ['--step', '3', '--calls-used', '10', '--guard-sha', 'abc1234'], deps: m.deps, root: out, outDir: out });
  assert.deepEqual(m.calls.slice(0, 5), ['guard', 'quota', 'prompts', 'key', 'gemClient']); assert.ok(m.calls.indexOf('env:ffmpeg') > m.calls.indexOf('gemClient')); assert.ok(m.calls.indexOf('killStaleLlama') > m.calls.indexOf('env:ffmpeg') && m.calls.indexOf('killStaleLlama') < m.calls.indexOf('awake'), 'the orphan sweep runs at the step 3 entry too');
  const start = JSON.parse(fs.readFileSync(path.join(out, 'step3-start.json'), 'utf8')); assert.deepEqual(start.plan, ['gem-r1', 'q2g-r1', 'q2g-r3']); assert.equal(JSON.stringify(start).includes('"k"'), false, 'the key is not recorded');
});
test('step 3 --only q2g runs: no quota check, no key, no gem client (gem is not planned)', async () => {
  const out = tmp(), m = mkDeps(); await runEntry({ argv: ['--step', '3', '--guard-sha', 'abc1234', '--only', 'q2g-r1,q2g-r3'], deps: m.deps, root: out, outDir: out });
  assert.equal(m.calls.includes('quota'), false); assert.equal(m.calls.includes('key'), false); assert.ok(m.calls.includes('runSchedule3:q2g-r1,q2g-r3'));
});
test('step 3 refuses when the blind KEY exists (a late run would never be graded)', async () => {
  const out = tmp(); fs.mkdirSync(path.join(out, 'blind')); fs.writeFileSync(path.join(out, 'blind', 'KEY.json'), '{}'); const m = mkDeps();
  const r = await runEntry({ argv: ['--step', '3', '--calls-used', '1', '--guard-sha', 'abc1234'], deps: m.deps, root: out, outDir: out }); assert.equal(r.ok, false); assert.match(r.note, /KEY\.json exists/); assert.equal(m.calls.some((c) => c.startsWith('env:')), false);
});
test('step 3 ok only when every planned run file is final', async () => {
  const out = tmp(), m = mkDeps(); const r = await runEntry({ argv: ['--step', '3', '--calls-used', '1', '--guard-sha', 'abc1234'], deps: m.deps, root: out, outDir: out }); assert.equal(r.ok, false);
  const o2 = tmp(); finals(o2); const r2 = await runEntry({ argv: ['--step', '3', '--calls-used', '1', '--guard-sha', 'abc1234'], deps: mkDeps().deps, root: o2, outDir: o2 }); assert.equal(r2.ok, true);
});
test('grade: refuses until all three runs are final; exports ONCE (KEY written) then grades; a relaunch does not export again; INCOMPLETE grading = not done', async () => {
  const out = tmp(), m0 = mkDeps({ root: out }); const r0 = await runEntry({ argv: ['--grade'], deps: m0.deps, root: out, outDir: out }); assert.equal(r0.ok, false); assert.match(r0.note, /not final yet/); assert.equal(m0.calls.includes('export'), false);
  finals(out); const m = mkDeps({ root: out, gradeStatus: 'INCOMPLETE' }); const r = await runEntry({ argv: ['--grade'], deps: m.deps, root: out, outDir: out }); assert.equal(r.ok, false); assert.deepEqual(m.calls, ['export', 'grade']);
  const m2 = mkDeps({ root: out }); const r2 = await runEntry({ argv: ['--grade'], deps: m2.deps, root: out, outDir: out }); assert.equal(r2.ok, true); assert.deepEqual(m2.calls, ['grade']);
});
test('tally: runs the tally and records the marker', async () => {
  const out = tmp(), m = mkDeps(); const r = await runEntry({ argv: ['--tally'], deps: m.deps, root: out, outDir: out }); assert.equal(r.ok, true); assert.deepEqual(m.calls, ['tally']);
});
