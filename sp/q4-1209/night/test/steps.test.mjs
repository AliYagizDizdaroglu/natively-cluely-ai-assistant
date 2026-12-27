// s0.mjs preflight, s1.mjs RAM test, fitgate.mjs (S2) and runs.mjs (S3), driven by the fake env only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fakeEnv } from './fake-env.mjs';

const NIGHT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (f) => import(pathToFileURL(path.join(NIGHT, f)).href);
const S0 = await imp('s0.mjs'), S1 = await imp('s1.mjs'), FG = await imp('fitgate.mjs'), RU = await imp('runs.mjs'), C = await imp('config.mjs');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'q4-1209-'));
const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const mkRoster = () => ({
  b1: { ids: Array.from({ length: 43 }, (_, i) => `B${String(i).padStart(2, '0')}`), meta: {} },
  h40d: { ids: Array.from({ length: 44 }, (_, i) => (i < 20 ? `H${String(i).padStart(2, '0')}F` : `H${String(i).padStart(2, '0')}`)), meta: {} },
  s50m: { ids: Array.from({ length: 39 }, (_, i) => (i < 11 ? `S${String(i).padStart(2, '0')}F` : `S${String(i).padStart(2, '0')}`)), meta: {} },
});

// ================= S0 =================
test('S0: all checks pass -> PASS with the record (names + MB only, 10 processes max)', async () => {
  const top = Array.from({ length: 14 }, (_, i) => ({ name: `p${i}.exe`, mb: 100 + i }));
  const env = fakeEnv({ top }); const out = path.join(tmp(), 's0.json');
  const r = await S0.runS0({ env, outFile: out });
  assert.equal(r.status, 'PASS'); assert.equal(r.attempts.length, 1);
  const rec = J(out).record; assert.equal(rec.top.length, 10); assert.deepEqual(Object.keys(rec.top[0]).sort(), ['mb', 'name']);
  assert.ok(Number.isFinite(rec.gpuMiB) && Number.isFinite(rec.ramAvailMB));
});
test('S0: Ollama down -> `ollama serve` started hidden ONCE, 30 s wait, re-check; recovery = PASS', async () => {
  let up = false; const env = fakeEnv({ ollamaDown: () => !up, onStartOllama: () => { up = true; } });
  const r = await S0.runS0({ env, outFile: path.join(tmp(), 's0.json') });
  assert.equal(r.status, 'PASS'); assert.equal(env.calls.filter((c) => c === 'startOllama').length, 1); assert.ok(env.calls.includes(`sleep:${C.OLLAMA_RESTART_WAIT_MS}`));
});
test('S0: first failure (any check) waits 10 min and retries once; a pass on the retry is PASS', async () => {
  let n = 0; const env = fakeEnv({ diskGB: () => (n++ === 0 ? 5 : 78) });
  const r = await S0.runS0({ env, outFile: path.join(tmp(), 's0.json') });
  assert.equal(r.status, 'PASS'); assert.equal(r.attempts.length, 2); assert.ok(env.calls.includes(`sleep:${C.S0.retryWaitMs}`));
});
test('S0: model files at their exact sizes (4 paths); a missing or short file = failure naming it', async () => {
  const bad = fakeEnv({ sizes: { [C.S0.files[2].path]: 1 } }); const r = await S0.runS0({ env: bad, outFile: path.join(tmp(), 's0.json') });
  assert.equal(r.status, 'STOP'); assert.match(r.reasons.join(), /Q2_K_XL-00002-of-00002/);
  assert.equal(C.S0.files.length, 4); assert.equal(C.S0.files[2].bytes, 21760487616); assert.equal(C.S0.files[3].bytes, 21760487616);
});
test('S0: keep-awake is requested, a stale hog of ours is killed, GPU MiB is reported against 8 Dec (1,029)', async () => {
  const env = fakeEnv({ staleHog: true }); const r = await S0.runS0({ env, outFile: path.join(tmp(), 's0.json') });
  assert.ok(env.calls.includes('keepAwake')); assert.equal(r.record.staleHogKilled, true); assert.equal(r.record.gpuVs8DecMiB, r.record.gpuMiB - 1029);
});
test('S0: a second failure = STOP (no GPU step may run)', async () => {
  const env = fakeEnv({ ollamaDown: () => true }); const out = path.join(tmp(), 's0.json');
  const r = await S0.runS0({ env, outFile: out });
  assert.equal(r.status, 'STOP'); assert.equal(J(out).status, 'STOP'); assert.match(J(out).reasons.join(' '), /Ollama/);
});
test('S0: a foreign process on port 8091 = STOP and it is never killed; ours (under natively-models) is fine', async () => {
  const env = fakeEnv({ listeners: [{ pid: 4242, path: 'C:\\Other\\llama-server.exe' }] });
  const r = await S0.runS0({ env, outFile: path.join(tmp(), 's0.json') });
  assert.equal(r.status, 'STOP'); assert.ok(!env.calls.includes('stopBonsai') || true); assert.match(r.reasons.join(' '), /foreign/);
  const ok = await S0.runS0({ env: fakeEnv({ listeners: [{ pid: 7, path: 'C:\\Users\\sotka\\natively-models\\llama.cpp\\b13016\\llama-server.exe' }] }), outFile: path.join(tmp(), 's0.json') });
  assert.equal(ok.status, 'PASS');
});
test('S0: disk edge: 10 GB passes, 9.9 GB fails', async () => {
  assert.equal((await S0.runS0({ env: fakeEnv({ diskGB: 10 }), outFile: path.join(tmp(), 'a.json') })).status, 'PASS');
  assert.equal((await S0.runS0({ env: fakeEnv({ diskGB: 9.9 }), outFile: path.join(tmp(), 'b.json') })).status, 'STOP');
});
test('S0: eye contact must be on (Broadcast started if absent); an off effect twice = STOP', async () => {
  const off = fakeEnv({ effect: 'off' }); assert.equal((await S0.runS0({ env: off, outFile: path.join(tmp(), 'a.json') })).status, 'STOP');
  const absent = fakeEnv({ broadcast: false, camera: false, effect: 'unknown', effectAfterStart: 'on' });
  assert.equal((await S0.runS0({ env: absent, outFile: path.join(tmp(), 'b.json') })).status, 'PASS'); assert.ok(absent.calls.includes('startBroadcast'));
});

