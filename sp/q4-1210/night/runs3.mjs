// q4-1210 night step 3 (PREREG 3): the runs. SCHEDULE = gem-r1 (network only), q2g-r1, q2g-r3. Every run = the 126 roster questions in rosterOrder(repeat), through
// the same app chain and the same ask.mjs (BUILT guard in retry mode, empty-answer guard) for both arms. Attempt files <id>.a<n>.json (a stub first, so a crash
// counts); the final one is <id>.json; a third attempt is never made.
// Void (infra, rerun once; twice = INCONCLUSIVE): q2g precondition failure (Ollama resident, foreign listener on 8091, thermal >= 90 C, eye contact), a throw, a short run,
//   > 2 final hang/error records, a connection-class error, Broadcast eye contact off or Broadcast not running at the end, foreign node/tsc/vitest/esbuild work in the window
//   (overlap rule), a q2g load error, a dead RAM sampler. gem: a throw, a short run, > 2 final hang/error records, more than 10 INFRA holes (rerun after 60 min; twice = INCONCLUSIVE).
// Memory stop (q2g, also DURING the load): llama-server stopped at once; PREREG 0: the run is void (INFRA), rerun once, WoW or not; the second stop = INCONCLUSIVE (fix round 1, H2).
// Holes (empty / guard-final) are RESULTS and never void or rerun a run. WoW itself never voids a run: it is recorded (wow, wowNames) and footnoted in the tally.
import fs from 'node:fs';
import path from 'node:path';
import { GEM, Q2G, RUN_VOID_MAX_BAD, RUN_ATTEMPTS, THERMAL, FLAGS, LLAMA_PORT, CONN_ERR } from './config.mjs';
import { natItems } from './harness.mjs';
import { askQuestion } from './ask.mjs';
import { ensureEyeContact } from './eye.mjs';
import { makeMonitor } from './monitor.mjs';
import { countLog } from './logcount.mjs';
import { readJson } from './common.mjs';

export const attemptFile = (outDir, id, n) => path.join(outDir, `${id}.a${n}.json`);
export const attemptFiles = (outDir, id) => { try { return fs.readdirSync(outDir).filter((f) => f.startsWith(`${id}.a`) && /\.a\d+\.json$/.test(f) && f.slice(0, f.lastIndexOf('.a')) === id).sort(); } catch { return []; } };
const finalRun = (f) => ['complete', 'stopped', 'INCONCLUSIVE'].includes(f?.header?.status);

async function preflightQ2g({ env, clock, id }) {
  const why = [];
  if ((await env.ollamaResident()).length) why.push('Ollama has a model resident');
  if ((await env.portListeners(LLAMA_PORT)).length) why.push(`a foreign listener holds port ${LLAMA_PORT}`);
  const t0 = clock.now(); let t = env.gpuTempC();
  while (t > THERMAL.waitAboveC && t < THERMAL.voidAtC && clock.now() - t0 < THERMAL.waitMaxMs) { await clock.sleep(3000); t = env.gpuTempC(); }
  if (!(t < THERMAL.voidAtC)) why.push(`thermal: GPU ${t} C at the start`);
  const eye = await ensureEyeContact(env, { unit: id }); if (!eye.ok) why.push(`eye contact not available: ${eye.reason}`);
  return { why, eye };
}

