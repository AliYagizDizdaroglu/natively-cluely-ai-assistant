// q4-1210 night step 1: ONE ATTEMPT of ONE unit (U0, U1 or U1-P; PREREG 1.1-1.3). Pure orchestration over an injected `env` (the real one is env.mjs, the fake is
// test/fake-env.mjs) and an injected clock, so every rule is tested without a GPU, a model or a second of real time. It returns the FACTS verdict1.mjs judges;
// it decides nothing itself (the one exception: it refuses to start a unit that the rules say must not start: WoW with U0 / U1-P, thermal, eye contact, a foreign
// listener, the hog with WoW present).
//
// env contract (all async unless noted):  wowNow() procs() vramApps() pagefile() cFreeGB() ollamaResident() portListeners(port) gpuTempC() (sync)
//   broadcastAlive() cameraAlive() effectState() startBroadcast() cameraStart() cameraStop()   (eye.mjs)       readHeartbeats() (sync, file text)
//   startRam(file) -> {rows, stop()} / latestRow() / loadModel({flags, name}) -> {ms, ok, error} / warmup() / stopLlama() / llamaAlive() (sync) / llamaLog() (text)
//   client {chat} + chain {run} / eventsBetween(from, to) -> {e2004, events:[{id, proc}]} / watched() -> [{name, pid}] / pidAlive(pid) / exitCode(pid)
//   ourPids() appPids() (sync lists) / startHog({capMB}) -> {pid, status(), setLoadWindow(on), stop()} / writeEvent(e) / log(l)
import { STEP1, THERMAL, LLAMA_PORT, HOG, FLAGS, OVERLAP } from './config.mjs';
import { ensureEyeContact } from './eye.mjs';
import { makeMonitor } from './monitor.mjs';
import { askQuestion } from './ask.mjs';
import { unitMetrics } from './ram.mjs';
import { parseHeartbeats, loadLive } from './heartbeat.mjs';
import { countLog } from './logcount.mjs';
import { nextStart } from './soak.mjs';
import { pressureCreated, crashEvidence } from './verdict1.mjs';
import { fwOf } from './common.mjs';
import { median, pct } from './harness.mjs';

const finOrNull = (v) => (Number.isFinite(v) ? v : null);

// the preconditions of every unit: nothing resident in Ollama, no foreign listener on 8091, thermal wait, eye contact (Broadcast first), the page's heartbeat
async function preflight({ env, clock, name }) {
  const infra = [];
  if ((await env.ollamaResident()).length) infra.push('Ollama has a model resident');
  if ((await env.portListeners(LLAMA_PORT)).length) infra.push(`a foreign listener holds port ${LLAMA_PORT}`);
  const t0 = clock.now(); let temp = env.gpuTempC();
  while (temp > THERMAL.waitAboveC && temp < THERMAL.voidAtC && clock.now() - t0 < THERMAL.waitMaxMs) { await clock.sleep(3000); temp = env.gpuTempC(); }
  const thermalHot = !(temp < THERMAL.voidAtC);
  if (thermalHot) infra.push(`thermal: GPU ${temp} C at the start`);
  const eye = await ensureEyeContact(env, { unit: name });
  if (!eye.ok) infra.push(`eye contact not available: ${eye.reason}`);
  return { infra, eye, thermalHot, startTempC: temp, waitedMs: clock.now() - t0 };
}