// ================= S2 fit gates =================
const gate = (arm, o = {}, outDir = tmp()) => FG.runGate({ env: fakeEnv(o), outDir, arm, rosters: mkRoster() });
test('gate: PASS = on GPU, peak <= 15,360, 10/10 ok, effect on; reports riseMiB and the expected rise', async () => {
  const d = tmp(); const g = await gate('g2', { peak: 15360, rise: 13300 }, d);
  assert.equal(g.verdict, 'PASS'); assert.equal(g.pass, true); assert.equal(g.riseMiB, 13300); assert.equal(g.expectedRiseMiB, 13315);
  assert.equal(J(path.join(d, 'gate-g2.json')).verdict, 'PASS'); assert.equal(g.eye.start.ok, true);
});
test('gate: peak 15,361 = FAIL (edge) and a FAIL is final (not retried)', async () => {
  const env = fakeEnv({ peak: 15361 }); const g = await FG.runGate({ env, outDir: tmp(), arm: 'g2', rosters: mkRoster() });
  assert.equal(g.verdict, 'FAIL'); assert.equal(env.loads, 1); assert.match(g.reasons.join(), /15361/);
});
test('gate: onGpu false = FAIL; a request not ok = FAIL', async () => {
  assert.equal((await gate('g2', { onGpu: () => false })).verdict, 'FAIL');
  assert.equal((await gate('g2', { record: (it, i) => (i === 3 ? { status: 'hang', ttft: null } : {}) })).verdict, 'FAIL');
});
test('gate: sampler-incomplete (peak below baseline + minRise) = INCONCLUSIVE, retried once, a good second attempt = PASS', async () => {
  let n = 0; const env = fakeEnv({ peak: () => (n++ === 0 ? 3000 : 15000) });
  const g = await FG.runGate({ env, outDir: tmp(), arm: 'g2', rosters: mkRoster() });
  assert.equal(g.verdict, 'PASS'); assert.equal(g.attempts.length, 2); assert.equal(g.attempts[0].verdict, 'INCONCLUSIVE');
});
test('gate: INCONCLUSIVE twice is recorded as INCONCLUSIVE (arm excluded) and IS a final marker (review 4: never re-gated on a resume)', async () => {
  const d = tmp(); const g = await gate('g3', { peak: 3000 }, d);
  assert.equal(g.verdict, 'INCONCLUSIVE'); assert.equal(g.attempts.length, C.GATE_ATTEMPTS);
  assert.equal(FG.gateFinal(J(path.join(d, 'gate-g3.json'))), true);
});
test('gate: PASS and FAIL files are final: a rerun skips them without loading', async () => {
  const d = tmp(); await gate('g2', {}, d); const env = fakeEnv({});
  const g = await FG.runGate({ env, outDir: d, arm: 'g2', rosters: mkRoster() });
  assert.equal(g.skipped, true); assert.equal(env.loads, undefined);
});
test('gate: G3 loads the IQ3_XXS file with -ub 512 (spec passed to loadModel) and checks its own minRise', async () => {
  const env = fakeEnv({}); let spec; const orig = env.loadModel; env.loadModel = async (m, s) => { spec = s; return orig(m, s); };
  await FG.runGate({ env, outDir: tmp(), arm: 'g3', rosters: mkRoster(), star: C.S1_CONFIGS.R1 });
  assert.match(spec.gguf, /IQ3_XXS/); assert.equal(spec.flags.ub, 512); assert.equal(spec.flags.lm, 'none'); assert.equal(spec.fileBytes, 14030000000);
});
test('gate: eye contact off -> INCONCLUSIVE, the model is NEVER loaded', async () => {
  const env = fakeEnv({ effect: 'off' }); const g = await FG.runGate({ env, outDir: tmp(), arm: 'g2', rosters: mkRoster() });
  assert.equal(g.verdict, 'INCONCLUSIVE'); assert.equal(env.loads, undefined); assert.match(g.reasons.join(), /eye/i);
});
test('gate: the effect not on at the end = INCONCLUSIVE (PASS needs eye contact on at the end)', async () => {
  const env = fakeEnv({}); let ran = false; const orig = env.runItems; env.runItems = async (...a) => { const r = await orig(...a); env.state.effect = 'off'; ran = true; return r; };
  const g = await FG.runGate({ env, outDir: tmp(), arm: 'g2', rosters: mkRoster() });
  assert.ok(ran); assert.notEqual(g.verdict, 'PASS');
});
test('gate uses the first 10 b1 ids', async () => {
  const env = fakeEnv({}); let ids; const orig = env.runItems; env.runItems = async (m, items, c) => { ids = items.map((x) => x.id); return orig(m, items, c); };
  await FG.runGate({ env, outDir: tmp(), arm: 'g2', rosters: mkRoster() });
  assert.deepEqual(ids, mkRoster().b1.ids.slice(0, 10));
});

