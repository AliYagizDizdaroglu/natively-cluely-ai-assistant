// q4-1210 night step 1: the DECISION RULE for shipping `-lm none` (PREREG 1.4), pure over the facts of the units. Nothing here touches the machine.
// facts of one attempt of one unit (f), built by unit1.mjs from the sampler rows, the 60-s probes, the event logs and the llama-server log:
//   wow, wowNames            any WoW image seen in any sample of the unit (names only)
//   n, ok, fw[]              requests started / ended ok; first word per slot in ms, null = none (+Infinity)
//   memStop                  null | { why }  (the memory stop fired; llama-server was stopped at once)
//   hostAlloc, vramLines     counts of the two llama-server log line classes; loadError: null | text
//   llamaAliveEnd            llama-server was still running at the end of the tail
//   e2004                    Resource-Exhaustion-Detector entries inside the window; events: [{ id: 1000|1001, proc }]; exits: [{ name, code|null }] (watched main pids)
//   heartbeat {live}, eyeEnd, broadcastAliveEnd, thermalHot, foreignWork, ram {valid, availMin, availP10, headroomMin}
// PASS iff criteria 1-6; FAIL / INCONCLUSIVE per the lists in PREREG 1.4; WoW present turns the "foreign load" failures into INCONCLUSIVE (N1 ruling).
import { RULE1, HOG } from './config.mjs';
import { median, pct } from './harness.mjs';

const fwNum = (x) => (x == null ? Infinity : x);
const diff = (a, b) => (a === b ? 0 : a - b);   // Infinity - Infinity = 0 (both missed)

// crash evidence for a watched main pid that exited (PREREG 1.4): a 1000/1001 event naming it, a non-zero exit code, or (U1 only) event 2004 in the window
export const crashEvidence = (exit, f, { u1 = true } = {}) => f.events?.some((e) => (e.id === 1000 || e.id === 1001) && String(e.proc).toLowerCase() === String(exit.name).toLowerCase())
  || (exit.code != null && exit.code !== 0) || (u1 && (f.e2004 ?? 0) > 0);

// INFRA reasons: the unit's result is not usable (retry once, then INCONCLUSIVE; never PASS, never FAIL). A host allocation line or crash evidence is a RESULT, not infra.
export function infraReasons(f, { u1 = true } = {}) {
  const r = [];
  if (!f.ram?.valid) r.push('RAM metrics invalid (< 50% of the expected samples)');
  if (f.broadcastAliveEnd === false) r.push('Broadcast not running at the end'); else if (f.eyeEnd !== 'on') r.push(`eye contact ${f.eyeEnd ?? 'unknown'} at the end`);
  if (f.thermalHot) r.push('thermal void (>= 90 C)');
  if (!f.heartbeat?.live) r.push('camera page heartbeat missing or not live (the load was not present)');
  if (f.foreignWork) r.push('foreign CPU work in the window (node/tsc/vitest/esbuild/claude outside ourPids and the app)');
  if (f.loadError && !(f.hostAlloc > 0)) r.push(`load error without a host allocation line: ${String(f.loadError).slice(0, 80)}`);
  if (f.samplerDead) r.push('RAM sampler dead (no new reading for 10 s): llama-server was stopped');
  if (f.vramLines > 0) r.push(`VRAM fit failure (${f.vramLines} log lines)`);
  for (const e of f.exits ?? []) if (!crashEvidence(e, f, { u1 })) r.push(`watched main pid ${e.name} exited without crash evidence (closed by user?)`);
  if (!f.memStop && f.llamaAliveEnd === false && !(f.hostAlloc > 0)) r.push('llama-server died without a host allocation line and was not stopped by us');
  return r;
}

// how the orchestrator disposes of an attempt: 'final' (a RESULT: a memory stop, a host allocation line, a watched exit WITH crash evidence: PREREG 1.4 "WoW present or not",
// "RESULTS are never retried", so an INFRA reason on the same attempt must not buy a rerun that could erase it), 'infra' (retry once, then INCONCLUSIVE) or 'valid'
export const disposition = (f, o) => (f.memStop || f.hostAlloc > 0 || (f.exits ?? []).some((e) => crashEvidence(e, f, o)) ? 'final' : infraReasons(f, o).length ? 'infra' : 'valid');

