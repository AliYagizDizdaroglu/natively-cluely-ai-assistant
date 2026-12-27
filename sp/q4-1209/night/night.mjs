// q4-1209 night orchestrator (PREREG rev1.1): ONE process, steps in a fixed order over a dependency graph, every step rerun-safe.
//   s0 preflight -> s1 RAM test -> s2-g2, s2-g3 fit gates -> s3 comparison runs -> s4-export -> s4-grade -> s5 tally (+ RAM verdict)
// Rules: a step whose marker says "final" is skipped on a rerun (the heartbeat or the morning just starts the night again); `deps` must be satisfied (ok or
// skipped-marker), `after` only fixes the order (the dependency is allowed to have failed: S1 never stops the night, the tally always prints what exists);
// a step that THROWS is an infra failure and is retried once; a result { ok: false } is a final answer of the step (no retry, unless it sets infra: true);
// an optional --deadline HH:MM (none tonight) turns every step that has not started by then into skipped-deadline; DONE.json and events.jsonl record all of it.
// This module holds the graph and the loop only: the real wiring (env, rosters, the step functions) is run-q4.mjs, the fakes are in test/night.test.mjs.
import fs from 'node:fs';
import path from 'node:path';

export const SATISFIED = new Set(['ok', 'skipped-marker']);

// api: { s0, s1, gate(arm), runs, exportAll, grade, tally } step functions and { marker } checks, all injected
export function makeSteps(api) {
  const m = api.markers ?? {};
  return [
    { id: 's0', deps: [], run: () => api.s0(), marker: m.s0 },
    { id: 's1', deps: ['s0'], run: () => api.s1(), marker: m.s1 },                                       // S1 failing never stops the night: nothing depends on it hard
    { id: 's2-g2', deps: ['s0'], after: ['s1'], run: () => api.gate('g2'), marker: m['s2-g2'] },
    { id: 's2-g3', deps: ['s0'], after: ['s1', 's2-g2'], run: () => api.gate('g3'), marker: m['s2-g3'] },
    { id: 's3', deps: ['s0'], after: ['s1', 's2-g2', 's2-g3'], run: () => api.runs(), marker: m.s3 },
    { id: 's4-export', deps: ['s3'], run: () => api.exportAll(), marker: m['s4-export'] },
    { id: 's4-grade', deps: ['s4-export'], run: () => api.grade(), marker: m['s4-grade'] },
    { id: 's5-tally', deps: [], after: ['s0', 's1', 's2-g2', 's2-g3', 's3', 's4-export', 's4-grade'], run: (c) => api.tally(c), marker: null },   // always recomputed; refuses partial grading itself
  ];
}

export async function runNight({ steps, deps, deadlineMs = Infinity }) {
  const out = [], status = {}, startedAt = new Date(deps.now()).toISOString();
  let tallyOutcome = null;
  const done = () => ({ startedAt, finishedAt: new Date(deps.now()).toISOString(), deadline: Number.isFinite(deadlineMs) ? new Date(deadlineMs).toISOString() : null, allOk: out.length === steps.length && out.every((s) => SATISFIED.has(s.status)), outcome: tallyOutcome, steps: out });
  try {
    for (const step of steps) {
      const t0 = deps.now();
      const rec = (st, note = '', extra = {}) => {
        status[step.id] = st; const r = { id: step.id, status: st, note, ...extra }; out.push(r);
        deps.log(`${new Date(deps.now()).toISOString()} ${step.id} ${st} ${Math.round((deps.now() - t0) / 1000)}s${note ? ' ' + note : ''}`);
        deps.event({ type: 'step', id: step.id, status: st, note, ...extra });
      };
      const blocked = step.deps.filter((d) => !SATISFIED.has(status[d]));
      if (blocked.length) { rec('skipped-dep', `blocked by ${blocked.join(',')}`); continue; }
      if (deps.now() >= deadlineMs) { rec('skipped-deadline', `deadline ${new Date(deadlineMs).toISOString()} reached`); continue; }
      if (step.marker?.()) { rec('skipped-marker'); continue; }
      let res, tries = 0;
      for (;;) {
        tries++;
        try { res = await step.run({ status: { ...status } }); } catch (e) { res = { ok: false, thrown: true, note: `error: ${String(e.message).slice(0, 200)}` }; }
        if (res?.ok === false && (res.thrown || res.infra) && tries < 2) { deps.event({ type: 'step-retry', id: step.id, note: res.note ?? '' }); continue; }
        break;
      }
      if (step.id === 's5-tally' && res?.outcome) tallyOutcome = res.outcome;
      if (res?.ok === false) rec(res.thrown ? 'error' : 'failed', res.note ?? '', { tries });
      else rec('ok', res?.note ?? '', tries > 1 ? { tries } : {});
    }
  } finally { deps.writeDone(done()); }
  return done();
}

// real deps: a log file, events.jsonl and DONE.json; none of them ever holds a prompt or an answer
export function makeRealDeps({ outDir, logFile, doneFile }) {
  fs.mkdirSync(outDir, { recursive: true });
  return {
    now: Date.now,
    log: (l) => { fs.appendFileSync(logFile, l + '\n'); console.log(l); },
    event: (e) => fs.appendFileSync(path.join(outDir, 'events.jsonl'), JSON.stringify({ at: new Date().toISOString(), ...e }) + '\n'),
    writeDone: (d) => fs.writeFileSync(doneFile, JSON.stringify(d, null, 1)),
  };
}

export function parseArgs(argv) {
  const a = { deadline: undefined, out: undefined };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--deadline' && argv[i + 1]) a.deadline = argv[++i];
    else if (argv[i] === '--out' && argv[i + 1]) a.out = argv[++i];
    else throw new Error('usage: node run-q4.mjs [--deadline HH:MM] [--out DIR]   (no deadline = run to the end)');
  }
  return a;
}
// --deadline HH:MM = the next occurrence of that local time
export function parseDeadline(s, now = new Date()) {
  if (s === undefined) return Infinity;
  const m = /^(\d{1,2}):(\d{2})$/.exec(s); if (!m || +m[1] > 23 || +m[2] > 59) throw new Error(`bad --deadline "${s}" (want HH:MM)`);
  const d = new Date(now); d.setHours(+m[1], +m[2], 0, 0); if (d <= now) d.setDate(d.getDate() + 1);
  return d.getTime();
}
