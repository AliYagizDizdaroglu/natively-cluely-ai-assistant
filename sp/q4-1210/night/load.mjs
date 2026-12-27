// q4-1210 night fix round 1 (B1, L3): the wait for llama-server's /health, pure over injected pieces so the race with our own stop is testable.
// The memory stop kills llama-server and clears the env's proc WHILE this loop polls: the loop must notice ("stopped") instead of reading the cleared proc.
// It is bounded by wall time (maxMs), not by an iteration count: a probe that takes its 2-s fetch timeout would otherwise stretch 300 iterations to ~900 s.
export async function waitHealthy({ proc, isCurrent, health, sleep, now, maxMs }) {
  const t0 = now();
  while (now() - t0 < maxMs) {
    if (!isCurrent()) return { ok: false, stopped: true, error: 'stopped (memory stop)' };
    if (proc.exitCode !== null) return { ok: false, error: `llama-server exited with code ${proc.exitCode}` };
    try { if ((await health()) === 200) return { ok: true }; } catch { /* not up yet */ }
    await sleep(1000);
  }
  return { ok: false, error: 'health timeout' };
}