// criterion 5 (latency). ref = { label: 'U0' | 'R1', fw: [..] (slot or position order), p50, p90 }
export function latency(fw1, ref) {
  const f1 = fw1.map(fwNum), parts = [];
  if (!ref) return { usable: false, parts, max: Math.max(...f1) };
  const n = ref.label === 'R1' ? ref.fw.length : Math.min(f1.length, ref.fw.length);
  const a = f1.slice(0, n), b = ref.fw.slice(0, n).map(fwNum);
  const p50 = ref.p50 ?? median(b), p90 = ref.p90 ?? pct(b, 0.9);
  const d = median(a.map((x, i) => diff(x, b[i]))), dLim = Math.max(RULE1.pairedMedianRel * p50, RULE1.pairedMedianFloorMs);
  if (!(d <= dLim)) parts.push(`paired median first-word diff ${d} > ${dLim} (${ref.label})`);
  const q90 = pct(a, 0.9), qLim = Math.max(RULE1.p90Rel * p90, p90 + RULE1.p90AddMs);
  if (!(q90 <= qLim)) parts.push(`p90 ${q90} > ${qLim} (${ref.label})`);
  const max = Math.max(...f1); if (!(max <= RULE1.maxFwMs)) parts.push(`max first word ${max} > ${RULE1.maxFwMs}`);
  return { usable: true, ref: ref.label, parts, medianDiff: d, p90: q90, max };
}
// "always max <= 8,333" holds even with no reference; the reference parts need one
export const latencyMaxOnly = (fw1) => { const max = Math.max(...fw1.map(fwNum)); return max <= RULE1.maxFwMs ? [] : [`max first word ${max} > ${RULE1.maxFwMs}`]; };

// U1-P pressure (N10): headroom at spawn < 16,384 MB AND % committed >= 85 in >= 80% of the hold's samples; a load that FAILED under such a headroom counts
export function pressureCreated({ headroomAtSpawnMB, holdCommitPcts, loadFailed = false }, p = HOG.pressure) {
  if (!(headroomAtSpawnMB < p.headroomMaxMB)) return { created: false, why: `commit headroom at spawn ${headroomAtSpawnMB} MB >= ${p.headroomMaxMB}` };
  if (loadFailed) return { created: true, why: 'the load failed under the headroom' };
  const xs = (holdCommitPcts ?? []).filter((x) => typeof x === 'number');
  const frac = xs.length ? xs.filter((x) => x >= p.commitPctMin).length / xs.length : 0;
  return frac >= p.commitFrac ? { created: true, frac } : { created: false, why: `% committed >= ${p.commitPctMin} in ${(frac * 100).toFixed(0)}% of the hold's samples (< ${p.commitFrac * 100}%)`, frac };
}

// criterion 6. p = { status: 'NOT-RUN' | 'UNTESTED' | 'DONE', cause, pressure: {created, why}, loadOk, hostAlloc, ok, maxFw, crashExit }
export function judgeU1P(p) {
  if (!p || p.status === 'NOT-RUN') return { tested: false, pass: true, note: `commit pressure untested: ${p?.cause ?? 'U1-P not run'}`, fails: [] };
  if (p.status === 'UNTESTED') return { tested: false, pass: true, note: `commit pressure untested: ${p.cause}`, fails: [] };
  if (!p.pressure?.created) return { tested: false, pass: true, note: `commit pressure untested: ${p.pressure?.why ?? p.cause ?? 'pressure not created'}`, fails: [] };
  const fails = [];
  if (!p.loadOk) fails.push(`load failed under pressure${p.hostAlloc > 0 ? ' with a host allocation line' : ''}`);
  else {
    if (p.hostAlloc > 0) fails.push(`${p.hostAlloc} host allocation line(s)`);
    if (p.ok !== RULE1.u1pOk) fails.push(`${p.ok}/${RULE1.u1pOk} ok`);
    if (!(p.maxFw <= RULE1.u1pMaxFwMs)) fails.push(`max first word ${p.maxFw} > ${RULE1.u1pMaxFwMs}`);
  }
  if (p.crashExit) fails.push('a watched main pid exited with crash evidence');   // event 2004 is RECORDED, not judged: the hog causes it
  return { tested: true, pass: fails.length === 0, note: fails.length ? `U1-P FAILED: ${fails.join('; ')}` : 'U1-P held under pressure', fails };
}

