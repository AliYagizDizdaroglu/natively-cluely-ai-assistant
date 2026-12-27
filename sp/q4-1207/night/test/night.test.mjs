// night.mjs: the orchestrator, driven only by injected fakes (no child process, no scheduled task, no GPU).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const NIGHT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const N = await import(pathToFileURL(path.join(NIGHT, 'night.mjs')).href);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'night-test-'));
const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const IDS = ['s1-dl', 's2-run-fu', 's2-export-fu', 's2-grade-fu', 's2-tally-fu', 's3-wait', 's4-gate0', 's5-fu', 's5-full', 's6-export', 's6-grade', 's6-tally'];
const STEPS = N.makeSteps({ nightDir: 'N:/night', fuDir: 'N:/fu', node: 'NODE' });
const T0 = Date.parse('2026-12-08T22:00:00');
const DEADLINE = Date.parse('2026-12-09T12:00:00');

// fake deps: `exits` = {stepId: code}, `statusSeq` = what readStatus returns on successive calls, `gate0` = readGate0 result
function fakes(o = {}) {
  let t = T0, active = 0, maxActive = 0; const calls = [], logs = [], sleeps = []; let done = null, polls = 0;
  return {
    calls, logs, sleeps, get done() { return done; }, get maxActive() { return maxActive; },
    run: async (step) => { active++; maxActive = Math.max(maxActive, active); calls.push(step); await Promise.resolve(); active--; if (o.throwOn === step.id) throw new Error('spawn ENOENT'); const e = o.exits?.[step.id]; if (e === undefined && step.id === 's4-gate0' && o.gate0 !== undefined && o.gate0?.pass !== true) return 1;   // the real run-g exits 1 on anything but PASS
      return Array.isArray(e) ? (e.shift() ?? 0) : (e ?? 0); },
    isDone: (step) => !!o.done?.includes(step.id),
    readStatus: () => { const s = o.statusSeq ? o.statusSeq[Math.min(polls, o.statusSeq.length - 1)] : { done: 'OK' }; polls++; return s; },
    readGate0: () => (o.gate0 === undefined ? { pass: true } : o.gate0),
    now: () => t, sleep: async (ms) => { sleeps.push(ms); t += ms; },
    log: (l) => logs.push(l),
    writeDone: (d) => { done = d; },
  };
}
const night = (d, o = {}) => N.runNight({ deps: d, steps: STEPS, deadlineMs: DEADLINE, ...o });
const st = (r, id) => r.steps.find((s) => s.id === id).status;

test('the step list is S1..S6 in the brief order, with the brief commands', () => {
  assert.deepEqual(STEPS.map((s) => s.id), IDS);
  const by = Object.fromEntries(STEPS.map((s) => [s.id, s]));
  assert.equal(by['s1-dl'].cmd.exe, 'powershell');
  const ps = by['s1-dl'].cmd.args.join(' ');
  assert.match(ps, /Enable-ScheduledTask/); assert.match(ps, /Start-ScheduledTask/); assert.match(ps, /Natively-gsq-download/);
  assert.ok(ps.indexOf('Enable-ScheduledTask') < ps.indexOf('Start-ScheduledTask'));
  const cmd = (id) => [by[id].cmd.exe, ...by[id].cmd.args.map((a) => a.replace(/\\/g, '/'))].join(' ') + ' @' + by[id].cmd.cwd;
  assert.equal(cmd('s2-run-fu'), 'NODE run-fu.mjs @N:/fu');
  assert.equal(cmd('s2-export-fu'), 'NODE export-fu.mjs @N:/fu');
  assert.equal(cmd('s2-grade-fu'), 'NODE grade/run-graders.mjs @N:/fu');
  assert.equal(cmd('s2-tally-fu'), 'NODE tally-fu.mjs @N:/fu'); assert.match(by['s2-tally-fu'].cmd.stdoutFile.replace(/\\/g, '/'), /N:\/fu\/tally-fu\.out\.txt$/);
  assert.equal(cmd('s4-gate0'), 'NODE run-g.mjs --gate0 @N:/night');
  assert.equal(cmd('s5-fu'), 'NODE run-g.mjs --fu @N:/night'); assert.equal(cmd('s5-full'), 'NODE run-g.mjs --full @N:/night');
  assert.equal(cmd('s6-export'), 'NODE export-g.mjs @N:/night'); assert.equal(cmd('s6-grade'), 'NODE grade/run-graders.mjs @N:/night'); assert.equal(cmd('s6-tally'), 'NODE tally-g.mjs @N:/night');
  assert.equal(by['s3-wait'].cmd, undefined);
});

