// A fake env for the unit tests: no process, no GPU, no network, no model. A virtual clock advances with sleep() and with every request.
import { S0 } from '../config.mjs';
export function fakeEnv(o = {}) {
  let t = 1_000_000;
  const s = { broadcast: o.broadcast ?? true, camera: o.camera ?? true, effect: o.effect ?? 'on', qwen: false, bonsai: false, gpuMem: o.baseline ?? 1500, wow: !!o.wow, sampler: true, zombie: false };
  const calls = [], events = [];
  const rec = (item, i) => ({ id: item.id, roster: item.roster, mode: 'NAT', status: 'ok', ttft: 300 + (i % 5), words: 40, spoken: 'text', tokPerS: 70, evalTokens: 70, evalMs: 1000, offers: null, cues: [], ...(o.record?.(item, i) ?? {}) });
  const e = {
    calls, events, state: s,
    now: () => t, sleep: async (ms) => { calls.push(`sleep:${ms}`); t += ms; },
    log: () => {}, writeEvent: (x) => { events.push(x); calls.push(`event:${x.type}`); },
    wowRunning: () => s.wow, broadcastAlive: () => s.broadcast, cameraAlive: () => s.camera, effectState: () => (typeof o.effectSeq === 'function' ? o.effectSeq(calls) : s.effect),
    cameraStart: async () => { calls.push('cameraStart'); s.camera = !o.cameraDies; if (o.effectAfterCamera) s.effect = o.effectAfterCamera; },
    cameraStop: async () => { calls.push('cameraStop'); s.camera = false; },
    startBroadcast: async () => { calls.push('startBroadcast'); s.broadcast = !o.bcWontStart; if (o.effectAfterStart) s.effect = o.effectAfterStart; return s.broadcast; },
    gpuMemMB: () => s.gpuMem, gpuTempC: () => o.temp ?? 50, cpuPct: () => 3,
    // the real nvidia-smi stream: stopSampler kills it, and (the 9 Dec bug) a start after a kill was a no-op because exitCode stays null -> `zombie`
    startSampler: () => { calls.push('startSampler'); if (!s.zombie) s.sampler = true; }, stopSampler: () => { calls.push('stopSampler'); s.sampler = false; if (o.zombieSampler) s.zombie = true; },
    gpuPeakMB: () => (!s.sampler ? null : typeof o.peak === 'function' ? o.peak() : o.peak ?? 14900),
    stopBonsai: async () => { calls.push('stopBonsai'); s.bonsai = false; s.gpuMem = o.baseline ?? 1500; }, unloadQwen: async () => { calls.push('unloadQwen'); s.qwen = false; },
    qwenLoaded: () => s.qwen || !!o.qwenStuck, bonsaiRunning: () => s.bonsai || !!o.bonsaiStuck,
    ollamaModels: () => [...(s.qwen || o.qwenStuck ? ['qwen3.8-27b:ud-q3_k_xl'] : []), ...(o.foreign ?? [])], unloadOllama: async () => { e.calls.push('unloadOllama'); s.qwen = false; return o.foreign ?? []; },
    loadModel: async (model, spec) => {
      const n = (e.loads = (e.loads ?? 0) + 1); e.loadStartedAt = t; calls.push(`load:${model}${spec?.name ? ':' + spec.name : ''}`); e.lastSpec = spec;
      if (o.loadThrows?.(n, model, spec)) throw new Error('llama-server health timeout');
      s.qwen = model === 'Q'; s.bonsai = model === 'B'; t += o.loadMs ?? 8000; s.gpuMem = (o.baseline ?? 1500) + (o.rise ?? 13300);
      return { ms: o.loadMs ?? 8000, onGpu: o.onGpu?.(n, model, spec) ?? true };
    },
    warmup: async () => 100,
    runItems: async (model, items, ctx) => {
      calls.push(`run:${model}:${items.length}`); const records = []; let n = 0;
      for (const [i, item] of items.entries()) {
        const v = ctx.guard(); if (v) return { records, voided: v, partial: false, guardFires: 0 };
        await ctx.beforeQuestion(); t += 1000; n += 1;
        const r = rec(item, i); if (r.guard?.fired) e.fires = (e.fires ?? 0) + 1; records.push(r);
        if (o.afterItem) o.afterItem(i, s);
      }
      return { records: o.shortBy ? records.slice(0, records.length - o.shortBy) : records, voided: o.voidRun?.(e.loads) ?? null, partial: false, guardFires: records.filter((r) => r.guard?.fired).length };
    },
    // RAM sampler: rows are fabricated at stop() from the virtual clock; Available = pre value before the load, then the window value (a function of the spec name)
    startRam: () => {
      const t0 = t; calls.push('ramStart'); s.hogUsed = false;
      return { rows: [], stop: () => { calls.push('ramStop'); const rows = []; const spec = e.lastSpec;
        const wa = s.hogUsed ? (typeof o.pressureAvail === 'function' ? o.pressureAvail(spec) : o.pressureAvail ?? 3000) : typeof o.winAvail === 'function' ? o.winAvail(spec) : o.winAvail ?? 6000;
        const ws = typeof o.ws === 'function' ? o.ws(spec) : 800;
        for (let x = t0; x < t; x += 2000) { const av = x < (e.loadStartedAt ?? Infinity) ? (o.preAvail ?? 12000) : wa; rows.push({ t: x, availMB: av, freeMB: av / 2, standbyMB: av / 2, sysMB: av, modMB: 5, pageReads: 10, pagesIn: 10, wsMB: ws, privMB: 900 }); }
        return rows; } };
    },
    startHog: () => { s.hogUsed = true; calls.push('hogStart'); return { pid: 1, status: () => ({ sizeMB: 4000, availMB: o.hogBandAvail ?? 3000, commitPct: 40 }), stop: () => calls.push('hogStop') }; },
    ollamaVersion: async () => { if (o.ollamaDown?.(calls)) throw new Error('ECONNREFUSED'); return '0.40.1'; },
    ollamaPsEmpty: async () => true,
    portListeners: async () => o.listeners ?? [],
    diskFreeGB: () => (typeof o.diskGB === 'function' ? o.diskGB() : o.diskGB ?? 78),
    startOllama: async () => { calls.push('startOllama'); o.onStartOllama?.(); },
    fileSize: (p) => (o.sizes && p in o.sizes ? o.sizes[p] : S0.files.find((x) => x.path === p)?.bytes ?? null),
    keepAwake: async () => { calls.push('keepAwake'); return true; }, killStaleHog: async () => { calls.push('killStaleHog'); return !!o.staleHog; },
    topProcesses: () => (o.top ?? [{ name: 'chrome.exe', mb: 900 }]),
    ramAvailMB: () => 15000,
  };
  return e;
}
