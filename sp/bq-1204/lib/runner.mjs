// bq-1204 overnight runner core (PREREG r3.1 1.3-1.5, 5). All side effects go through `env` (real: env-real.mjs, dry: env-fake.mjs).
// One model on the GPU at a time; every block starts from a VERIFIED unload of both runtimes and a fresh load. Log lines carry
// ids, numbers and check names only - never prompt or answer text.
import { BLOCKS, planLaunch, canStart } from './plan.mjs';

export class StopNight extends Error { constructor(reason) { super(reason); this.reason = reason; } }
const MIN = 60000;
const SAFE = /^[\w.\-+:\/ ,]{0,80}$/;
const fmt = (v) => (typeof v === 'number' || typeof v === 'boolean' ? String(v) : typeof v === 'string' && SAFE.test(v) ? v.replace(/ /g, '_') : '<str>');

export async function runNight({ env, stopAt, frozenSha, bcAllowanceMB = 1500 }) {
  const S = { baselineMB: null, ollama: null, idleOn: false, skip: new Set(), history: {}, results: [], baselineFps: null, startedBC: false, bcStarted: true, stopReason: null, thermalStop: false };
  const log = (kind, kv = {}) => env.log(`${new Date(env.now()).toISOString()} ${kind}${Object.entries(kv).map(([k, v]) => ` ${k}=${fmt(v)}`).join('')}`);
  const leftMin = () => (stopAt - env.now()) / MIN;
  const ext = (cause) => ({ kind: 'external', cause });

  // ---- swap: unload both runtimes, VERIFY (ps empty / process gone / memory near idle), force once, else STOP ----------------
  const memWithin = (extra) => env.gpuMemMB() <= S.baselineMB + extra + (env.broadcastAlive() ? bcAllowanceMB : 0);   // NaN (smi failed) is never within: the safe direction
  const memOk = () => memWithin(600);
  const verified = () => !env.qwenLoaded() && !env.bonsaiRunning() && memOk();
  async function waitVerified() { for (let i = 0; i <= 12; i++) { if (verified()) return true; await env.sleep(5000); } return false; }
  async function unloadAll() {
    await env.unloadQwen(); await env.stopBonsai();
    if (S.baselineMB == null) { for (let i = 0; i < 12 && (env.qwenLoaded() || env.bonsaiRunning()); i++) await env.sleep(5000); if (env.qwenLoaded() || env.bonsaiRunning()) { await env.forceKillAll(); if (env.qwenLoaded() || env.bonsaiRunning()) { log('unload-unverified', { mem: env.gpuMemMB(), baseline: S.baselineMB }); throw new StopNight('unload-unverified'); } } return; }
    if (await waitVerified()) return;
    log('unload-force'); await env.forceKillAll();
    if (!(await waitVerified())) { log('unload-unverified', { mem: env.gpuMemMB(), baseline: S.baselineMB, qwen: env.qwenLoaded(), bonsai: env.bonsaiRunning() }); throw new StopNight('unload-unverified'); }
  }
  async function loadWithRetry(model, no) {
    for (let a = 1; a <= 2; a++) {
      try { const r = await env.loadModel(model); if (!r.onGpu) throw new Error('not fully on GPU'); return r; }
      catch { log('load-fail', { model, block: no, attempt: a }); env.writeEvent({ type: 'load-fail', model, block: no, attempt: a }); await unloadAll().catch((e) => { throw e; }); }
    }
    S.skip.add(model); log('model-skipped', { model }); return null;
  }

  // ---- thermal ----------------------------------------------------------------------------------------------------------
  const thermal = { consec: 0, paused: false };
  async function beforeQuestion() {
    const t0 = env.now(); let temp = env.gpuTempC();
    // REVIEW2 N3: one unreadable reading is retried (3 x 3 s) before it stops the night as thermal.
    for (let k = 0; k < 3 && !Number.isFinite(temp); k++) { log('thermal-unreadable-retry', { k }); await env.sleep(3000); temp = env.gpuTempC(); }
    if (!Number.isFinite(temp)) { log('thermal-unreadable'); S.thermalStop = true; return { startTemp: temp, waitedMs: 0 }; }
    if (temp >= 90) { S.thermalStop = true; return { startTemp: temp, waitedMs: 0 }; }
    while (temp > 75 && env.now() - t0 < 180000) { await env.sleep(3000); temp = env.gpuTempC(); if (temp >= 90) { S.thermalStop = true; break; } }
    const reached = temp <= 75; thermal.consec = reached ? 0 : thermal.consec + 1;
    if (thermal.consec >= 3) { log('thermal-pause', { minutes: 10 }); await env.sleep(10 * MIN); thermal.paused = true; thermal.consec = 0; temp = env.gpuTempC(); }
    if (thermal.paused && temp > 80) S.thermalStop = true;
    if (temp >= 90) S.thermalStop = true;
    return { startTemp: temp, waitedMs: env.now() - t0 };
  }

  // ---- Broadcast (PREREG 1.4): process alive (+ camera reader in 7-8 + effect state when known) --------------------------------
  async function ensureBroadcast(on) {
    if (on) {
      if (!env.broadcastAlive()) { const ok = await env.startBroadcast(); if (!ok) { S.bcStarted = false; return false; } S.startedBC = true; }
      if (!env.cameraAlive()) await env.cameraStart();
      return true;
    }
    if (env.cameraAlive()) await env.cameraStop();
    if (env.broadcastAlive() && !S.idleOn) await env.stopBroadcast();
    return true;
  }

  // Ollama restarting (auto-update) makes /api/version fail: wait up to 5 min for it; still null = a version change (PREREG 5).
  const version = async () => { try { return await env.ollamaVersion(); } catch { return null; } };
  async function versionWithWait() { let v = await version(); for (let i = 0; i < 10 && v == null; i++) { await env.sleep(30000); v = await version(); } return v; }

  // After an external void: NO model stays on the GPU while we wait (the user's game may need it), memory is compared with the
  // preflight baseline, and the wait never passes stop-at.
  async function waitQuiet() {
    await unloadAll();
    const t0 = env.now(), cap = Math.min(t0 + 90 * MIN, stopAt);
    while ((env.wowRunning() || !memWithin(1000)) && env.now() < cap) await env.sleep(2 * MIN);
    log('quiet', { waitedMin: Math.round((env.now() - t0) / MIN), ok: !env.wowRunning() });
  }

  // ---- one block --------------------------------------------------------------------------------------------------------
  async function runOne(block, { rerunOf = null } = {}) {
    const id = block.no === 14 ? `b14-${block.model}` : `b${block.no}${rerunOf ? '-rerun' : ''}`;
    const header = { blockNo: block.no, id, label: block.label, model: block.model, mode: block.mode, repeat: block.repeat ?? null, kind: block.kind, rerunOf, ovl: block.ovl ?? null, broadcastIdleOn: S.idleOn, broadcastStarted: true, restarts: 0, startedAtMs: env.now(), stopAtMs: stopAt };
    let finished = false;
    const finish = (status, extra = {}, records = []) => {
      finished = true;
      Object.assign(header, { status, endedAtMs: env.now(), durMin: +((env.now() - header.startedAtMs) / MIN).toFixed(2), ...extra, questions: records.length, errors: records.filter((r) => r.status === 'error' || r.status === 'hang').length });
      env.writeBlock(id, header, records);
      log('block-end', { no: block.no, status, cause: extra.cause ?? 'none', q: records.length, errors: header.errors, durMin: header.durMin, rerun: !!rerunOf });
      S.results.push(header); return header;
    };
    if (S.skip.has(block.model)) { log('block-skip', { no: block.no, why: 'model-load-failed' }); return finish('skipped-load'); }
    log('block-start', { no: block.no, label: block.label, model: block.model, mode: block.mode, rerun: !!rerunOf, leftMin: Math.round(leftMin()) });
    try {
      // LOAD blocks: Broadcast first (then the 30 s no-model camera baseline), model second. Others: Broadcast absent.
      await unloadAll();
      if (block.broadcast) {
        const ok = await ensureBroadcast(true);
        if (!ok) { header.broadcastStarted = false; return finish('skipped-broadcast'); }
        // retaken in each LOAD block while missing or < 24 fps (a reader that failed to open the camera gives ~0), once per block
        if (S.baselineFps == null || !(S.baselineFps >= 24)) { S.baselineFps = await env.cameraBaseline(30000); log('camera-baseline', { fps: S.baselineFps }); }
        header.baselineFps = S.baselineFps;
      } else await ensureBroadcast(false);
      if (block.model === 'Q') {
        const v0 = await versionWithWait();
        if (v0 == null || v0 !== S.ollama) { log('ollama-version-change', { at: 'start', unreachable: v0 == null }); if (v0 != null) S.ollama = v0; return finish('void-external', { cause: 'ollama-version' }); }
      }
      header.ollamaVersion = S.ollama;
      header.loadStartMs = env.now();        // the peak-memory window starts AFTER the verified unload: the previous model must not be in it
      const lm = await loadWithRetry(block.model, block.no);
      if (!lm) return finish('skipped-load');
      const warmMs = await env.warmup(block.model);
      const postWarm = env.gpuMemMB(); Object.assign(header, { loadMs: lm?.ms ?? null, warmMs, baselineMB: S.baselineMB, postWarmMB: postWarm, onGpu: lm?.onGpu ?? null });
      const frozen = { alive: block.broadcast ? true : S.idleOn, camera: !!block.broadcast };
      const guard = () => {
        if (S.thermalStop) return ext('thermal');
        if (env.wowRunning()) return ext('wow');
        if (!(env.gpuMemMB() <= postWarm + 1000)) return ext('gpu-mem');       // NaN (nvidia-smi failed) voids too
        if (env.broadcastAlive() !== frozen.alive) return ext('broadcast');
        if (frozen.camera && !env.cameraAlive()) return ext('broadcast-camera');
        if (block.broadcast && env.effectState() === 'off') return ext('broadcast-effect');
        return null;
      };
      const ctx = { guard, timeUp: () => env.now() >= stopAt, beforeQuestion, cpu: () => env.cpuPct(), withFps: env.withFps, block };
      const res = await env.runBlock({ ...block, rerunOf }, ctx);
      header.peakMB = env.gpuPeakMB(header.loadStartMs);                       // null when the sampler logged nothing since then
      if (block.broadcast) header.effect = env.effectState();        // 'on' | 'off' | 'unknown' (client-core log line, PREREG r3.1 1.4)
      if (block.model === 'Q') {
        const v1 = await versionWithWait(); header.ollamaVersionEnd = v1;
        if (v1 !== S.ollama && !res.voided) { log('ollama-version-change', { at: 'end', unreachable: v1 == null }); if (v1 != null) S.ollama = v1; res.voided = ext('ollama-version'); }
      }
      if (block.broadcast && block.no === 8 || (block.broadcast && rerunOf)) await ensureBroadcast(false);
      if (res.voided?.kind === 'external') {
        const h = finish('void-external', { cause: res.voided.cause }, res.records);
        if (res.voided.cause === 'thermal') throw new StopNight('thermal');
        await waitQuiet(); return h;
      }
      if (res.voided?.kind === 'request') { await env.restartRuntime(block.model); header.restarts = 1; return finish('void-request', { cause: 'request-errors', restarts: 1 }, res.records); }
      if (res.partial) return finish('partial', { cause: 'stop-at' }, res.records);
      const h = finish('complete', {}, res.records); S.history[block.kind] = h.durMin; return h;
    } catch (e) {
      if (e instanceof StopNight || finished) throw e;
      // any other exception voids THIS block (not external: its errors still count in 3.4) and the night goes on; re-queued once
      log('block-exception', { no: block.no, name: String(e?.name ?? 'Error').slice(0, 30) });
      const h = finish('void-error', { cause: String(e?.name ?? 'Error').slice(0, 30), exceptions: 1 });
      try { await unloadAll(); } catch (e2) { if (e2 instanceof StopNight) throw e2; }
      return h;
    }
  }

  const requeue = [];
  async function exec(blocks, rerunOf = null) {
    if (!canStart({ blocks, leftMin: leftMin(), history: S.history })) { for (const b of blocks) { log('skip-time', { no: b.no, leftMin: Math.round(leftMin()) }); const hh = { blockNo: b.no, id: `b${b.no}${rerunOf ? '-rerun' : ''}`, status: 'skipped-time', model: b.model, rerunOf }; env.writeBlock(hh.id, hh, []); S.results.push(hh); } return; }
    for (const b of blocks) {
      const h = await runOne(b, { rerunOf: rerunOf ? b.no : null });
      if (!rerunOf && (h.status === 'void-external' || h.status === 'void-request' || h.status === 'void-error')) { const item = b.pair ? 'pair' : b; if (!requeue.includes(item)) requeue.push(item); }
    }
  }

  try {
    log('night-start', { sha: frozenSha ?? 'none', stopAtMs: stopAt });
    // preflight (block 0)
    if (!env.calibrationOk()) throw new StopNight('calibration-missing');
    while (env.wowRunning()) { log('wow-wait', { leftMin: Math.round(leftMin()) }); await env.sleep(2 * MIN); if (env.now() >= stopAt) throw new StopNight('time-wow'); }
    // launch-time cut, computed HERE (block 0 is in the set, as PREREG's worked numbers have it): the preflight below is not counted twice
    const plan = planLaunch({ T: leftMin() });
    log('launch-cut', { T: Math.round(plan.T), E: Math.round(plan.E), dropped: plan.dropped.length ? plan.dropped.join(',') : 'none', overrun: plan.overrun });
    if (env.broadcastAlive()) { await env.stopBroadcast(); if (env.broadcastAlive()) { S.idleOn = true; log('broadcast-idle-on'); } }
    await unloadAll(); S.baselineMB = env.gpuMemMB(); S.ollama = await version();
    if (S.ollama == null) throw new StopNight('ollama-unreachable');
    log('baseline', { mb: S.baselineMB, ollama: S.ollama });
    env.startSampler();
    try { const probe = await env.presenceProbe(); log('presence-probe', { verdict: probe?.verdict ?? 'none' }); } catch (e) { log('presence-probe', { verdict: 'failed' }); }   // reported, never gating (1.8)
    const blocks = plan.blocks;
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.no === 14) continue;
      if (b.no === 11) { await exec([b, blocks[i + 1]]); i++; continue; }
      await exec([b]);
      if (b.no === 2 && S.results.at(-1)?.status === 'complete') { const p = await env.erProbe(); log('er-probe', { n: p?.n ?? 0 }); }
    }
    // #13: re-runs, once each, queue order
    for (const q of requeue) {
      if (q === 'pair') await exec(blocks.filter((x) => x.no === 11 || x.no === 12), true);
      else await exec([q], true);
    }
    // #14: coding info, only with >= 40 min left
    const coding = blocks.find((b) => b.no === 14);
    if (coding && leftMin() >= 40) {
      if (canStart({ blocks: [coding], leftMin: leftMin(), history: S.history })) for (const m of ['B', 'Q']) await runOne({ ...coding, model: m });
      else log('skip-time', { no: 14 });
    } else log('coding-skipped', { leftMin: Math.round(leftMin()), planned: !!coding });
    return { status: 'DONE', reason: null, results: S.results, dropped: plan.dropped };
  } catch (e) {
    if (!(e instanceof StopNight)) { log('night-error', { name: e.name ?? 'Error' }); throw e; }
    log('night-stop', { reason: e.reason }); return { status: 'STOPPED', reason: e.reason, results: S.results };
  } finally {
    try { await env.cameraStop?.(); if (S.startedBC && !S.idleOn) await env.stopBroadcast(); } catch { /* best effort */ }
    try { await env.unloadQwen(); await env.stopBonsai(); } catch { /* best effort */ }
    env.stopSampler(); log('night-end');
  }
}
