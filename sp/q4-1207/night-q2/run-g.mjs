// q4-1207 night: arm G (the 'B' slot of env-g.mjs = GSQ-RCO Q2_K_XL on llama-server b13016), PREREG-gsq. Prints numbers only, never text.
//   node run-g.mjs --gate0   Gate 0: stop other models, make sure Broadcast runs (start it if not, stop it again afterwards),
//                            run the camera reader, load G, warm up, answer the first 10 b1 questions; out/gate0.json:
//                            verdict PASS (on GPU, peak <= 15,360 MiB, all 10 ok, Broadcast effect 'on'), FAIL (measured) or INCONCLUSIVE
//                            (measurement unavailable; retried once). PASS and FAIL are final.
//   node run-g.mjs --fu      step 5: 31 follow-ups x 4 runs, each a fresh load -> out/g-fu1..4.json   (same header/void/rerun-once as fu/run-fu.mjs)
//   node run-g.mjs --full    step 6: all 126 questions x 2 runs (repeat 1 and 3; rosterOrder as on 7 Dec) -> out/g-full1..2.json
// Every mode skips what is already complete. --fu and --full refuse when out/gate0.json is missing or did not pass.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const H = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/q4-1206/harness';
export const GATE0_MAX_MIB = 15360;   // PREREG-gsq Gate 0: 16,384 MiB card minus 1 GiB headroom
export const GATE0_N = 10;
export const SAMPLER_MIN_RISE_MIB = 11124;   // Q2_K_XL: 12.96e9 B on GPU / 1048576 * 0.9 (IQ3_XXS arm used 12042)
export const FU_RUNS = [1, 2, 3, 4].map((k) => ({ k, repeat: k, id: `g-fu${k}` }));
export const FULL_RUNS = [{ k: 1, repeat: 1, id: 'g-full1' }, { k: 2, repeat: 3, id: 'g-full2' }];   // 7 Dec: Qwen4 r1 and r3
const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

export function parseMode(argv) {
  const modes = ['gate0', 'fu', 'full'].filter((m) => argv.includes(`--${m}`));
  if (modes.length !== 1 || argv.some((a) => !['--gate0', '--fu', '--full'].includes(a))) throw new Error('usage: node run-g.mjs --gate0 | --fu | --full');
  return modes[0];
}

export function requireGate0(outDir) {
  const f = path.join(outDir, 'gate0.json');
  if (!fs.existsSync(f)) throw new Error(`REFUSED: ${f} missing (run --gate0 first)`);
  let g; try { g = J(f); } catch { throw new Error(`REFUSED: ${f} unreadable`); }
  if (g.pass !== true) throw new Error('REFUSED: Gate 0 not passed (gate0.json pass is not true); steps 5-6 are skipped by PREREG-gsq');
}
export const guardMode = (mode, outDir) => { if (mode !== 'gate0') requireGate0(outDir); };

// The ids each mode asks, and the count PREREG-gsq fixes for it.
export function selectRosters(all, mode) {
  const want = { gate0: GATE0_N, fu: 31, full: 126 }[mode];
  if (!want) throw new Error(`unknown mode ${mode}`);
  const pick = { gate0: (r, v) => (r === 'b1' ? v.ids.slice(0, GATE0_N) : []), fu: (r, v) => v.ids.filter((id) => /F$/.test(id)), full: (r, v) => v.ids }[mode];
  const rosters = Object.fromEntries(Object.entries(all).map(([r, v]) => [r, { ...v, ids: pick(r, v) }]));
  const n = Object.values(rosters).reduce((a, v) => a + v.ids.length, 0);
  if (n !== want) throw new Error(`REFUSED: ${n} items for --${mode}, PREREG-gsq says ${want}`);
  return { rosters, n };
}
export function checkPrompts(rosters, prompts) {
  for (const [r, v] of Object.entries(rosters)) for (const id of v.ids) if (!prompts[r]?.[id]?.system || !prompts[r]?.[id]?.user) throw new Error(`REFUSED: no recorded prompt for ${r}:${id}`);
}

// the harness thermal rule as in run-fu.mjs: wait up to 3 min above 75 C; 90 C voids the run
function makeCtx(env) {
  let hot = false;
  const beforeQuestion = async () => {
    const t0 = Date.now(); let t = env.gpuTempC();
    while (t > 75 && t < 90 && Date.now() - t0 < 180000) { await env.sleep(3000); t = env.gpuTempC(); }
    if (!(t < 90)) hot = true;
    return { startTemp: t, waitedMs: Date.now() - t0 };
  };
  const guard = () => (hot ? { kind: 'external', cause: 'thermal' } : env.wowRunning() ? { kind: 'external', cause: 'wow' } : null);
  return { ctx: { guard, timeUp: () => false, beforeQuestion, cpu: () => env.cpuPct(), withFps: null }, reset: () => { hot = false; } };
}
const bad = (recs) => ({ notOk: recs.filter((r) => r.status !== 'ok').length, holes: recs.filter((r) => !String(r.spoken ?? '').trim()).length });