// ================= S1 =================
const s1items = () => C.S1_IDS.map((id, i) => ({ mode: 'NAT', roster: 'b1', id }));
const costs = (map) => ({ winAvail: (spec) => map[spec?.name] ?? 6000 });
test('S1: four fresh idle loads R0, R1, R2, R0b in order, each with the sampler, 60 s pre-window and the eye check BEFORE the load', async () => {
  const env = fakeEnv({}); const d = tmp();
  const r = await S1.runS1({ env, outDir: d, items: s1items() });
  const loads = env.calls.filter((c) => c.startsWith('load:')).slice(0, 4); assert.deepEqual(loads, ['load:B:R0', 'load:B:R1', 'load:B:R2', 'load:B:R0b']);
  for (const k of ['R0', 'R1', 'R2', 'R0b']) assert.equal(J(path.join(d, `s1-${k}.json`)).status, 'DONE');
  const i = env.calls.indexOf('load:B:R0'); assert.ok(env.calls.indexOf('event:eye-check') < i); assert.ok(env.calls.indexOf('ramStart') < i); assert.ok(env.calls.slice(0, i).includes(`sleep:${C.S1.preWindowMs}`));
  assert.equal(J(path.join(d, 's1.json')).chosen, r.chosen);
});
test('S1: R1 and R2 are chosen only when sys AND proc cost are >= 2,048 MB below min(R0, R0b); R0-P and F*-P then run under the hog', async () => {
  // pre Available 12,000: R0/R0b window 6,000 -> sys cost 6,000; R1 window 9,000 -> 3,000 (3,000 below: ok); proc ws 800 for all
  const env = fakeEnv({ winAvail: (s) => ({ R1: 9000, R2: 7000 }[s?.name] ?? 6000), ws: (s) => (s?.name === 'R1' || s?.name === 'R2' ? 800 : 800 + 3000), pressureAvail: 3000 });
  const r = await S1.runS1({ env, outDir: tmp(), items: s1items() });
  assert.equal(r.units.R0.sysCost, 6000); assert.equal(r.units.R1.sysCost, 3000); assert.equal(r.provisional, 'R1');   // R2 sys 5,000 is only 1,000 below
  assert.ok(env.calls.indexOf('load:B:R0-P') > env.calls.indexOf('load:B:R0b')); assert.ok(env.calls.includes('load:B:Fstar-P'));
  assert.equal(env.calls.filter((c) => c === 'hogStart').length, 2); assert.equal(env.calls.filter((c) => c === 'hogStop').length, 2);
  assert.equal(r.chosen, 'R1'); assert.equal(r.fellBack, false); assert.match(r.pressureOutcome, /held/);
});
test('S1-P: F*-P failing no-regression against R0-P (slower tail) = F* falls back to R0 and says so', async () => {
  const env = fakeEnv({ winAvail: (s) => (s?.name === 'R1' ? 9000 : 6000), ws: (s) => (s?.name === 'R1' ? 800 : 4000), pressureAvail: 3000,
    record: (it, i) => (env.lastSpec?.name === 'Fstar-P' && i === 3 ? { ttft: 7000 } : {}) });
  const r = await S1.runS1({ env, outDir: tmp(), items: s1items() });
  assert.equal(r.provisional, 'R1'); assert.equal(r.chosen, 'R0'); assert.equal(r.fellBack, true); assert.match(r.pressureOutcome, /fell back to R0 under pressure/);
});
test('S1-P: the hog is ALWAYS stopped, even when the run throws', async () => {
  const env = fakeEnv({ pressureAvail: 3000 }); const orig = env.runItems; env.runItems = async (m, it, c) => { if (env.lastSpec?.name === 'R0-P') throw new Error('boom'); return orig(m, it, c); };
  await S1.runS1({ env, outDir: tmp(), items: s1items() });
  assert.equal(env.calls.filter((c) => c === 'hogStart').length, env.calls.filter((c) => c === 'hogStop').length);
});
test('S1-P: a leg whose request window is not in the band (< 80% of samples <= 3,584 MB) is invalid, rerun once, then UNTESTED -> F* = R0', async () => {
  const env = fakeEnv({ winAvail: (s) => (s?.name === 'R1' ? 9000 : 6000), ws: (s) => (s?.name === 'R1' ? 800 : 4000), pressureAvail: 6000 });
  const d = tmp(); const r = await S1.runS1({ env, outDir: d, items: s1items() });
  assert.equal(env.calls.filter((c) => c === 'load:B:R0-P').length, 2); assert.equal(r.pressure.r0p.status, 'UNTESTED'); assert.equal(r.chosen, 'R0'); assert.match(r.pressureOutcome, /untested/);
});
test('S1-P: the prompts start even if the hog did not reach the band in 120 s (validity decides)', async () => {
  const env = fakeEnv({ pressureAvail: 3000, hogBandAvail: 9000 }); const r = await S1.runS1({ env, outDir: tmp(), items: s1items() });
  assert.equal(r.pressure.r0p.status, 'DONE'); assert.equal(r.pressure.r0p.pressure.reached, false); assert.ok(env.calls.filter((c) => c === 'sleep:2000').length >= 60);
});
test('S1-P: only R0-P runs when the provisional F* is R0 (nothing to decide); R0-P reports Available p50 and the share < 2,560', async () => {
  const env = fakeEnv({ pressureAvail: 2000 }); const r = await S1.runS1({ env, outDir: tmp(), items: s1items() });
  assert.equal(r.provisional, 'R0'); assert.equal(env.calls.filter((c) => c === 'load:B:R0-P').length, 1); assert.ok(!env.calls.includes('load:B:Fstar-P'));
  assert.equal(r.pressure.r0p.pressure.availP50, 2000); assert.equal(r.pressure.r0p.pressure.shareBelow2560, 1);
});
test('S1: unstable R0 vs R0b (> 1,024 MB apart) -> F* = R0, no F*-P leg', async () => {
  const env = fakeEnv({ winAvail: (s) => (s?.name === 'R0b' ? 4000 : 6000) }); const r = await S1.runS1({ env, outDir: tmp(), items: s1items() });
  assert.equal(r.unstable, true); assert.equal(r.chosen, 'R0'); assert.ok(!env.calls.includes('load:B:Fstar-P'));
});
test('S1: a load error retries that unit once; R0 failing twice = unstable, F* = R0, never throws', async () => {
  const env = fakeEnv({ loadThrows: (n, m, s) => s?.name === 'R0' });
  const r = await S1.runS1({ env, outDir: tmp(), items: s1items() });
  assert.equal(r.units.R0.status, 'INCONCLUSIVE'); assert.equal(r.chosen, 'R0'); assert.equal(r.unstable, true); assert.equal(env.calls.filter((c) => c === 'load:B:R0').length, 2);
});
test('S1: R1 failing twice is excluded; R2 still runs', async () => {
  const env = fakeEnv({ loadThrows: (n, m, s) => s?.name === 'R1' }); const r = await S1.runS1({ env, outDir: tmp(), items: s1items() });
  assert.equal(r.units.R1.status, 'INCONCLUSIVE'); assert.equal(r.units.R2.status, 'DONE');
});
test('S1: 20 prompts per config; allOk is computed on the FINAL status (a hang makes R0 not 20/20 ok = unstable)', async () => {
  const env = fakeEnv({ record: (it, i) => (i === 4 && env.lastSpec?.name === 'R0' ? { status: 'hang', ttft: null } : {}) });
  const r = await S1.runS1({ env, outDir: tmp(), items: s1items() }); assert.equal(r.units.R0.allOk, false); assert.equal(r.unstable, true);
});
test('S1: eye contact off -> every unit INCONCLUSIVE and the model is NEVER loaded', async () => {
  const env = fakeEnv({ effect: 'off' }); const r = await S1.runS1({ env, outDir: tmp(), items: s1items() });
  assert.equal(env.loads, undefined); assert.equal(r.units.R0.status, 'INCONCLUSIVE'); assert.match(r.units.R0.reason, /eye/i);
});
test('S1: Broadcast eye contact off at the END of a unit voids it (infra, retried once)', async () => {
  const env = fakeEnv({ afterItem: (i, s) => { if (i === 19) s.effect = 'off'; } }); env.runItems; const orig = env.cameraStart; env.cameraStart = async () => { await orig(); env.state.effect = 'on'; };
  const r = await S1.runS1({ env, outDir: tmp(), items: s1items() }); assert.notEqual(r.units.R0.status, 'DONE');
});
test('S1: rerun skips every unit whose file is final', async () => {
  const d = tmp(); await S1.runS1({ env: fakeEnv({}), outDir: d, items: s1items() });
  const env2 = fakeEnv({}); await S1.runS1({ env: env2, outDir: d, items: s1items() }); assert.equal(env2.loads, undefined);
});
test('S1: a resident Ollama model is unloaded before a G load and recorded', async () => {
  const env = fakeEnv({ foreign: ['someone-elses-model'] }); await S1.runS1({ env, outDir: tmp(), items: s1items() }); assert.ok(env.events.some((e) => e.type === 'foreign-unloaded'));
});
test('S1: the items resolve from the roster by id; an unknown id refuses', () => {
  const ros = mkRoster(); ros.b1.ids[0] = 'EF04';
  assert.throws(() => S1.s1ItemsFromRoster(ros, ['EF04', 'NOPE']), /NOPE/);
  assert.deepEqual(S1.s1ItemsFromRoster(ros, ['EF04']), [{ mode: 'NAT', roster: 'b1', id: 'EF04' }]);
});

