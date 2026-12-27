// q4-1207 night orchestrator. ONE process, started detached later by the controller; one log line per step -> night.log; DONE.json at the end.
//   S1 start the GSQ download task      S2 fu chain: run-fu -> export-fu -> graders -> tally-fu (stdout -> fu/tally-fu.out.txt)
//   S3 wait for gsq-dl/status.json done='OK' (poll 5 min; FAILED or the deadline stops the GSQ steps)
//   S4 run-g --gate0 (a failed gate stops the GSQ steps)   S5 run-g --fu, --full   S6 export-g -> graders (NIGHT\grade copy) -> tally-g
// Rules: strictly in order; each child runs to exit and its exit code is recorded; a failed step skips only the steps that depend on it
// (S2 failing does not stop S3-S5; tally-g then reports step 5 INCOMPLETE); rerun-safe (a step whose output marker exists is skipped);
// --dry swaps every child call for a fake (and writes night-dry.log / DONE-dry.json, never the real ones).
// usage: node night.mjs [--dry] [--deadline HH:MM]      (default deadline 12:00 local, the next occurrence)
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseStopAt } from 'file:///C:/Users/sotka/OneDrive/Masa%C3%BCst%C3%BC/natively-lab/sp/q4-1206/harness/lib/plan.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SP = path.join(HERE, '..', '..');   // ...\natively-lab\sp
export const TASK = 'Natively-gsq-download';
export const POLL_MS = 5 * 60000;
const SATISFIED = new Set(['ok', 'skipped-marker']);
const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

export function makeSteps({ nightDir = HERE, fuDir = path.join(HERE, '..', 'fu'), node = process.execPath } = {}) {
  const ps = `$ErrorActionPreference = 'Stop'; Enable-ScheduledTask -TaskName '${TASK}' | Out-Null; Start-ScheduledTask -TaskName '${TASK}'`;
  const fu = (id, deps, args, extra = {}) => ({ id, deps, cmd: { exe: node, args, cwd: fuDir, ...extra } });
  const g = (id, deps, args) => ({ id, deps, cmd: { exe: node, args, cwd: nightDir } });
  const graders = path.join('grade', 'run-graders.mjs');
  return [
    { id: 's1-dl', deps: [], cmd: { exe: 'powershell', args: ['-NoProfile', '-Command', ps], cwd: nightDir } },
    fu('s2-run-fu', [], ['run-fu.mjs']),
    fu('s2-export-fu', ['s2-run-fu'], ['export-fu.mjs']),
    { ...fu('s2-grade-fu', ['s2-export-fu'], [graders]), retryOnce: true },   // graded files are skipped on a rerun
    fu('s2-tally-fu', ['s2-grade-fu'], ['tally-fu.mjs'], { stdoutFile: path.join(fuDir, 'tally-fu.out.txt') }),
    { id: 's3-wait', deps: [], wait: true },   // no dependency on S1: the download may be running by other means; it ends on FAILED or the deadline,
    { id: 's4-gate0', deps: ['s3-wait'], gate: true, cmd: { exe: node, args: ['run-g.mjs', '--gate0'], cwd: nightDir } },
    g('s5-fu', ['s4-gate0'], ['run-g.mjs', '--fu']),
    g('s5-full', ['s4-gate0'], ['run-g.mjs', '--full']),
    g('s6-export', ['s5-fu', 's5-full'], ['export-g.mjs']),
    { ...g('s6-grade', ['s6-export'], [graders]), retryOnce: true },
    g('s6-tally', ['s6-grade'], ['tally-g.mjs']),
  ];
}

