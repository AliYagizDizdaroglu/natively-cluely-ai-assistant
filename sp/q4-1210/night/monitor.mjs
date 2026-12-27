// q4-1210 night: the WINDOW monitor, shared by every step-1 unit and every q2g run (PREREG 0 and 1.2). While a window is open it
//   every 2 s   : feeds the memory stop (N3) from the sampler's newest row; a fire stops llama-server (and frees the hog) AT ONCE (never waits for a probe);
//   every 10 s  : takes a process snapshot for the measurement-window rule (overlap.mjs) and for WoW presence (any sample that sees WoW = "WoW present");
//   every 60 s  : records WoW's private bytes / working set / per-process VRAM with the matched image name, the pagefile (allocated, in use), C: free,
//                 the top-10 processes (in overlap), the camera-page heartbeat check (step 1), and whether each watched main pid is still alive.
// The slow probes (PowerShell, nvidia-smi) run DETACHED from the 2-s loop so they can never delay the memory stop. env is injected; nothing here knows the OS.
import { MEM_STOP, OVERLAP, FAILCLOSED } from './config.mjs';
import { makeMemStop } from './memstop.mjs';
import { makeOverlap } from './overlap.mjs';
import { wowRecord, wowSeen, wowNames, wowProcs } from './wow.mjs';
import { parseHeartbeats, checkAt } from './heartbeat.mjs';

export function makeMonitor({ env, clock, withHeartbeat = false, ours = () => [], app = () => [], watched = [], onMemStop = async () => {}, onSamplerDead = async () => {}, overlapCfg = OVERLAP }) {
  const mem = makeMemStop(), ov = makeOverlap({ ours, app, cfg: overlapCfg }), wowRecs = [], minutes = [], hb = [], exits = [], pending = new Set();
  const dead = new Set(), probeWow = new Set(); let stopped = false, loop = null, tickN = 0, lastProcs = [], handled = false, lastKey = null, lastNewAt = clock.now(), samplerDead = false;
  const detach = (p) => { pending.add(p); p.catch(() => {}).finally(() => pending.delete(p)); };

  async function probe() { lastProcs = (await env.procs()) ?? []; for (const p of wowProcs(lastProcs)) probeWow.add(p.name); ov.observe({ t: clock.now(), procs: lastProcs }); }
  async function minute() {
    const t = clock.now(), procs = await env.procs().catch(() => lastProcs) ?? lastProcs; lastProcs = procs;
    const vram = await env.vramApps().catch(() => []);
    wowRecs.push(wowRecord({ t, procs, vram }));
    const pagefile = await env.pagefile().catch(() => null), cFreeGB = await env.cFreeGB().catch(() => null);
    minutes.push({ t, pagefile, cFreeGB, eye: env.effectState?.() ?? null });
    if (withHeartbeat) { const text = env.readHeartbeats(), tc = clock.now(); hb.push({ t: tc, ...checkAt(parseHeartbeats(text), tc) }); }   // live 12-11: the age is taken AFTER the read (t is seconds old by now: a newer beat read as negative = stale)
    for (const w of watched) if (!dead.has(w.pid) && !env.pidAlive(w.pid)) { dead.add(w.pid); exits.push({ name: w.name, pid: w.pid, at: t, code: env.exitCode?.(w.pid) ?? null }); }
  }

  async function tick() {
    // M4: a typeperf reading is one sample however many ticks see it (the key is its own timestamp); H4c: no NEW reading for 10 s = the sampler is dead -> stop llama-server (INFRA)
    const row = env.latestRow?.() ?? null, key = row ? (row.availT !== undefined ? row.availT : row.t) : null;
    if (key != null && key !== lastKey) {
      lastKey = key; lastNewAt = clock.now();
      const fired = mem.feed({ availMB: row.availMB, commitPct: row.commitPct }, clock.now());
      if (fired && !handled) { handled = true; await onMemStop(fired); }
    } else if (!handled && !samplerDead && clock.now() - lastNewAt >= FAILCLOSED.samplerDeadMs) { samplerDead = true; handled = true; await onSamplerDead(); }
    if (tickN % (OVERLAP.probeMs / MEM_STOP.sampleMs) === 0) detach(probe());
    if (tickN % (60000 / MEM_STOP.sampleMs) === 0) detach(minute());
    tickN++;
  }
  async function run() { while (!stopped) { await tick(); if (stopped) break; await clock.sleep(MEM_STOP.sampleMs); } }

  return {
    start() { loop = run(); },
    async stop() { stopped = true; await loop; await minute().catch(() => {}); await Promise.all([...pending]); },
    summary() {
      const wow = wowSeen(wowRecs) || probeWow.size > 0;   // any 10-s probe or 60-s record that saw a WoW image
      return { memStop: mem.fired, samplerDead, wowRecords: wowRecs, wow, wowNames: [...new Set([...wowNames(wowRecs), ...probeWow])].sort(), minutes, heartbeatChecks: hb, exits, overlap: { foreign: ov.foreign(), hits: ov.hits, top: ov.top } };
    },
    get memStop() { return mem.fired; },
    get halted() { return !!mem.fired || samplerDead; },   // the unit/run stops going forward on a memory stop OR a dead sampler (no safety net = no more load)
    wowNow: () => wowSeen(wowRecs) || probeWow.size > 0,
  };
}