export async function runUnitAttempt({ env, clock, name, flags, items, attempt = 1, outDir, overlapThresholdS }) {
  const pressure = name === 'U1-P', soakN = pressure ? STEP1.holdN : STEP1.soakN;
  const w0 = await env.wowNow();
  if (w0.present && name !== 'U1') return { status: name === 'U0' ? 'SKIPPED' : 'NOT-RUN', cause: `WoW present (${w0.names.join(', ')})`, name, attempt };
  const pre = await preflight({ env, clock, name });
  if (pre.infra.length) return { status: 'INFRA', name, attempt, reasons: pre.infra };   // the model is never loaded on a failed precondition
  // the load must be present BEFORE the model is: the page's heartbeat must be fresh now (the setup gate of PREREG 1.1)
  const beats0 = parseHeartbeats(env.readHeartbeats()), last0 = beats0.at(-1);
  if (!last0 || clock.now() - last0.rx >= STEP1.heartbeat.maxAgeMs) return { status: 'INFRA', name, attempt, reasons: ['camera page heartbeat missing before the load (PREREG 1.1 setup gate)'] };

  const ramFile = outDir ? `${outDir}/ramlog-${name}.a${attempt}.csv` : undefined;
  const ram = env.startRam(ramFile); let hog = null, hogInfo = null;
  const stopEverything = async () => { try { hog?.stop(); } catch { /* gone */ } await env.stopLlama(); };
  const mon = makeMonitor({ env, clock, withHeartbeat: true, ours: () => env.ourPids(), app: () => env.appPids(), watched: await env.watched(), onMemStop: stopEverything, onSamplerDead: stopEverything, overlapCfg: overlapThresholdS ? { ...OVERLAP, burstCpuSec: overlapThresholdS } : OVERLAP });
  const from = clock.now(); let spawnAt = null, healthAt = null, lm = null, warmMs = null, end = null, records = [], delayed = 0, startSnap = null, atSpawn = null, aliveEnd = null, abort = null, rows = [];
  mon.start();
  try {
    startSnap = { rowsAt: from, pagefile: await env.pagefile().catch(() => null), cFreeGB: await env.cFreeGB().catch(() => null) };
    if (pressure) {   // the hog grows to the band FIRST, then the model loads under it (PREREG 1.3)
      hog = env.startHog({}); const hs = clock.now();
      for (;;) { const s = hog.status(); if (s?.growthEnded || s?.freed || mon.halted || clock.now() - hs >= HOG.reachBandMs) break; if ((await env.wowNow()).present) break; await clock.sleep(2000); }
      const s = hog.status(); hogInfo = { reachedMs: clock.now() - hs, growthEnded: s?.growthEnded ?? null, freed: s?.freed ?? null, hogMB: s?.hogMB ?? 0, commitPct: s?.commitPct ?? null };
    } else await clock.sleep(STEP1.baselineMs);
    if (pressure && !mon.halted && (await env.wowNow()).present) abort = 'WoW started';   // the hog is freed (it checks WoW itself); the model is not loaded under no pressure
    if (!mon.halted && !abort) {
      spawnAt = clock.now(); const row = env.latestRow();
      atSpawn = { headroomMB: row?.headroomMB ?? null, commitPct: row?.commitPct ?? null, pagefile: await env.pagefile().catch(() => null) };
      if (pressure) hog.setLoadWindow(true);
      lm = await env.loadModel({ flags, name }); healthAt = clock.now();
      if (pressure) { const row2 = env.latestRow(); atSpawn.atHealth = { commitPct: row2?.commitPct ?? null, pagefile: await env.pagefile().catch(() => null) }; setLoadWindowOff(clock, hog, HOG.loadWindowAfterHealthMs); }
      if (lm.ok && !mon.halted) warmMs = await env.warmup();
      if (lm.ok && !mon.halted) {
        const t0 = clock.now();
        for (let i = 0; i < items.length && !mon.halted; i++) {
          const ns = nextStart({ t0, i, now: clock.now() }); if (ns.delayed) delayed++;
          if (ns.at > clock.now()) await clock.sleep(ns.at - clock.now());
          if (mon.halted) break;
          const rec = await askQuestion({ client: env.client, prompt: env.prompts[items[i].roster][items[i].id], chain: env.chain, answerGuard: false, sleep: (ms) => clock.sleep(ms) });
          records.push({ slot: i, id: items[i].id, roster: items[i].roster, startedAt: ns.at, delayed: ns.delayed, ...rec });
        }
        if (!mon.halted && !pressure) await clock.sleep(STEP1.tailMs);
      }
      aliveEnd = env.llamaAlive();   // BEFORE we stop it: did llama-server survive the whole window on its own?
    }
  } finally {
    end = clock.now();
    try { hog?.stop(); } catch { /* gone */ }
    if (aliveEnd === null) aliveEnd = env.llamaAlive();
    await mon.stop();
    await env.stopLlama(); rows = ram.stop() ?? ram.rows;
  }
  const sum = mon.summary(), log = countLog(env.llamaLog()), ev = await env.eventsBetween(from, end);
  const mets = unitMetrics({ rows, from, spawnAt: spawnAt ?? end, end, minutes: sum.minutes });
  const beats = parseHeartbeats(env.readHeartbeats()), load = loadLive({ beats, checks: sum.heartbeatChecks, from, to: end });
  const eyeEnd = env.effectState(), fwList = records.map((r) => finOrNull(fwOf(r))), fws = records.map(fwOf), ok = records.filter((r) => r.status === 'ok').length;
  const f = {
    name, attempt, wow: sum.wow, wowNames: sum.wowNames, n: records.length, ok, fw: fwList, memStop: sum.memStop ? { why: sum.memStop.why, t: sum.memStop.t } : null,
    hostAlloc: log.hostAlloc, vramLines: log.vramLines, loadError: lm && !lm.ok ? (lm.error ?? 'load failed') : (spawnAt === null ? 'not loaded (memory stop before the spawn)' : null),
    llamaAliveEnd: sum.memStop || sum.samplerDead ? false : aliveEnd !== false, samplerDead: sum.samplerDead, overlapThresholdS: overlapThresholdS ?? OVERLAP.burstCpuSec, e2004: ev.e2004 ?? 0, events: ev.events ?? [], exits: sum.exits.map((e) => ({ name: e.name, code: e.code })),
    heartbeat: { live: load.live, fps: load.fps, reasons: load.reasons }, eyeEnd, broadcastAliveEnd: env.broadcastAlive(), thermalHot: pre.thermalHot, foreignWork: sum.overlap.foreign, foreignHits: sum.overlap.hits.map((h) => ({ name: h.name, why: h.why })),
    ram: mets, loadMs: lm?.ms ?? null, warmMs, delayed, statuses: records.map((r) => r.status), holes: records.filter((r) => r.hole).length, emptyGuardFires: records.filter((r) => r.emptyGuard?.fired).length,
    fwP50: fws.length ? finOrNull(median(fws)) : null, fwP90: fws.length ? finOrNull(pct(fws, 0.9)) : null, fwMax: fws.length ? finOrNull(Math.max(...fws)) : null,
    tokPerS: finOrNull(median(records.map((r) => r.tokPerS).filter(Number.isFinite))), startTempC: pre.startTempC, eyeStart: pre.eye?.state ?? 'on',
    wowRecords: sum.wowRecords, minutes: sum.minutes, top10: sum.overlap.top, startSnap, atSpawn,
  };
  if (pressure) f.pressure = pressureFacts({ f, hogInfo, atSpawn, lm, rows, spawnAt, healthAt, end, sum, log, abort });
  env.writeEvent?.({ type: 'unit-attempt', name, attempt, ok, n: records.length, wow: f.wow, memStop: !!f.memStop, hostAlloc: f.hostAlloc, e2004: f.e2004, hbLive: f.heartbeat.live, foreign: f.foreignWork });
  return { status: 'DONE', name, attempt, facts: f, records };
}