export async function runNight({ deps, steps, deadlineMs }) {
  const out = [], status = {}, startedAt = new Date(deps.now()).toISOString();
  const done = (extra = {}) => ({ startedAt, finishedAt: new Date(deps.now()).toISOString(), deadline: new Date(deadlineMs).toISOString(), dry: !!deps.dry, allOk: out.length === steps.length && out.every((s) => SATISFIED.has(s.status)), steps: out, ...extra });
  try {
    for (const step of steps) {
      const t0 = deps.now();
      const rec = (st, exit = null, note = '', extra = {}) => {
        status[step.id] = st; const r = { id: step.id, status: st, exit, note, ...extra }; out.push(r);
        deps.log(`${new Date(deps.now()).toISOString()} ${step.id} ${st} exit=${exit ?? '-'} ${Math.round((deps.now() - t0) / 1000)}s${note ? ' ' + note : ''}`);
      };
      // S4: the verdict, reasons and attempts come from out/gate0.json, read whatever run-g's exit code was (real run-g exits 1 on anything but PASS)
      const gate = () => {
        const g0 = deps.readGate0(), info = g0 ? { verdict: g0.verdict ?? (g0.pass === true ? 'PASS' : 'missing'), reasons: g0.reasons ?? [], attempts: g0.attempts ?? [] } : { verdict: 'missing', reasons: [], attempts: [] };
        return { pass: g0?.pass === true, info, note: `gate 0 ${info.verdict}: ${info.reasons.join('; ').slice(0, 400)}` };
      };
      const blocked = step.deps.filter((d) => !SATISFIED.has(status[d]));
      if (blocked.length) { rec('skipped-dep', null, `blocked by ${blocked.join(',')}`); continue; }
      if (step.wait) {   // S3: poll the download status
        for (;;) {
          const s = deps.readStatus();
          deps.log(`${new Date(deps.now()).toISOString()} s3-poll done=${s?.done ?? 'pending'}${Object.entries(s?.files ?? {}).map(([n, f]) => ` ${n}:${f.state}${f.have != null ? ` ${f.have}/${f.want}` : ''}`).join('')}`);
          if (s?.done === 'OK') { rec('ok', null, 'download OK'); break; }
          if (s?.done === 'FAILED') { rec('failed', null, 'download FAILED'); break; }
          if (deps.now() >= deadlineMs) { rec('failed', null, `deadline ${new Date(deadlineMs).toISOString()} reached, download not done`); break; }
          await deps.sleep(Math.min(POLL_MS, deadlineMs - deps.now()));
        }
        continue;
      }
      let exit = null, skipped = false;
      if (deps.isDone(step)) skipped = true;
      else {
        let rerun = '';
        try {
          exit = await deps.run(step);
          if (exit !== 0 && step.retryOnce) { rerun = `rerun after exit ${exit}`; exit = await deps.run(step); }
        } catch (e) { rec('error', null, String(e.message).slice(0, 200)); continue; }
        if (exit !== 0) { if (step.gate) { const g = gate(); rec('failed', exit, g.note + '; the GSQ steps stop', { gate0: g.info }); } else rec('failed', exit, rerun); continue; }
        if (rerun) { rec('ok', exit, rerun); continue; }
      }
      if (step.gate) {   // S4: the gate's verdict is in out/gate0.json, a skipped run included
        const g = gate();
        if (!g.pass) { rec('failed', exit, g.note + '; the GSQ steps stop', { gate0: g.info }); continue; }
        rec(skipped ? 'skipped-marker' : 'ok', exit, g.note, { gate0: g.info }); continue;
      }
      rec(skipped ? 'skipped-marker' : 'ok', exit);
    }
  } finally { deps.writeDone(done()); }
  return done();
}

// ---- markers: a step is done when its own output exists and is complete -------------------------------------------------------------
export function makeMarkers({ nightDir = HERE, fuDir = path.join(HERE, '..', 'fu'), gsqStatus = path.join(SP, 'q4-1207', 'gsq-dl2', 'status.json') } = {}) {
  const rd = (f) => { try { return J(f); } catch { return null; } };
  const complete = (dir, ids) => ids.every((id) => rd(path.join(dir, 'out', `${id}.json`))?.header?.status === 'complete');
  const graded = (dir) => { const o = rd(path.join(dir, 'grade', 'order.json')); return Array.isArray(o) && o.length > 0 && o.every((t) => fs.existsSync(path.join(dir, 'grade', 'verdicts', `${t}.json`))); };
  return {
    's1-dl': () => rd(gsqStatus)?.done === 'OK',
    's2-run-fu': () => complete(fuDir, [1, 2, 3, 4, 5, 6, 7, 8].map((k) => `fu${k}`)),
    's2-export-fu': () => fs.existsSync(path.join(fuDir, 'blind', 'KEY.json')),
    's2-grade-fu': () => graded(fuDir),
    's2-tally-fu': () => { try { return fs.readFileSync(path.join(fuDir, 'tally-fu.out.txt'), 'utf8').includes('PRIMARY RULE'); } catch { return false; } },
    's3-wait': () => false,
    's4-gate0': () => { const g = rd(path.join(nightDir, 'out', 'gate0.json')); return g?.verdict === 'PASS' || g?.verdict === 'FAIL' || (g?.verdict === undefined && g?.pass === true); },   // INCONCLUSIVE is not final
    's5-fu': () => complete(nightDir, [1, 2, 3, 4].map((k) => `g-fu${k}`)),
    's5-full': () => complete(nightDir, [1, 2].map((k) => `g-full${k}`)),
    's6-export': () => fs.existsSync(path.join(nightDir, 'blind', 'KEY.json')),
    's6-grade': () => graded(nightDir),
    's6-tally': () => fs.existsSync(path.join(nightDir, 'tally-g.json')),
  };
}