// the verdict. u1 = U1's final attempt facts; u0 = U0's final attempt facts or null (skipped / invalid twice / stopped); ref = R1 reference or null; u1p = see judgeU1P
// u1 = the facts of U1's LAST attempt: if they carry INFRA reasons the unit was invalid on its final attempt (the orchestrator reruns once first) = INCONCLUSIVE
export function judgeStep1({ u1, u0 = null, ref = null, u1p = null, u0Ran = false }) {
  const wow = !!u1.wow, fails = [], incs = [], crit = {}, notes = [];
  const foreign = (msg) => (wow ? incs.push(`${msg} (WoW present: foreign load)`) : fails.push(`${msg} (WoW absent)`));
  const hostAlloc = u1.hostAlloc > 0, crashExits = (u1.exits ?? []).filter((e) => crashEvidence(e, u1));
  // FAIL on hard evidence whether or not WoW is present
  if (hostAlloc) fails.push(`${u1.hostAlloc} host allocation line(s) in the llama-server log`);
  for (const e of crashExits) fails.push(`watched main pid ${e.name} exited with crash evidence`);
  if (u1.memStop) {
    (wow ? incs : fails).push(wow ? `memory stop fired (${u1.memStop.why}): stopped to protect WoW` : `memory stop fired (${u1.memStop.why}); criteria 3/4 failed by definition`);
    crit.stopped = true;
  } else {
    const infra = infraReasons(u1);
    if (infra.length) incs.push(`U1 invalid: ${infra.join('; ')}`);
    else {
      const ok = u1.ok === RULE1.okRequired && u1.n === RULE1.okRequired;
      crit.c2 = ok; if (!ok) fails.push(`${u1.ok}/${u1.n} ok (need ${RULE1.okRequired}/${RULE1.okRequired})`);
      crit.c1 = !hostAlloc && !crashExits.length && (u1.e2004 ?? 0) === 0 && u1.llamaAliveEnd !== false;
      if ((u1.e2004 ?? 0) > 0) foreign(`${u1.e2004} event-2004 entr${u1.e2004 === 1 ? 'y' : 'ies'} in U1`);
      const m = u1.ram ?? {};
      crit.c3 = m.availMin >= RULE1.availMinMB && m.availP10 >= RULE1.availP10MB;
      if (!crit.c3) foreign(`Available min ${m.availMin} / p10 ${m.availP10} MB (need >= ${RULE1.availMinMB} / ${RULE1.availP10MB})`);
      crit.c4 = m.headroomMin >= RULE1.headroomMinMB;
      if (!crit.c4) foreign(`commit headroom min ${m.headroomMin} MB < ${RULE1.headroomMinMB}`);
      const usable0 = u0 && !u0.wow && !u0.memStop && infraReasons(u0).length === 0 && u0.fw?.length === u1.fw.length;
      const reference = usable0 ? { label: 'U0', fw: u0.fw } : ref && !u0Ran ? { label: 'R1', ...ref } : null;   // L4: R1 only when U0 was skipped (WoW), never because U0 ran and was invalid
      const lat = latency(u1.fw, reference); crit.c5 = lat.usable && lat.parts.length === 0; crit.latency = lat;
      if (!lat.usable) {
        const m5 = latencyMaxOnly(u1.fw); if (m5.length) foreign(m5[0]);
        incs.push('no latency reference usable');
      } else for (const part of lat.parts) foreign(`latency: ${part}`);
      notes.push(`latency reference: ${lat.usable ? (reference.label === 'R1' ? 'q4-1209 out/s1-R1.json (R1 = L1 flags, idle, 12-09)' : 'U0 (paired by slot)') : 'none'}`);
    }
  }
  const six = judgeU1P(u1p); crit.c6 = six;
  if (six.tested && !six.pass) fails.push(six.note);
  notes.push(six.note);
  const verdict = fails.length ? 'FAIL' : incs.length ? 'INCONCLUSIVE' : 'PASS';
  const label = verdict === 'PASS' && !six.tested ? `PASS (${six.note})` : verdict;
  return { verdict, label, fails, incs, criteria: crit, notes, wow, wowNames: u1.wowNames ?? [], reasons: [...fails, ...incs] };
}