// after health 200 + 30 s the load window of the hog closes (only Available < 1,024 and the disk floor freed it inside)
function setLoadWindowOff(clock, hog, ms) { void clock.sleep(ms).then(() => { try { hog.setLoadWindow(false); } catch { /* hog gone */ } }); }

// U1-P facts (PREREG 1.3): pressure created iff headroom at spawn < 16,384 MB and % committed >= 85 in >= 80% of the hold's samples
function pressureFacts({ f, hogInfo, atSpawn, lm, rows, spawnAt, healthAt, end, sum, log, abort }) {
  const hold = rows.filter((r) => healthAt != null && r.t >= healthAt && r.t <= end).map((r) => r.commitPct).filter((x) => typeof x === 'number');
  const loadFailed = !!lm && !lm.ok;   // (no `lm` = never loaded: the pressure is not created, see `abort` / memStop)
  const made = pressureCreated({ headroomAtSpawnMB: atSpawn?.headroomMB ?? Infinity, holdCommitPcts: hold, loadFailed });
  const crashExit = f.exits.some((e) => crashEvidence(e, f, { u1: false }));
  const why = abort ?? (f.memStop ? 'safety stop (memory stop fired)' : sum.wow ? 'WoW started' : hogInfo?.freed ? `hog freed (${hogInfo.freed})` : hogInfo?.growthEnded && !made.created ? `hog stopped growing (${hogInfo.growthEnded}): ${made.why}` : made.why ?? null);
  const pfGrowth = (atSpawn?.atHealth?.pagefile?.allocMB ?? null) != null && atSpawn?.pagefile?.allocMB != null ? atSpawn.atHealth.pagefile.allocMB - atSpawn.pagefile.allocMB : null;
  return {
    pressure: abort || f.memStop || sum.wow ? { created: false, why } : made, cause: why, loadOk: !!lm?.ok, hostAlloc: log.hostAlloc, ok: f.ok, maxFw: f.fwMax ?? Infinity, crashExit, e2004Recorded: f.e2004,
    hog: hogInfo, headroomAtSpawnMB: atSpawn?.headroomMB ?? null, commitPctAtSpawn: atSpawn?.commitPct ?? null, commitPctAtHealth: atSpawn?.atHealth?.commitPct ?? null, pagefileGrowthAtLoadMB: pfGrowth, holdSamples: hold.length,
  };
}

export { FLAGS };