// ---- deps -----------------------------------------------------------------------------------------------------------------------------
export function makeDryDeps({ log = console.log, now = Date.now } = {}) {
  let done = null;
  return { dry: true, run: async () => 0, isDone: () => false, readStatus: () => ({ done: 'OK' }), readGate0: () => ({ pass: true }), now, sleep: async () => {}, log, writeDone: (d) => { done = d; }, get done() { return done; } };
}

export function makeRealDeps({ nightDir = HERE, markers, gsqStatus, logFile, doneFile }) {
  const logs = path.join(nightDir, 'logs'); fs.mkdirSync(logs, { recursive: true });
  const rd = (f) => { try { return J(f); } catch { return null; } };
  return {
    dry: false,
    // a child runs to exit; stdout/stderr go to files (never to this process's log): numbers and ids only are expected there
    run: (step) => new Promise((resolve, reject) => {
      const so = fs.openSync(step.cmd.stdoutFile ?? path.join(logs, `${step.id}.out.txt`), step.cmd.stdoutFile ? 'w' : 'a'), se = fs.openSync(path.join(logs, `${step.id}.err.txt`), 'a');
      const close = () => { fs.closeSync(so); fs.closeSync(se); };
      const p = spawn(step.cmd.exe, step.cmd.args, { cwd: step.cmd.cwd, stdio: ['ignore', so, se], windowsHide: true });
      p.on('error', (e) => { close(); reject(e); });
      p.on('close', (code) => { close(); resolve(code ?? -1); });
    }),
    isDone: (step) => !!markers[step.id]?.(),
    readStatus: () => rd(gsqStatus),
    readGate0: () => rd(path.join(nightDir, 'out', 'gate0.json')),
    now: Date.now, sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    log: (l) => { fs.appendFileSync(logFile, l + '\n'); console.log(l); },
    writeDone: (d) => fs.writeFileSync(doneFile, JSON.stringify(d, null, 1)),
  };
}

export function parseArgs(argv) {
  const a = { dry: false, deadline: undefined };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dry') a.dry = true;
    else if (argv[i] === '--deadline' && argv[i + 1]) a.deadline = argv[++i];
    else throw new Error('usage: node night.mjs [--dry] [--deadline HH:MM]');
  }
  return a;
}
export function parseDeadline(s, now = new Date()) {
  try { return parseStopAt(s ?? '12:00', now); } catch { throw new Error(`bad --deadline "${s}" (want HH:MM)`); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2)), deadline = parseDeadline(args.deadline), sfx = args.dry ? '-dry' : '';
  const gsqStatus = path.join(SP, 'q4-1207', 'gsq-dl2', 'status.json');
  const logFile = path.join(HERE, `night${sfx}.log`), doneFile = path.join(HERE, args.dry ? 'DONE-dry.json' : 'DONE.json');
  const deps = args.dry ? { ...makeDryDeps({ log: (l) => { fs.appendFileSync(logFile, l + '\n'); console.log(l); } }), writeDone: (d) => fs.writeFileSync(doneFile, JSON.stringify(d, null, 1)) }
    : makeRealDeps({ markers: makeMarkers({ gsqStatus }), gsqStatus, logFile, doneFile });
  const r = await runNight({ deps, steps: makeSteps(), deadlineMs: deadline.getTime() });
  process.exit(r.allOk ? 0 : 1);
}
