// q4-1209 night S3: the comparison runs (PREREG rev1.1 S3). One model resident at a time (both runtimes stopped before each load; a second resident
// model during a run voids it), each run = a fresh load, Broadcast eye contact verified BEFORE the load and guarded during the run (every GPU unit, the
// Ollama arm included), the empty-answer guard identical for all arms (guard.mjs via env.runItems). Each run is wrapped: a throw is a void.
// Void (infra, rerun once; voided twice = INCONCLUSIVE): thermal, WoW, request-errors, throw, short, a second resident model, Broadcast eye contact off
// at the end, > 2 hang/error records, any final error of a connection class, a G run whose load check is onGpu false (twice = arm ineligible, "fit not held"),
// a G run with no VRAM reading. Holes and empties after the guard are RESULTS and never void or rerun a run. A G run whose VRAM peak is over 15,360 MiB is
// a complete run flagged peakOver (the arm is then ineligible in the tally). Every attempt is written to <id>.a<n>.json (a stub at its start, so a crash
// counts); the complete one is copied to <id>.json; a third attempt is never made. Eye contact unavailable before the load = INCONCLUSIVE at once.
import fs from 'node:fs';
import path from 'node:path';
import { PASSES, RUN_SPEC, ARM_MODEL, runId, RUN_VOID_MAX_BAD, RUN_ATTEMPTS, CONN_ERR, GATE_MAX_MIB, OLLAMA_RESTART_WAIT_MS } from './config.mjs';
import { blockItems } from 'file:///C:/Users/sotka/OneDrive/Masa%C3%BCst%C3%BC/natively-lab/sp/q4-1206/harness/lib/replay.mjs';
import { ensureEyeContact } from './eye.mjs';
import { makeCtx } from './ctx.mjs';
import { specFor, gateFile } from './fitgate.mjs';
import { ramRunSummary } from './ram.mjs';
import { readJson, isHole } from './common.mjs';

export function schedule(arms) {
  return PASSES.flatMap((p) => p.order.filter((a) => arms.includes(a)).map((arm) => ({ arm, run: p.run, pass: p.pass, id: runId(arm, p.run) })));
}
export function itemsFor(run, rosters) {
  const { set, repeat } = RUN_SPEC[run];
  const pick = set === 'fu' ? Object.fromEntries(Object.entries(rosters).map(([r, v]) => [r, { ...v, ids: v.ids.filter((id) => /F$/.test(id)) }])) : rosters;
  return blockItems({ mode: 'NAT', repeat }, pick);
}
const finalRun = (f) => f?.header?.status === 'complete' || f?.header?.status === 'INCONCLUSIVE';
export const attemptFile = (outDir, id, n) => path.join(outDir, `${id}.a${n}.json`);
export function attemptFiles(outDir, id) {
  try { return fs.readdirSync(outDir).filter((f) => f.startsWith(`${id}.a`) && /\.a\d+\.json$/.test(f) && f.slice(0, f.lastIndexOf('.a')) === id).sort(); } catch { return []; }
}

// Ollama down before a q38 run (or S0): `ollama serve` hidden once, wait 30 s, re-check; still down = throw (infra)
export async function ensureOllama(env) {
  try { return await env.ollamaVersion(); } catch { /* restart once */ }
  env.writeEvent?.({ type: 'ollama-restart' }); await env.startOllama(); await env.sleep(OLLAMA_RESTART_WAIT_MS);
  try { return await env.ollamaVersion(); } catch (e) { throw new Error(`Ollama still down after restart: ${String(e.message).slice(0, 80)}`); }
}

async function attemptRun({ env, outDir, arm, run, id, items, star, attempt }) {
  const model = ARM_MODEL[arm], { ctx, reset } = makeCtx(env, { model }), set = RUN_SPEC[run], isG = model === 'B';
  const header = { id, arm, model, run, set: set.set, repeat: set.repeat, kind: 'NAT-quality', attempt, startedAtMs: env.now(), broadcastAliveAtStart: env.broadcastAlive() };
  fs.writeFileSync(attemptFile(outDir, id, attempt), JSON.stringify({ header: { ...header, status: 'started' }, records: [] }));
  while (env.wowRunning()) { env.log?.(`${new Date(env.now()).toISOString()} wait-wow`); await env.sleep(60000); }
  await env.stopBonsai(); const foreign = await env.unloadOllama(); if (foreign?.length) env.writeEvent?.({ type: 'foreign-unloaded', id, models: foreign }); reset();
  header.eye = { start: await ensureEyeContact(env, { unit: id }) };   // Broadcast first, then the model
  if (!header.eye.start.ok) return { kind: 'refused', header, reason: `eye contact not available: ${header.eye.start.reason}` };
  if (!isG) await ensureOllama(env);
  const ram = env.startRam?.(path.join(outDir, `ramlog-${id}.a${attempt}.csv`));
  let rows = null;
  try {
    if (isG) { env.startSampler?.(); header.gpuBaselineMiB = env.gpuMemMB(); }   // idempotent: the sampler runs all night (review 1)
    const spawnAt = env.now();
    const lm = await env.loadModel(model, isG ? specFor(arm, star) : undefined);
    header.loadMs = lm.ms; header.onGpu = lm.onGpu;
    if (isG && lm.onGpu !== true) return { kind: 'void', header: { ...header, status: 'void-fit-onGpu-false' }, records: [], reason: 'load check onGpu false (VRAM state)' };
    header.warmMs = await env.warmup(model);
    const firstStart = env.now();
    const res = await env.runItems(model, items, ctx);
    const lastEnd = env.now();
    rows = ram?.stop() ?? ram?.rows ?? null;
    if (rows) header.ram = ramRunSummary({ rows, spawnAt, firstStart, lastEnd });
    header.eye.end = env.effectState();
    if (isG) { const pk = env.gpuPeakMB(header.startedAtMs); header.gpuPeakMiB = Number.isFinite(pk) ? pk : null; header.peakOver = Number.isFinite(pk) && pk > GATE_MAX_MIB; }
    const notOk = res.records.filter((r) => r.status === 'hang' || r.status === 'error').length;
    const connErr = res.records.filter((r) => r.status === 'error' && CONN_ERR.test(String(r.errClass ?? ''))).length;
    const holes = res.records.filter(isHole).length, empties = res.records.filter((r) => r.status === 'empty').length;
    const why = res.voided ? (res.voided.cause === 'second-model' ? 'second model resident' : `${res.voided.kind}-${res.voided.cause ?? ''}`)
      : res.records.length !== items.length ? 'short' : header.eye.end === 'off' ? 'Broadcast eye contact off at the end' : isG && header.gpuPeakMiB === null ? 'no VRAM reading (sampler)'
      : connErr ? `connection-class error x${connErr}` : notOk > RUN_VOID_MAX_BAD ? `${notOk} hang/error records` : null;
    header.status = why ? `void-${why}` : 'complete';
    Object.assign(header, { n: res.records.length, notOk, holes, empties, guardFires: res.guardFires ?? 0, endedAtMs: env.now(), durMin: +((env.now() - header.startedAtMs) / 60000).toFixed(1) });
    return { kind: why ? 'void' : 'complete', header, records: res.records, reason: why ?? 'complete' };
  } finally {
    if (rows === null) { try { ram?.stop(); } catch { /* best effort */ } }
    // nothing of ours stays resident after a run (review 3): llama-server stopped after every G run, Ollama unloaded after every q38 run
    try { if (isG) await env.stopBonsai(); else await env.unloadOllama(); } catch { /* best effort; the next unit and the shutdown verify again */ }
  }
}