// ---- Gate 0 ------------------------------------------------------------------------------------------------------------------------
// verdict FAIL = measured (weights off the GPU, peak over the limit with a working sampler, a request failed): final.
// verdict INCONCLUSIVE = the measurement itself did not happen (Broadcast/camera/effect not available, sampler empty or NaN, load threw,
// thermal or other void): retried once, fresh (models stopped again); a second INCONCLUSIVE is recorded as such. PASS and FAIL are the only final markers.
// Like q4-1206 runner.mjs ensureBroadcast + guard: a camera reader runs from before the load until the end (without a consumer Broadcast idles
// its effects), the guard voids on Broadcast or camera dying or the effect going 'off', and PASS needs effectState 'on' at the end.
async function gate0Attempt({ env }) {
  const g = { startedAt: new Date().toISOString(), maxMiB: GATE0_MAX_MIB, n: GATE0_N, broadcastStarted: false, fail: [], inconclusive: [] };
  const { ctx, reset } = makeCtx(env);
  const ext = (cause) => ({ kind: 'external', cause });
  const guard = () => ctx.guard() ?? (!env.broadcastAlive() ? ext('broadcast') : !env.cameraAlive() ? ext('broadcast-camera') : env.effectState() === 'off' ? ext('broadcast-effect') : null);
  let cameraStarted = false;
  try {
    while (env.wowRunning()) { env.log(`${new Date().toISOString()} wait-wow`); await env.sleep(60000); }
    await env.stopBonsai(); await env.unloadQwen();
    if (!env.broadcastAlive()) { g.broadcastStarted = true; if (!(await env.startBroadcast())) g.inconclusive.push('Broadcast did not start'); }
    if (!g.inconclusive.length) { cameraStarted = true; await env.cameraStart(); if (!env.cameraAlive()) g.inconclusive.push('camera reader did not start'); }
    if (!g.inconclusive.length) {
      env.startSampler();
      const base = env.gpuMemMB(); g.baselineMiB = Number.isFinite(base) ? base : null;   // after the verified unload, right before the load
      const since = env.now(); reset();
      const lm = await env.loadModel('B');
      g.loadMs = lm.ms; g.onGpu = lm.onGpu;
      const post = env.gpuMemMB(); g.postLoadMiB = Number.isFinite(post) ? post : null;   // one-off read, independent of the sampler
      g.warmMs = await env.warmup('B');
      const res = await env.runBlock({ no: 0, mode: 'NAT', model: 'B', repeat: 1 }, { ...ctx, guard, block: { no: 0 } });
      g.peakMiB = env.gpuPeakMB(since); g.effectState = env.effectState();
      g.n = res.records.length; g.statuses = res.records.map((r) => r.status); g.firstWordMs = res.records.map((r) => r.ttft ?? null);
      const notOk = g.statuses.filter((s) => s !== 'ok').length;
      if (g.onGpu !== true) g.fail.push('load check: weights not fully on the GPU (onGpu false)');
      if (!Number.isFinite(g.peakMiB)) g.inconclusive.push('peak GPU memory not measured (sampler logged nothing)');
      else if (g.peakMiB > GATE0_MAX_MIB) g.fail.push(`peak ${g.peakMiB} MiB > ${GATE0_MAX_MIB}`);
      // a sampler that died mid-run leaves a peak near the baseline: the peak must cover the one-off post-load reading and a plausible rise
      // (0.9 x the ~13,380 MiB rise of a correct load = 12,042 MiB, as the load check)
      else if (g.postLoadMiB === null || g.peakMiB < g.postLoadMiB || (g.baselineMiB !== null && g.peakMiB < g.baselineMiB + SAMPLER_MIN_RISE_MIB)) g.inconclusive.push(`sampler-incomplete: peak ${g.peakMiB} MiB vs post-load ${g.postLoadMiB} and baseline ${g.baselineMiB} + ${SAMPLER_MIN_RISE_MIB}`);
      if (g.effectState !== 'on') g.inconclusive.push(`Broadcast effect state ${g.effectState} at the end (eye contact not confirmed on)`);
      if (res.voided) g.inconclusive.push(`block void: ${res.voided.kind}-${res.voided.cause ?? ''}`);
      else if (res.records.length !== GATE0_N) g.inconclusive.push(`${res.records.length} records, expected ${GATE0_N}`);
      else if (notOk) g.fail.push(`${notOk} of ${res.records.length} requests not ok (status)`);
    }
  } catch (e) { g.inconclusive.push(`error: ${String(e.message).slice(0, 200)}`); }
  finally {
    try { await env.stopBonsai(); } catch { /* best effort */ }
    try { env.stopSampler(); } catch { /* best effort */ }
    try { if (cameraStarted) await env.cameraStop(); } catch { /* best effort */ }
    if (g.broadcastStarted) await env.stopBroadcast();   // only a Broadcast this attempt started
  }
  g.verdict = g.fail.length ? 'FAIL' : g.inconclusive.length ? 'INCONCLUSIVE' : 'PASS';
  g.reasons = [...g.fail, ...g.inconclusive]; g.endedAt = new Date().toISOString();
  return g;
}