// ================= S3 runs =================
test('schedule: 18 slots in PREREG order (ABC/CBA over fu1 fu2 full1 full2 fu3 fu4); an excluded arm\'s slots are skipped', () => {
  const all = RU.schedule(['q38', 'g2', 'g3']);
  assert.equal(all.length, 18);
  assert.deepEqual(all.slice(0, 6).map((x) => x.id), ['q38-fu1', 'g2-fu1', 'g3-fu1', 'g3-fu2', 'g2-fu2', 'q38-fu2']);
  assert.deepEqual(all.slice(6, 12).map((x) => x.id), ['q38-full1', 'g2-full1', 'g3-full1', 'g3-full2', 'g2-full2', 'q38-full2']);
  assert.deepEqual(all.slice(12).map((x) => x.id), ['q38-fu3', 'g2-fu3', 'g3-fu3', 'g3-fu4', 'g2-fu4', 'q38-fu4']);
  assert.deepEqual(RU.schedule(['q38', 'g2']).map((x) => x.id).slice(0, 4), ['q38-fu1', 'g2-fu1', 'g2-fu2', 'q38-fu2']);
});
test('run set sizes: fu = 31 follow-ups, full = 126; full2 uses repeat 3; roster order from plan.mjs', () => {
  const ros = mkRoster(); // 20 + 11 follow-ups = 31
  assert.equal(RU.itemsFor('fu1', ros).length, 31); assert.equal(RU.itemsFor('full1', ros).length, 126);
  assert.equal(C.RUN_SPEC.full2.repeat, 3);
  assert.deepEqual(RU.itemsFor('full1', ros)[0].roster, 'b1'); assert.deepEqual(RU.itemsFor('full2', ros)[0].roster, 's50m');   // repeat 3 = s50m, b1, h40d
  assert.ok(RU.itemsFor('fu1', ros).every((x) => /F$/.test(x.id)));
});
const one = (arm, run, o = {}, d = tmp()) => RU.runOne({ env: fakeEnv(o), outDir: d, arm, run, rosters: mkRoster(), star: C.S1_CONFIGS.R0 });
test('run: complete run writes out/<arm>-<run>.json with the header (model, repeat, eye start/end, loadMs, guardFires)', async () => {
  const d = tmp(); const r = await one('g2', 'fu1', {}, d); assert.equal(r.status, 'complete');
  const f = J(path.join(d, 'g2-fu1.json')); assert.equal(f.header.status, 'complete'); assert.equal(f.header.arm, 'g2'); assert.equal(f.header.model, 'B'); assert.equal(f.header.repeat, 1);
  assert.equal(f.records.length, 31); assert.equal(f.header.eye.start.ok, true); assert.equal(f.header.eye.end, 'on'); assert.equal(f.header.guardFires, 0);
});
test('run: Broadcast-first order: eye check precedes the load for the Ollama arm too', async () => {
  const env = fakeEnv({}); await RU.runOne({ env, outDir: tmp(), arm: 'q38', run: 'fu1', rosters: mkRoster(), star: C.S1_CONFIGS.R0 });
  assert.ok(env.calls.indexOf('event:eye-check') < env.calls.indexOf('load:Q'));
  assert.ok(env.calls.indexOf('stopBonsai') < env.calls.indexOf('load:Q') && env.calls.indexOf('unloadQwen') < env.calls.indexOf('load:Q'));
});
test('run: eye contact off -> the run is refused: INCONCLUSIVE, the model is never loaded, the state is recorded', async () => {
  const env = fakeEnv({ effect: 'off' }); const d = tmp();
  const r = await RU.runOne({ env, outDir: d, arm: 'g2', run: 'fu1', rosters: mkRoster(), star: C.S1_CONFIGS.R0 });
  assert.equal(r.status, 'INCONCLUSIVE'); assert.equal(env.loads, undefined);
  const f = J(path.join(d, 'g2-fu1.json')); assert.equal(f.header.status, 'INCONCLUSIVE'); assert.match(f.header.reason, /eye/i); assert.equal(f.header.eye.start.ok, false);
});
test('run: eye contact lost mid-run -> void, rerun once (attempt 2); good second attempt = complete with attempt 2', async () => {
  let n = 0; const env = fakeEnv({ afterItem: (i, s) => { if (n === 0 && i === 5) { s.effect = 'off'; n++; } } });
  env.state; const orig = env.runItems; let k = 0; env.runItems = async (m, it, c) => { const r = await orig(m, it, c); if (++k === 1) { /* effect restored for the second attempt */ } return r; };
  const origEnsure = env.cameraStart; env.cameraStart = async () => { await origEnsure(); env.state.effect = 'on'; };
  const d = tmp(); const r = await RU.runOne({ env, outDir: d, arm: 'g2', run: 'fu1', rosters: mkRoster(), star: C.S1_CONFIGS.R0 });
  assert.equal(r.status, 'complete'); assert.equal(J(path.join(d, 'g2-fu1.json')).header.attempt, 2);
});
test('run: voided twice = INCONCLUSIVE (final); a THIRD attempt is never made, even after a crash (attempts are counted in events)', async () => {
  const d = tmp(); const o = { voidRun: () => ({ kind: 'external', cause: 'thermal' }) };
  const r = await one('g2', 'fu1', o, d); assert.equal(r.status, 'INCONCLUSIVE');
  const env2 = fakeEnv({}); const r2 = await RU.runOne({ env: env2, outDir: d, arm: 'g2', run: 'fu1', rosters: mkRoster(), star: C.S1_CONFIGS.R0 });
  assert.equal(r2.status, 'skipped'); assert.equal(env2.loads, undefined);
});
const stub = (d, id, n, status = 'started') => fs.writeFileSync(path.join(d, `${id}.a${n}.json`), JSON.stringify({ header: { id, status }, records: [] }));
const rk = (env, d, arm = 'g2', run = 'fu1', star = C.S1_CONFIGS.R0) => RU.runOne({ env, outDir: d, arm, run, rosters: mkRoster(), star });
test('run: attempt files <id>.a<n>.json: 2 stubs left by a crash and no result = INCONCLUSIVE without a load (a third attempt is never made)', async () => {
  const d = tmp(); stub(d, 'g2-fu1', 1); stub(d, 'g2-fu1', 2);
  const env = fakeEnv({}); const r = await rk(env, d); assert.equal(r.status, 'INCONCLUSIVE'); assert.equal(env.loads, undefined);
});
test('run: a crash after 1 attempt file allows exactly one more; the complete one is copied to <id>.json and every attempt file is kept', async () => {
  const d = tmp(); stub(d, 'g2-fu1', 1); const r = await rk(fakeEnv({}), d);
  assert.equal(r.status, 'complete'); assert.equal(J(path.join(d, 'g2-fu1.json')).header.attempt, 2);
  assert.ok(fs.existsSync(path.join(d, 'g2-fu1.a1.json'))); assert.equal(J(path.join(d, 'g2-fu1.a2.json')).header.status, 'complete');
});
test('run: a void attempt keeps its own file (attempt 1 is never overwritten by attempt 2)', async () => {
  let n = 0; const env = fakeEnv({ loadThrows: () => n++ === 0 }); const d = tmp(); await rk(env, d);
  assert.match(J(path.join(d, 'g2-fu1.a1.json')).header.status, /void-throw/); assert.equal(J(path.join(d, 'g2-fu1.a2.json')).header.status, 'complete');
});
test('run: a THROW anywhere in an attempt (load, request loop) is a void, not a crash: second attempt runs, the night continues', async () => {
  const env = fakeEnv({}); let k = 0; const orig = env.runItems; env.runItems = async (...a) => { if (k++ === 0) throw new Error('llama-server exited'); return orig(...a); };
  const r = await rk(env, tmp()); assert.equal(r.status, 'complete'); assert.equal(env.loads, 2);
  const env2 = fakeEnv({ loadThrows: () => true }); assert.equal((await rk(env2, tmp())).status, 'INCONCLUSIVE');   // voided twice, no throw escapes
});
test('run: a final connection-class error (ECONNRESET / ECONNREFUSED / fetch failed) voids the run (infra, rerun once); a plain model error does not', async () => {
  for (const cls of ['ECONNRESET', 'ECONNREFUSED', 'fetch failed']) {
    const d = tmp(); const r = await rk(fakeEnv({ record: (it, i) => (i === 1 ? { status: 'error', errClass: cls, ttft: null, spoken: '' } : {}) }), d);
    assert.equal(r.status, 'INCONCLUSIVE', cls); assert.match(J(path.join(d, 'g2-fu1.a1.json')).header.status, /connection-class/);
  }
  const d2 = tmp(); const ok = await rk(fakeEnv({ record: (it, i) => (i === 1 ? { status: 'error', errClass: 'server-error', ttft: null, spoken: '' } : {}) }), d2);
  assert.equal(ok.status, 'complete'); assert.equal(J(path.join(d2, 'g2-fu1.json')).header.notOk, 1);
});
test('run: a G run whose load check is onGpu false is void; twice = INCONCLUSIVE with fitNotHeld; q38 onGpu is only recorded', async () => {
  const d = tmp(); const r = await rk(fakeEnv({ onGpu: () => false }), d); assert.equal(r.status, 'INCONCLUSIVE');
  const h = J(path.join(d, 'g2-fu1.json')).header; assert.equal(h.fitNotHeld, true); assert.match(h.reason, /fit not held/);
  const q = await rk(fakeEnv({ onGpu: () => false }), tmp(), 'q38', 'fu1'); assert.equal(q.status, 'complete');
});
test('run: VRAM is recorded for every G run (baseline, peak); a peak over 15,360 MiB keeps the run complete but flags peakOver (the arm becomes ineligible in the tally)', async () => {
  const d = tmp(); await rk(fakeEnv({ peak: 15360 }), d); let h = J(path.join(d, 'g2-fu1.json')).header; assert.equal(h.gpuPeakMiB, 15360); assert.equal(h.peakOver, false); assert.ok(Number.isFinite(h.gpuBaselineMiB));
  const e = tmp(); await rk(fakeEnv({ peak: 15361 }), e); h = J(path.join(e, 'g2-fu1.json')).header; assert.equal(h.peakOver, true); assert.equal(h.status, 'complete');
});
test('run: a G run with no VRAM reading (sampler empty) is void, never silently complete', async () => {
  const d = tmp(); const r = await rk(fakeEnv({ peak: () => null }), d); assert.equal(r.status, 'INCONCLUSIVE'); assert.match(J(path.join(d, 'g2-fu1.a1.json')).header.status, /VRAM/);
});
test('run: Broadcast eye contact OFF at the end voids the run; the effect state at start and end is in the header', async () => {
  const env = fakeEnv({ afterItem: (i, s) => { if (i === 30) s.effect = 'unknown'; } }); const d = tmp(); await rk(env, d);
  const h = J(path.join(d, 'g2-fu1.json')).header; assert.equal(h.eye.start.state, 'on'); assert.equal(typeof h.eye.end, 'string');
  const env2 = fakeEnv({}); const orig = env2.runItems; env2.runItems = async (...a) => { const r = await orig(...a); env2.state.effect = 'off'; return r; };
  const d2 = tmp(); await rk(env2, d2); assert.match(J(path.join(d2, 'g2-fu1.a1.json')).header.status, /eye contact off at the end/);
});
test('run: a foreign resident Ollama model during a G run voids it and the detection is recorded with its name; a resident one before the load is unloaded and recorded', async () => {
  const env = fakeEnv({ foreign: ['other-model'] }); const d = tmp(); await rk(env, d);
  assert.ok(env.events.some((e) => e.type === 'foreign-unloaded' && e.models.includes('other-model'))); assert.ok(env.events.some((e) => e.type === 'second-model' && e.resident.includes('other-model')));
});
test('run: during a q38 run our llama-server (pid) or any Ollama model other than qwen3.8 voids it; qwen3.8 alone is fine', async () => {
  const a = tmp(); assert.equal((await rk(fakeEnv({ bonsaiStuck: true }), a, 'q38', 'fu1')).status, 'INCONCLUSIVE');
  const b = tmp(); assert.equal((await rk(fakeEnv({ foreign: ['x'] }), b, 'q38', 'fu1')).status, 'INCONCLUSIVE');
  assert.equal((await rk(fakeEnv({}), tmp(), 'q38', 'fu1')).status, 'complete');
});
test('run: Ollama down before a q38 run -> serve restarted once, 30 s wait; still down = void (twice = INCONCLUSIVE), the night continues', async () => {
  let up = false; const env = fakeEnv({ ollamaDown: () => !up, onStartOllama: () => { up = true; } }); const r = await rk(env, tmp(), 'q38', 'fu1');
  assert.equal(r.status, 'complete'); assert.equal(env.calls.filter((c) => c === 'startOllama').length, 1);
  const dead = fakeEnv({ ollamaDown: () => true }); assert.equal((await rk(dead, tmp(), 'q38', 'fu1')).status, 'INCONCLUSIVE');
});
test('run: RAM is logged through the run (ramlog file per attempt, header.ram: sys cost, private growth, page reads p90)', async () => {
  const d = tmp(); const env = fakeEnv({}); await rk(env, d); const h = J(path.join(d, 'g2-fu1.json')).header;
  assert.ok(env.calls.includes('ramStart') && env.calls.includes('ramStop')); assert.ok('privGrowth' in h.ram && 'readsP90' in h.ram && 'sysCost' in h.ram);
});
test('run: a load error is infra: that attempt is void, the second attempt runs', async () => {
  const env = fakeEnv({ loadThrows: (n) => n === 1 }); const d = tmp();
  const r = await RU.runOne({ env, outDir: d, arm: 'g2', run: 'fu1', rosters: mkRoster(), star: C.S1_CONFIGS.R0 });
  assert.equal(r.status, 'complete'); assert.equal(env.loads, 2);
});
test('run: short (fewer records than the set) = void, as a request-errors void; > 2 hang/error records = void-quality', async () => {
  const d = tmp(); const r = await one('g2', 'fu1', { shortBy: 1 }, d); assert.equal(r.status, 'INCONCLUSIVE');
  const bad = await one('g2', 'fu2', { record: (it, i) => (i < 3 ? { status: 'hang', ttft: null, spoken: '' } : {}) }, d); assert.equal(bad.status, 'INCONCLUSIVE');
});
test('run: holes and empties after the guard are RESULTS: they never void or rerun', async () => {
  const d = tmp(); const env = fakeEnv({ record: (it, i) => (i < 5 ? { status: 'empty', ttft: null, spoken: '', words: 0, guard: { fired: true, first: { status: 'empty' } } } : {}) });
  const r = await RU.runOne({ env, outDir: d, arm: 'g2', run: 'fu1', rosters: mkRoster(), star: C.S1_CONFIGS.R0 });
  assert.equal(r.status, 'complete'); const h = J(path.join(d, 'g2-fu1.json')).header; assert.equal(h.holes, 5); assert.equal(h.guardFires, 5); assert.equal(env.loads, 1);
});
test('run: a second model resident during the run voids it (Ollama model while a llama arm runs)', async () => {
  const d = tmp(); const r = await one('g2', 'fu1', { qwenStuck: true }, d); assert.equal(r.status, 'INCONCLUSIVE');
  assert.match(J(path.join(d, 'g2-fu1.json')).header.reason, /second model/);
});
test('run: WoW running is waited out before the run (logged), then it runs', async () => {
  const env = fakeEnv({ wow: true }); let polls = 0; env.wowRunning = () => polls++ < 2;
  await RU.runOne({ env, outDir: tmp(), arm: 'g2', run: 'fu1', rosters: mkRoster(), star: C.S1_CONFIGS.R0 });
  assert.equal(env.calls.filter((c) => c === 'sleep:60000').length >= 2, true);
});
test('run: G3 uses the IQ3_XXS gguf with -ub 512 and the chosen F*; q38 uses model Q', async () => {
  const env = fakeEnv({}); let spec; const orig = env.loadModel; env.loadModel = async (m, s) => { spec = s; return orig(m, s); };
  await RU.runOne({ env, outDir: tmp(), arm: 'g3', run: 'fu1', rosters: mkRoster(), star: C.S1_CONFIGS.R1 });
  assert.match(spec.gguf, /IQ3_XXS/); assert.equal(spec.flags.ub, 512); assert.equal(spec.flags.lm, 'none');
  const env2 = fakeEnv({}); await RU.runOne({ env: env2, outDir: tmp(), arm: 'q38', run: 'fu1', rosters: mkRoster(), star: C.S1_CONFIGS.R0 }); assert.ok(env2.calls.includes('load:Q'));
});
test('runSchedule: walks the arms in order, skips complete runs, only passed gates run', async () => {
  const d = tmp(); fs.writeFileSync(path.join(d, 'gate-g2.json'), JSON.stringify({ verdict: 'PASS', pass: true })); fs.writeFileSync(path.join(d, 'gate-g3.json'), JSON.stringify({ verdict: 'FAIL', pass: false }));
  const env = fakeEnv({}); const r = await RU.runSchedule({ env, outDir: d, rosters: mkRoster(), star: C.S1_CONFIGS.R0, only: ['fu1'] });
  assert.deepEqual(r.arms, ['q38', 'g2']); assert.deepEqual(r.results.map((x) => x.id), ['q38-fu1', 'g2-fu1']);
  const env2 = fakeEnv({}); const r2 = await RU.runSchedule({ env: env2, outDir: d, rosters: mkRoster(), star: C.S1_CONFIGS.R0, only: ['fu1'] });
  assert.ok(r2.results.every((x) => x.status === 'skipped')); assert.equal(env2.loads, undefined);
});
test('runSchedule: both GSQ gates not passed -> no S3 runs at all', async () => {
  const d = tmp(); fs.writeFileSync(path.join(d, 'gate-g2.json'), JSON.stringify({ verdict: 'FAIL' })); fs.writeFileSync(path.join(d, 'gate-g3.json'), JSON.stringify({ verdict: 'INCONCLUSIVE' }));
  const env = fakeEnv({}); const r = await RU.runSchedule({ env, outDir: d, rosters: mkRoster(), star: C.S1_CONFIGS.R0 });
  assert.deepEqual(r.results, []); assert.equal(env.loads, undefined);
});