async function attemptRun({ env, clock, outDir, slot, items, attempt }) {
  const { arm, id, repeat } = slot, q = arm === 'q2g';
  const header = { id, arm, repeat, attempt, startedAtMs: clock.now(), model: q ? 'GSQ Q2_K_XL (L1, -lm none)' : `${GEM.model} ${GEM.thinking}`, kind: 'NAT-quality' };
  fs.writeFileSync(attemptFile(outDir, id, attempt), JSON.stringify({ header: { ...header, status: 'started' }, records: [] }));
  const w0 = q ? await env.wowNow() : { present: false, names: [] };
  let mon = null, records = [], lm = null, stopped = null;
  const stop = async () => { await env.stopLlama(); };
  try {
    if (q) {
      const pre = await preflightQ2g({ env, clock, id }); header.eye = { start: pre.eye.state ?? 'on' };
      if (pre.why.length) return { kind: 'void', header: { ...header, status: 'void-precondition' }, records: [], reason: pre.why.join('; ') };
      mon = makeMonitor({ env, clock, ours: () => env.ourPids(), app: () => env.appPids(), watched: [], onMemStop: stop, onSamplerDead: stop }); env.startRam?.(path.join(outDir, `ramlog-${id}.a${attempt}.csv`)); mon.start();
      lm = await env.loadModel({ flags: FLAGS[Q2G.flags], name: id }); header.loadMs = lm.ms;
      if (!lm.ok && !mon.halted) return { kind: 'void', header: { ...header, status: 'void-load' }, records: [], reason: `load error: ${lm.error ?? 'failed'}` };   // B1: a stop during the load is the stop, handled below
      if (!mon.halted) header.warmMs = await env.warmup();
    }
    const t0 = clock.now(); let thermalHot = false;
    for (let i = 0; i < items.length; i++) {
      if (mon?.halted) break;
      if (q) { const tt = env.gpuTempC(); if (!(tt < THERMAL.voidAtC)) { thermalHot = true; break; } }
      const it = items[i], at = clock.now();
      const rec = await askQuestion({ client: q ? env.client : env.gemClient, prompt: env.prompts[it.roster][it.id], chain: env.chain, answerGuard: true, emptyGuard: true, transportRetry: q, retryMs: Q2G.retryMs, sleep: (ms) => clock.sleep(ms) });
      records.push({ slot: i, id: it.id, roster: it.roster, startedAt: at, ...rec });
      const wait = q ? Q2G.afterMs : GEM.paceMs - (clock.now() - at); if (wait > 0) await clock.sleep(wait);
    }
    header.thermalHot = thermalHot;
    if (mon) { header.wow = mon.wowNow(); }
    header.eye = { ...(header.eye ?? {}), end: q ? env.effectState() : null };
  } finally {
    if (mon) { await mon.stop(); header.wowNames = mon.summary().wowNames; header.samplerDead = mon.summary().samplerDead; stopped = mon.memStop; header.overlap = { foreign: mon.summary().overlap.foreign, hits: mon.summary().overlap.hits.map((h) => ({ name: h.name, why: h.why })) }; header.minutes = mon.summary().minutes.length; header.wowRecords = mon.summary().wowRecords; }
    if (q) { header.llamaLog = countLog(env.llamaLog()); await env.stopLlama(); env.stopRam?.(); }
  }
  header.wow = header.wow || w0.present; header.wowNames = [...new Set([...(header.wowNames ?? []), ...w0.names])].sort();
  const notOk = records.filter((r) => r.status === 'hang' || r.status === 'error').length, connErr = records.filter((r) => r.status === 'error' && CONN_ERR.test(String(r.errClass ?? ''))).length;
  const holes = records.filter((r) => r.hole), infraHoles = holes.filter((r) => r.hole === 'infra').length;
  Object.assign(header, { n: records.length, expected: items.length, notOk, holes: holes.length, infraHoles, guardFires: records.filter((r) => r.guard?.fired).length, endedAtMs: clock.now(), memStop: stopped ? { why: stopped.why, t: stopped.t } : null });
  if (stopped) return { kind: 'void', header: { ...header, status: 'void-memstop' }, records: [], reason: `memory stop: ${stopped.why}${header.wow ? ' (WoW present)' : ''}`, memstop: true, wow: header.wow };   // H2 (PREREG 0): void + rerun once, WoW or not; the second stop = INCONCLUSIVE
  const why = header.samplerDead ? 'RAM sampler dead' : header.thermalHot ? 'thermal' : records.length !== items.length ? 'short' : header.overlap?.foreign ? 'foreign node/tsc/vitest/esbuild work in the window'
    : q && (header.eye.end === 'off' || !env.broadcastAlive()) ? 'Broadcast eye contact off or Broadcast not running at the end' : connErr ? `connection-class error x${connErr}` : q && notOk > RUN_VOID_MAX_BAD ? `${notOk} hang/error records` : !q && infraHoles > GEM.infraHoleMax ? `${infraHoles} infra holes` : null;
  if (why) return { kind: 'void', header: { ...header, status: `void-${why}` }, records: !q && infraHoles > GEM.infraHoleMax ? records : [], reason: why, infraOver: !q && infraHoles > GEM.infraHoleMax };
  return { kind: 'complete', header: { ...header, status: 'complete' }, records };
}