export async function runGate0({ env, outDir }) {
  const f = path.join(outDir, 'gate0.json');
  try {
    const old = fs.existsSync(f) ? J(f) : null;
    if (old && (old.verdict === 'PASS' || old.verdict === 'FAIL' || (old.verdict === undefined && old.pass === true))) return { pass: old.pass === true, verdict: old.verdict ?? 'PASS', skipped: true };
  } catch { /* unreadable: run again */ }
  const attempts = [];
  for (let i = 0; i < 2; i++) {
    const a = await gate0Attempt({ env }); attempts.push(a);
    env.log(`${a.endedAt} gate0 attempt ${i + 1} ${a.verdict} peak=${a.peakMiB ?? 'n/a'} base=${a.baselineMiB ?? 'n/a'} onGpu=${a.onGpu} effect=${a.effectState ?? 'n/a'}${a.reasons.length ? ' ' + a.reasons.join('; ') : ''}`);
    if (a.verdict !== 'INCONCLUSIVE') break;
  }
  const last = attempts.at(-1);
  const g = { ...last, pass: last.verdict === 'PASS', attempts: attempts.map((a) => ({ verdict: a.verdict, reasons: a.reasons })) };
  delete g.fail; delete g.inconclusive;
  fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(f, JSON.stringify(g, null, 1));
  return g;
}


// ---- fu / full ---------------------------------------------------------------------------------------------------------------------
export async function runSet({ env, outDir, runs, nItems }) {
  const { ctx, reset } = makeCtx(env);
  async function runOnce({ id, repeat }, attempt) {
    while (env.wowRunning()) { env.log(`${new Date().toISOString()} wait-wow`); await env.sleep(60000); }
    await env.stopBonsai(); await env.unloadQwen(); reset();
    const header = { id, model: 'B', repeat, kind: 'NAT-quality', attempt, startedAtMs: Date.now() };
    const lm = await env.loadModel('B');
    header.loadMs = lm.ms; header.onGpu = lm.onGpu; header.warmMs = await env.warmup('B');
    const k = Number(id.replace(/\D+/g, '')) || 0;
    const res = await env.runBlock({ no: k, mode: 'NAT', model: 'B', repeat }, { ...ctx, block: { no: k } });
    const b = bad(res.records);
    header.status = res.voided ? `void-${res.voided.kind}-${res.voided.cause ?? ''}` : res.records.length !== nItems ? 'short' : b.notOk > 2 || b.holes > 2 ? 'void-quality' : 'complete';
    Object.assign(header, b, { n: res.records.length, endedAtMs: Date.now(), durMin: +((Date.now() - header.startedAtMs) / 60000).toFixed(1) });
    env.writeBlock(id, header, res.records);
    env.log(`${new Date().toISOString()} ${id} G r${repeat} a${attempt} ${header.status} n=${header.n} notOk=${b.notOk} holes=${b.holes} load=${lm.ms} onGpu=${lm.onGpu} min=${header.durMin}`);
    return header.status === 'complete';
  }
  const out = [];
  for (const run of runs) {
    const f = path.join(outDir, `${run.id}.json`);
    let complete = false; try { complete = fs.existsSync(f) && J(f).header.status === 'complete'; } catch { /* unreadable: run again */ }
    if (complete) { env.log(`skip ${run.id} (complete)`); out.push({ id: run.id, status: 'skipped' }); continue; }
    if ((await runOnce(run, 1)) || (await runOnce(run, 2))) out.push({ id: run.id, status: 'complete' });
    else { env.log(`${run.id} INCONCLUSIVE (voided twice)`); out.push({ id: run.id, status: 'INCONCLUSIVE' }); }
  }
  return out;
}

// ---- main (real run; the controller starts it) ------------------------------------------------------------------------------------
export async function main(argv) {
  const mode = parseMode(argv), outDir = path.join(HERE, 'out');
  guardMode(mode, outDir);
  const imp = (p) => import(pathToFileURL(path.join(H, p)).href);
  const { makeRealEnv } = await import(pathToFileURL(path.join(HERE, 'env-g.mjs')).href);
  const { loadAppChain } = await imp('lib/app-chain.mjs');
  const { rosters, n } = selectRosters(J(path.join(H, 'data', 'roster.json')), mode);
  const prompts = Object.fromEntries(['b1', 'h40d', 's50m'].map((r) => [r, J(path.join(H, 'data', `prompts.${r}.json`))]));
  checkPrompts(rosters, prompts);
  const env = makeRealEnv({ root: HERE, rosters, prompts, chain: await loadAppChain(), stopAtMs: Date.now() + 12 * 3600000 });
  let ok;
  try {
    if (mode === 'gate0') ok = (await runGate0({ env, outDir })).pass;
    else ok = (await runSet({ env, outDir, runs: mode === 'fu' ? FU_RUNS : FULL_RUNS, nItems: n })).every((r) => r.status !== 'INCONCLUSIVE');
  } finally { await env.stopBonsai(); env.stopSampler(); }
  env.log(`${new Date().toISOString()} G ${mode} DONE ok=${ok}`);
  return ok;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exit((await main(process.argv.slice(2))) ? 0 : 1); } catch (e) { console.error(String(e.message)); process.exit(2); }
}