test('all green: strictly sequential, in order, one log line per step, DONE written with every status', async () => {
  const d = fakes(); const r = await night(d);
  assert.deepEqual(d.calls.map((s) => s.id), IDS.filter((id) => id !== 's3-wait'));   // s3 is the poll, not a child
  assert.equal(d.maxActive, 1);
  assert.deepEqual(r.steps.map((s) => s.id), IDS); assert.ok(r.steps.every((s) => s.status === 'ok'));
  const lines = d.logs.filter((l) => !/s3-poll/.test(l)); assert.equal(lines.length, 12); IDS.forEach((id, i) => assert.ok(lines[i].includes(id), `log ${i}: ${lines[i]}`));
  assert.deepEqual(d.done.steps.map((s) => s.id), IDS); assert.equal(d.done.allOk, true); assert.ok(d.done.finishedAt);
  assert.equal(d.sleeps.length, 0);
});

test('S2 failing stops only its own chain: S3-S6 still run (tally-g then reports step 5 INCOMPLETE)', async () => {
  const d = fakes({ exits: { 's2-run-fu': 1 } }); const r = await night(d);
  assert.equal(st(r, 's2-run-fu'), 'failed');
  for (const id of ['s2-export-fu', 's2-grade-fu', 's2-tally-fu']) assert.equal(st(r, id), 'skipped-dep', id);
  for (const id of ['s1-dl', 's3-wait', 's4-gate0', 's5-fu', 's5-full', 's6-export', 's6-grade', 's6-tally']) assert.equal(st(r, id), 'ok', id);
  assert.ok(!d.calls.some((s) => s.id === 's2-export-fu'));
  assert.equal(d.done.allOk, false);
});

test('a mid-chain S2 failure skips only what follows it', async () => {
  const d = fakes({ exits: { 's2-grade-fu': 1 } }); const r = await night(d);
  assert.equal(st(r, 's2-export-fu'), 'ok'); assert.equal(st(r, 's2-tally-fu'), 'skipped-dep'); assert.equal(st(r, 's6-tally'), 'ok');
});

test('S3: download FAILED stops the GSQ steps but not S2', async () => {
  const d = fakes({ statusSeq: [{ done: 'FAILED' }] }); const r = await night(d);
  assert.equal(st(r, 's3-wait'), 'failed'); assert.match(r.steps.find((s) => s.id === 's3-wait').note, /FAILED/);
  for (const id of ['s4-gate0', 's5-fu', 's5-full', 's6-export', 's6-grade', 's6-tally']) assert.equal(st(r, id), 'skipped-dep', id);
  for (const id of ['s2-run-fu', 's2-export-fu', 's2-grade-fu', 's2-tally-fu']) assert.equal(st(r, id), 'ok', id);
});

test('S3: polls every 5 minutes while pending and succeeds when done=OK', async () => {
  const d = fakes({ statusSeq: [null, { files: {} }, { done: undefined }, { done: 'OK' }] }); const r = await night(d);
  assert.equal(st(r, 's3-wait'), 'ok'); assert.deepEqual(d.sleeps, [300000, 300000, 300000]);
});

test('S3: the deadline gives up (status checked first, so OK at the deadline still counts)', async () => {
  const d = fakes({ statusSeq: [{ files: {} }] }); const r = await night(d);
  assert.equal(st(r, 's3-wait'), 'failed'); assert.match(r.steps.find((s) => s.id === 's3-wait').note, /deadline/);
  assert.ok(d.sleeps.length > 0 && d.sleeps.every((m) => m === 300000)); assert.ok(d.now() >= DEADLINE && d.now() < DEADLINE + 300000);
  for (const id of ['s4-gate0', 's5-fu', 's5-full', 's6-export', 's6-grade', 's6-tally']) assert.equal(st(r, id), 'skipped-dep', id);
  assert.ok(d.done, 'DONE.json is still written');
  // done=OK on the very poll that crosses the deadline wins
  const d2 = fakes({ statusSeq: [{ files: {} }] }); let n = 0; const rs = d2.readStatus; d2.readStatus = () => (d2.now() >= DEADLINE ? { done: 'OK' } : rs());
  assert.equal(st(await night(d2), 's3-wait'), 'ok');
});

test('gate 0 not passed (gate0.json pass:false) stops the GSQ steps; S2 is unaffected', async () => {
  const d = fakes({ gate0: { pass: false } }); const r = await night(d);
  assert.equal(st(r, 's4-gate0'), 'failed'); assert.match(r.steps.find((s) => s.id === 's4-gate0').note, /gate ?0/i);
  for (const id of ['s5-fu', 's5-full', 's6-export', 's6-grade', 's6-tally']) assert.equal(st(r, id), 'skipped-dep', id);
  assert.ok(!d.calls.some((s) => ['s5-fu', 's5-full', 's6-export'].includes(s.id)));
  assert.equal(st(r, 's2-tally-fu'), 'ok');
});