export async function runOne3({ env, clock, outDir, slot, rosters }) {
  const { id, arm, repeat } = slot, f = path.join(outDir, `${id}.json`); fs.mkdirSync(outDir, { recursive: true });
  if (finalRun(readJson(f))) return { id, status: 'skipped' };
  const items = natItems(repeat, rosters);
  const finish = (header, records, status, reason, extra = {}) => {
    fs.writeFileSync(f, JSON.stringify({ header: { ...header, status, ...(reason ? { reason } : {}), ...extra }, records }));
    env.writeEvent?.({ type: 'run-final', id, status, reason: reason ?? null, attempt: header.attempt ?? null, holes: header.holes ?? null, guardFires: header.guardFires ?? null, wow: header.wow ?? null });
    env.log?.(`${id} a${header.attempt ?? '-'} ${status} n=${header.n ?? 0} notOk=${header.notOk ?? '-'} holes=${header.holes ?? '-'} guardFires=${header.guardFires ?? '-'}`);
    return { id, status };
  };
  let last = null;
  for (;;) {
    const files = attemptFiles(outDir, id);
    if (files.length >= RUN_ATTEMPTS) {
      const heads = files.map((x) => readJson(path.join(outDir, x))?.header ?? {});
      if (last?.infraOver) return finish(last.header, last.records, 'INCONCLUSIVE', 'more than 10 infra holes twice (PREREG 3.1: gem INCONCLUSIVE)', { infraHolesOver10: true });
      return finish(last?.header ?? heads.at(-1) ?? { id, arm, repeat }, [], 'INCONCLUSIVE', last?.reason ?? `${files.length} attempts already made (a third is never made)`);
    }
    const attempt = files.length + 1; let r;
    try { r = await attemptRun({ env, clock, outDir, slot, items, attempt }); }
    catch (e) { r = { kind: 'void', header: { id, arm, repeat, attempt, status: 'void-throw' }, records: [], reason: `throw: ${String(e.message).slice(0, 160)}` }; }
    fs.writeFileSync(attemptFile(outDir, id, attempt), JSON.stringify({ header: r.header, records: r.kind === 'complete' ? r.records : [] }));
    env.writeEvent?.({ type: 'run-attempt', id, attempt, kind: r.kind, reason: r.reason ?? null });
    if (r.kind === 'complete') return finish(r.header, r.records, 'complete');
    last = r;
    if (r.infraOver && attempt === 1) await clock.sleep(GEM.rerunAfterMs);   // gem: a rerun after 60 min
  }
}

export async function runSchedule3({ env, clock, outDir, rosters, only = null, keyFile = null, schedule }) {
  if (keyFile && fs.existsSync(keyFile)) return { results: [], refused: `${keyFile} exists: the blind key is written, no new run may start (a late run would never be graded)` };
  const results = [];
  try { for (const slot of schedule) { if (only && !only.includes(slot.id)) continue; results.push(await runOne3({ env, clock, outDir, slot, rosters })); } }
  finally { try { await env.cameraStop?.(); } catch { /* best effort */ } }
  return { results };
}
