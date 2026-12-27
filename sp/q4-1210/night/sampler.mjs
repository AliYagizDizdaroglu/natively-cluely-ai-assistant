// q4-1210 night: the GPU memory stream (one long-running nvidia-smi -l 1). Its running state is tracked EXPLICITLY: on Windows a child ended with
// .kill() still reports exitCode null (signalCode set), so "exitCode === null" can never mean "alive" (review finding 1: a start after a stop
// was a silent no-op and every later peak was null). The stream is meant to run all night; only shutdown stops it, and start() is idempotent.
import { parseSmiLine } from './harness.mjs';

export function makeGpuSampler({ spawn, now = Date.now, parseLine = parseSmiLine, onSample = () => {} }) {
  let child = null; const samples = [];
  const alive = () => !!child && child.exitCode === null && child.signalCode === null;
  return {
    samples,
    start() {
      if (alive()) return;
      const mine = child = spawn(); let buf = '';
      mine.on?.('error', () => {});
      mine.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const v = parseLine(buf.slice(0, i)); buf = buf.slice(i + 1); if (v) { const s = { t: now(), ...v }; samples.push(s); onSample(s); } } });
    },
    stop() { const c = child; child = null; try { c?.kill(); } catch { /* gone */ } },   // explicit state: a stopped sampler is not alive, whatever exitCode says
    alive, pid: () => (alive() ? child.pid ?? null : null),   // for the exit-time kill list
    peak: (since) => { const m = samples.filter((s) => s.t >= since).map((s) => s.memMB); return m.length ? Math.max(...m) : null; },   // null = nothing sampled (never 0)
  };
}