test('gate 0 verdict, reasons and attempts reach night.log and DONE.json even though run-g exits 1', async () => {
  const gate0 = { pass: false, verdict: 'INCONCLUSIVE', reasons: ['sampler-incomplete: peak 950'], attempts: [{ verdict: 'INCONCLUSIVE', reasons: ['a'] }, { verdict: 'INCONCLUSIVE', reasons: ['b'] }] };
  const d = fakes({ gate0 }); const r = await night(d);
  const s = r.steps.find((x) => x.id === 's4-gate0'); assert.equal(s.exit, 1); assert.equal(s.status, 'failed');
  assert.deepEqual(s.gate0, { verdict: 'INCONCLUSIVE', reasons: gate0.reasons, attempts: gate0.attempts });
  assert.deepEqual(d.done.steps.find((x) => x.id === 's4-gate0').gate0.attempts, gate0.attempts);
  const line = d.logs.find((l) => /s4-gate0/.test(l)); assert.match(line, /INCONCLUSIVE/); assert.match(line, /sampler-incomplete/); assert.match(line, /exit=1/);
  const ok = await night(fakes({ gate0: { pass: true, verdict: 'PASS', reasons: [], attempts: [{ verdict: 'PASS', reasons: [] }] } }));
  assert.equal(ok.steps.find((x) => x.id === 's4-gate0').gate0.verdict, 'PASS');
});

test('gate 0: a child that exits non-zero, or no gate0.json at all, also stops', async () => {
  assert.equal(st(await night(fakes({ exits: { 's4-gate0': 1 } })), 's5-fu'), 'skipped-dep');
  assert.equal(st(await night(fakes({ gate0: null })), 's4-gate0'), 'failed');
});

test('gate 0 passing: S5 fu then full, and S5-full still runs when S5-fu exits non-zero, but S6 then waits for both', async () => {
  const d = fakes({ exits: { 's5-fu': 1 } }); const r = await night(d);
  assert.equal(st(r, 's5-fu'), 'failed'); assert.equal(st(r, 's5-full'), 'ok');
  assert.equal(st(r, 's6-export'), 'skipped-dep'); assert.equal(st(r, 's6-grade'), 'skipped-dep'); assert.equal(st(r, 's6-tally'), 'skipped-dep');
});

test('rerun-safe: a step whose marker exists is skipped (and satisfies its dependents)', async () => {
  const d = fakes({ done: ['s1-dl', 's2-run-fu', 's2-export-fu', 's4-gate0', 's5-fu'] }); const r = await night(d);
  for (const id of ['s1-dl', 's2-run-fu', 's2-export-fu', 's4-gate0', 's5-fu']) assert.equal(st(r, id), 'skipped-marker', id);
  assert.deepEqual(d.calls.map((s) => s.id), ['s2-grade-fu', 's2-tally-fu', 's5-full', 's6-export', 's6-grade', 's6-tally']);
  assert.equal(d.done.allOk, true);
});

test('rerun-safe: a skipped gate0 still honours a FAILED gate0.json', async () => {
  const r = await night(fakes({ done: ['s4-gate0'], gate0: { pass: false } }));
  assert.equal(st(r, 's4-gate0'), 'failed'); assert.equal(st(r, 's5-fu'), 'skipped-dep');
});

test('a child that cannot be spawned is an error, logged, and its dependents are skipped', async () => {
  const d = fakes({ throwOn: 's2-run-fu' }); const r = await night(d);
  assert.equal(st(r, 's2-run-fu'), 'error'); assert.match(r.steps[1].note, /ENOENT/); assert.equal(st(r, 's2-export-fu'), 'skipped-dep'); assert.equal(st(r, 's3-wait'), 'ok');
});

test('S1 failing (cannot start the task) does NOT stop the wait or the GSQ steps (the download may be running by other means)', async () => {
  const r = await night(fakes({ exits: { 's1-dl': 1 } }));
  assert.equal(st(r, 's1-dl'), 'failed'); assert.equal(st(r, 's3-wait'), 'ok'); assert.equal(st(r, 's6-tally'), 'ok'); assert.equal(st(r, 's2-tally-fu'), 'ok');
  assert.deepEqual(STEPS.find((s) => s.id === 's3-wait').deps, []);
});

