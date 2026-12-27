// q4-1210 night: the measurement-window rule (PREREG night order, N7). No build, test, tsc, smoke, grading or agent work runs while a step-1 unit or
// a step-3 run is in its window. Inside a window a node / tsc / vitest / esbuild / claude process that is NOT ours (our own pids and their descendants)
// and NOT the app (the app's root pids and their descendants) and that does work = INFRA for that unit (rerun once). Pure over process snapshots
// [{pid, ppid, name, cpuS, cmd?}] taken by env.mjs; the controller's idle `claude` or an idle MCP `node` is NOT work: a burst of CPU is (builder threshold).
// Also void at once: a NEW node/tsc/vitest/esbuild process whose command line names the app worktree (a build or test of the app tree).
import { OVERLAP, OVERLAP_CAL } from './config.mjs';
import { pct } from './harness.mjs';

const lc = (s) => String(s ?? '').toLowerCase().split(String.fromCharCode(92)).join('/');

function descendants(roots, procs) {
  const set = new Set(roots), kids = new Map();
  for (const p of procs) { if (!kids.has(p.ppid)) kids.set(p.ppid, []); kids.get(p.ppid).push(p.pid); }
  const queue = [...roots];
  while (queue.length) for (const k of kids.get(queue.pop()) ?? []) if (!set.has(k)) { set.add(k); queue.push(k); }
  return set;
}

export function makeOverlap({ ours = () => [], app = () => [], cfg = OVERLAP } = {}) {
  let first = null, prev = null; const seenAtStart = new Set(), hits = [], top = []; let lastTop = -Infinity;
  const nameOk = (p) => cfg.names.test(String(p.name ?? ''));
  const worktreeTool = (p) => /^(node|tsc|vitest|esbuild)(\.exe)?$/i.test(String(p.name ?? '')) && cfg.worktreeMarks.some((m) => lc(p.cmd).includes(lc(m)));
  return {
    // snap = { t, procs }; called every cfg.probeMs
    observe(snap) {
      const procs = snap.procs ?? [], mine = descendants(ours(), procs), theApp = descendants(app(), procs);
      if (!first) { first = snap; for (const p of procs) seenAtStart.add(p.pid); }
      const cpuPrev = new Map((prev?.procs ?? []).map((p) => [p.pid, p.cpuS]));
      const delta = (p) => (cpuPrev.has(p.pid) ? p.cpuS - cpuPrev.get(p.pid) : seenAtStart.has(p.pid) ? 0 : p.cpuS);   // new since the window start: its whole CPU time is inside the window
      for (const p of procs) {
        if (!nameOk(p) || mine.has(p.pid) || theApp.has(p.pid)) continue;
        const d = delta(p);
        if (d >= cfg.burstCpuSec) hits.push({ t: snap.t, pid: p.pid, name: p.name, why: 'cpu', cpuS: +d.toFixed(2) });
        else if (worktreeTool(p) && !seenAtStart.has(p.pid)) hits.push({ t: snap.t, pid: p.pid, name: p.name, why: 'app-worktree-tool' });
      }
      if (snap.t - lastTop >= cfg.everyMs) {   // the 60-s top-10 record: names, pids, CPU used in the interval (never command lines)
        lastTop = snap.t;
        top.push({ t: snap.t, top: procs.map((p) => ({ pid: p.pid, name: p.name, cpuS: +delta(p).toFixed(2), ours: mine.has(p.pid), app: theApp.has(p.pid) })).sort((a, b) => b.cpuS - a.cpuS).slice(0, cfg.topN) });
      }
      prev = snap;
    },
    get hits() { return hits; },
    get top() { return top; },
    foreign: () => hits.length > 0,
  };
}

// fix round 1 (H5): the 60-s calibration with the camera page open and no model: per 10-s window, the largest CPU use of any foreign watched-name process (the quantity the
// burst rule compares); the unit threshold = max(1.5 s, 3 x the p95 of those windows); a p95 already over 5 s refuses the night (the machine is not quiet enough to measure).
export function overlapCalibration(snaps, { ours = () => [], app = () => [], cfg = OVERLAP, cal = OVERLAP_CAL } = {}) {
  const wins = [];
  for (let i = 1; i < snaps.length; i++) {
    const before = new Map((snaps[i - 1].procs ?? []).map((p) => [p.pid, p.cpuS])), procs = snaps[i].procs ?? [], mine = descendants(ours(), procs), theApp = descendants(app(), procs);
    let max = 0;
    for (const p of procs) { if (!cfg.names.test(String(p.name ?? '')) || mine.has(p.pid) || theApp.has(p.pid) || !before.has(p.pid)) continue; max = Math.max(max, p.cpuS - before.get(p.pid)); }
    wins.push(max);
  }
  const p95S = wins.length ? pct(wins, 0.95) : 0, refuse = p95S > cal.refuseP95S;
  return { windows: wins.map((x) => +x.toFixed(2)), p95S, thresholdS: Math.max(cal.minThresholdS, cal.factor * p95S), refuse, why: refuse ? `foreign CPU p95 ${p95S.toFixed(2)} s per 10 s window > ${cal.refuseP95S} s` : null };
}