export async function runOne({ env, outDir, arm, run, rosters, star }) {
  const id = runId(arm, run), f = path.join(outDir, `${id}.json`);
  fs.mkdirSync(outDir, { recursive: true });
  if (finalRun(readJson(f))) return { id, status: 'skipped' };
  const items = itemsFor(run, rosters);
  const finish = (header, records, status, reason, extra = {}) => {
    const h = { ...header, status, ...(reason ? { reason } : {}), ...extra };
    fs.writeFileSync(f, JSON.stringify({ header: h, records }));
    env.writeEvent?.({ type: 'run-final', id, status, reason: reason ?? null, attempt: h.attempt ?? null, eyeStart: h.eye?.start?.state ?? null, eyeEnd: h.eye?.end ?? null, guardFires: h.guardFires ?? null, holes: h.holes ?? null, gpuPeakMiB: h.gpuPeakMiB ?? null });
    env.log?.(`${new Date(env.now()).toISOString()} ${id} a${h.attempt ?? '-'} ${status} n=${h.n ?? 0} notOk=${h.notOk ?? '-'} holes=${h.holes ?? '-'} guardFires=${h.guardFires ?? '-'} load=${h.loadMs ?? '-'} eye=${h.eye?.start?.state ?? '-'}/${h.eye?.end ?? '-'}`);
    return { id, status };
  };
  let last = null;
  for (;;) {
    const files = attemptFiles(outDir, id);
    if (files.length >= RUN_ATTEMPTS) {   // a third attempt is never made (also after a crash)
      const heads = files.map((x) => readJson(path.join(outDir, x))?.header ?? {});
      const fitNotHeld = heads.length >= 2 && heads.every((h) => h.status === 'void-fit-onGpu-false');
      return finish(last?.header ?? heads.at(-1) ?? { id, arm, run }, [], 'INCONCLUSIVE', fitNotHeld ? 'fit not held (load check onGpu false twice)' : last?.reason ?? `${files.length} attempts already made (a third is never made)`, fitNotHeld ? { fitNotHeld: true } : {});
    }
    const attempt = files.length + 1;
    let r;
    try { r = await attemptRun({ env, outDir, arm, run, id, items, star, attempt }); }
    catch (e) { r = { kind: 'void', header: { id, arm, run, attempt, status: 'void-throw' }, records: [], reason: `throw: ${String(e.message).slice(0, 160)}` }; }   // wrapped: a throw is a void
    fs.writeFileSync(attemptFile(outDir, id, attempt), JSON.stringify({ header: r.header, records: r.kind === 'complete' ? r.records : [] }));
    env.writeEvent?.({ type: 'run-attempt', id, attempt, kind: r.kind, reason: r.reason ?? null });
    if (r.kind === 'complete') return finish(r.header, r.records, 'complete');
    if (r.kind === 'refused') return finish(r.header, [], 'INCONCLUSIVE', r.reason);
    last = r;
  }
}

export async function runSchedule({ env, outDir, rosters, star, only = null, keyFile = null }) {
  if (keyFile && fs.existsSync(keyFile)) return { arms: [], results: [], refused: `${keyFile} exists: the blind key is written, no new run may start (a late run would never be graded)` };
  const arms = ['q38', ...['g2', 'g3'].filter((a) => readJson(gateFile(outDir, a))?.verdict === 'PASS')];
  if (arms.length === 1) return { arms: [], results: [] };   // PREREG S2: both GSQ arms excluded = no S3 runs
  const results = [];
  try {
    for (const slot of schedule(arms)) {
      if (only && !only.includes(slot.run)) continue;
      results.push(await runOne({ env, outDir, arm: slot.arm, run: slot.run, rosters, star }));
    }
  } finally { try { await env.cameraStop?.(); } catch { /* best effort */ } }   // the camera reader ends with S3; Broadcast itself is never stopped by us
  return { arms, results };
}