test('S1 failing and the download never finishing still ends at the deadline', async () => {
  const r = await night(fakes({ exits: { 's1-dl': 1 }, statusSeq: [null] }));
  assert.equal(st(r, 's3-wait'), 'failed'); assert.match(r.steps.find((s) => s.id === 's3-wait').note, /deadline/);
});

test('S3 logs a line at every poll with the status and the bytes have/want when present', async () => {
  const d = fakes({ statusSeq: [null, { files: { 'a.gguf': { state: 'downloading', have: 1000, want: 5000 } } }, { done: 'OK', files: { 'a.gguf': { state: 'OK' } } }] }); await night(d);
  const polls = d.logs.filter((l) => /s3-poll/.test(l)); assert.equal(polls.length, 3);
  assert.match(polls[0], /done=pending/); assert.match(polls[1], /a\.gguf:downloading 1000\/5000/); assert.match(polls[2], /done=OK/);
});

test('graders step: a non-zero first exit runs it a second time (graded files are skipped), a zero exit runs it once', async () => {
  for (const id of ['s2-grade-fu', 's6-grade']) {
    let d = fakes({ exits: { [id]: [1, 0] } }); let r = await night(d);
    assert.equal(d.calls.filter((s) => s.id === id).length, 2, id); assert.equal(st(r, id), 'ok'); assert.match(r.steps.find((s) => s.id === id).note, /rerun/);
    assert.ok(d.calls.findIndex((s, i) => s.id === id && i > d.calls.findIndex((x) => x.id === id)) < d.calls.findIndex((s) => s.id === (id === 's2-grade-fu' ? 's2-tally-fu' : 's6-tally')));
    d = fakes({ exits: { [id]: [1, 1] } }); r = await night(d); assert.equal(d.calls.filter((s) => s.id === id).length, 2); assert.equal(st(r, id), 'failed'); assert.equal(r.steps.find((s) => s.id === id).exit, 1);
    assert.equal(st(r, id === 's2-grade-fu' ? 's2-tally-fu' : 's6-tally'), 'skipped-dep');
    d = fakes(); await night(d); assert.equal(d.calls.filter((s) => s.id === id).length, 1);
  }
  const d = fakes({ exits: { 's5-fu': [1, 0] } }); await night(d); assert.equal(d.calls.filter((s) => s.id === 's5-fu').length, 1, 'only the graders steps are rerun');
});

test('gate 0 failure note carries the verdict and the reasons; INCONCLUSIVE stops the GSQ steps with that reason', async () => {
  const r = await night(fakes({ gate0: { pass: false, verdict: 'INCONCLUSIVE', reasons: ['peak GPU memory not measured', 'Broadcast effect state unknown'] } }));
  const n = r.steps.find((s) => s.id === 's4-gate0').note; assert.match(n, /INCONCLUSIVE/); assert.match(n, /peak GPU memory not measured/); assert.equal(st(r, 's5-fu'), 'skipped-dep');
});

test('the exit code of every child is recorded', async () => {
  const d = fakes({ exits: { 's5-fu': 3 } }); const r = await night(d);
  assert.equal(r.steps.find((s) => s.id === 's5-fu').exit, 3); assert.equal(r.steps.find((s) => s.id === 's5-full').exit, 0);
  assert.match(d.logs.find((l) => l.includes('s5-fu')), /exit=3/);
});

test('dry mode runs everything through with fakes and never touches the real files', async () => {
  const d = N.makeDryDeps({ log: () => {} }); const r = await N.runNight({ deps: d, steps: STEPS, deadlineMs: Date.now() + 86400000 });
  assert.ok(r.steps.every((s) => s.status === 'ok')); assert.equal(r.steps.length, 12); assert.equal(r.allOk, true);
  assert.equal(r.dry, true);
});

test('parseDeadline: HH:MM, next local occurrence; default 12:00; garbage refused', () => {
  const now = new Date(2026, 11, 8, 22, 0, 0);
  assert.equal(N.parseDeadline(undefined, now).getTime(), new Date(2026, 11, 9, 12, 0).getTime());
  assert.equal(N.parseDeadline('06:30', now).getTime(), new Date(2026, 11, 9, 6, 30).getTime());
  assert.equal(N.parseDeadline('23:15', now).getTime(), new Date(2026, 11, 8, 23, 15).getTime());
  assert.throws(() => N.parseDeadline('25:00', now), /bad --deadline/); assert.throws(() => N.parseDeadline('noon', now), /bad --deadline/);
});

test('parseArgs: --dry and --deadline HH:MM', () => {
  assert.deepEqual(N.parseArgs(['--dry', '--deadline', '11:30']), { dry: true, deadline: '11:30' });
  assert.deepEqual(N.parseArgs([]), { dry: false, deadline: undefined });
  assert.throws(() => N.parseArgs(['--wat']), /usage/); assert.throws(() => N.parseArgs(['--deadline']), /usage/);
});

// ---- real markers (temp dirs; no child) ----------------------------------------------------------------------------------------------
test('markers: each step is "done" only when its own output exists and is complete', () => {
  const nightDir = tmp(), fuDir = tmp(), gsq = tmp();
  const M = N.makeMarkers({ nightDir, fuDir, gsqStatus: path.join(gsq, 'status.json') });
  const w = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof o === 'string' ? o : JSON.stringify(o)); };
  for (const id of IDS) assert.equal(!!M[id]?.(), false, `${id} should not be done in an empty tree`);
  w(path.join(gsq, 'status.json'), { done: 'FAILED' }); assert.equal(M['s1-dl'](), false);
  w(path.join(gsq, 'status.json'), { done: 'OK' }); assert.equal(M['s1-dl'](), true);
  for (let k = 1; k <= 7; k++) w(path.join(fuDir, 'out', `fu${k}.json`), { header: { status: 'complete' } });
  assert.equal(M['s2-run-fu'](), false); w(path.join(fuDir, 'out', 'fu8.json'), { header: { status: 'void-quality' } }); assert.equal(M['s2-run-fu'](), false);
  w(path.join(fuDir, 'out', 'fu8.json'), { header: { status: 'complete' } }); assert.equal(M['s2-run-fu'](), true);
  w(path.join(fuDir, 'blind', 'KEY.json'), {}); assert.equal(M['s2-export-fu'](), true);
  w(path.join(fuDir, 'grade', 'order.json'), ['aaa', 'bbb']); w(path.join(fuDir, 'grade', 'verdicts', 'aaa.json'), {}); assert.equal(M['s2-grade-fu'](), false);
  w(path.join(fuDir, 'grade', 'verdicts', 'bbb.json'), {}); assert.equal(M['s2-grade-fu'](), true);
  w(path.join(fuDir, 'tally-fu.out.txt'), 'Error'); assert.equal(M['s2-tally-fu'](), false);
  w(path.join(fuDir, 'tally-fu.out.txt'), 'x\nPRIMARY RULE: W4 3 <= W38 2 + 4 = 6 ? PASS\n'); assert.equal(M['s2-tally-fu'](), true);
  assert.equal(M['s3-wait'](), false);
  w(path.join(nightDir, 'out', 'gate0.json'), { pass: false, verdict: 'INCONCLUSIVE' }); assert.equal(M['s4-gate0'](), false);   // not final: rerun
  w(path.join(nightDir, 'out', 'gate0.json'), { pass: false }); assert.equal(M['s4-gate0'](), false);   // legacy, no verdict
  w(path.join(nightDir, 'out', 'gate0.json'), { pass: false, verdict: 'FAIL' }); assert.equal(M['s4-gate0'](), true);   // a measured FAIL is final
  w(path.join(nightDir, 'out', 'gate0.json'), { pass: true, verdict: 'PASS' }); assert.equal(M['s4-gate0'](), true);
  for (const k of [1, 2, 3]) w(path.join(nightDir, 'out', `g-fu${k}.json`), { header: { status: 'complete' } });
  assert.equal(M['s5-fu'](), false); w(path.join(nightDir, 'out', 'g-fu4.json'), { header: { status: 'complete' } }); assert.equal(M['s5-fu'](), true);
  w(path.join(nightDir, 'out', 'g-full1.json'), { header: { status: 'complete' } }); assert.equal(M['s5-full'](), false);
  w(path.join(nightDir, 'out', 'g-full2.json'), { header: { status: 'complete' } }); assert.equal(M['s5-full'](), true);
  w(path.join(nightDir, 'blind', 'KEY.json'), {}); assert.equal(M['s6-export'](), true);
  w(path.join(nightDir, 'grade', 'order.json'), ['ccc']); assert.equal(M['s6-grade'](), false); w(path.join(nightDir, 'grade', 'verdicts', 'ccc.json'), {}); assert.equal(M['s6-grade'](), true);
  w(path.join(nightDir, 'tally-g.json'), {}); assert.equal(M['s6-tally'](), true);
});

test('NIGHT\\grade\\run-graders.mjs is a verbatim copy of fu\\grade\\run-graders.mjs', () => {
  const a = fs.readFileSync(path.join(NIGHT, 'grade', 'run-graders.mjs')), b = fs.readFileSync(path.join(NIGHT, '..', 'fu', 'grade', 'run-graders.mjs'));
  assert.ok(a.equals(b));
});
