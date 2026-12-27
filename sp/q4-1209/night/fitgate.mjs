// q4-1209 night S2: fit gate for one GSQ arm with F* (PREREG S2), the night-q2 gate-0 logic parameterised by arm:
// 10 b1 requests (guard active), peak GPU <= 15,360 MiB, on-GPU load check, 10/10 ok, Broadcast eye contact on at the START (checked before the
// load) and at the END. FAIL = measured (final). INCONCLUSIVE = the measurement did not happen (sampler incomplete, load threw, void, eye contact
// not available): one automatic retry; twice = INCONCLUSIVE (arm excluded). PASS and FAIL are the only final markers.
import fs from 'node:fs';
import path from 'node:path';
import { GATE_MAX_MIB, GATE_N, GATE_ATTEMPTS, ARMS_G, S1_CONFIGS } from './config.mjs';
import { flagsForArm } from './flags.mjs';
import { ensureEyeContact } from './eye.mjs';
import { makeCtx } from './ctx.mjs';
import { readJson } from './common.mjs';

// final = PASS | FAIL | INCONCLUSIVE after GATE_ATTEMPTS attempts (PREREG S2: "FAIL or INCONCLUSIVE twice = arm excluded"); never re-gated on a resume
export const gateFinal = (g) => g?.verdict === 'PASS' || g?.verdict === 'FAIL' || (g?.verdict === 'INCONCLUSIVE' && (g.attempts?.length ?? 0) >= GATE_ATTEMPTS);
export const gateFile = (outDir, arm) => path.join(outDir, `gate-${arm}.json`);

export const specFor = (arm, star = S1_CONFIGS.R0) => ({ name: ARMS_G[arm].gate, gguf: ARMS_G[arm].gguf, flags: flagsForArm(arm, star), fileBytes: ARMS_G[arm].fileBytes });

async function attemptGate({ env, arm, rosters, star }) {
  const A = ARMS_G[arm], g = { arm, gate: A.gate, startedAt: new Date(env.now()).toISOString(), maxMiB: GATE_MAX_MIB, n: GATE_N, fail: [], inconclusive: [], expectedRiseMiB: A.expectedRiseMiB };
  const { ctx, reset } = makeCtx(env, { model: 'B' });
  try {
    while (env.wowRunning()) { env.log?.(`${new Date(env.now()).toISOString()} wait-wow`); await env.sleep(60000); }
    await env.stopBonsai(); await env.unloadOllama();
    g.eye = { start: await ensureEyeContact(env, { unit: `gate-${arm}` }) };   // Broadcast first, then the model
    if (!g.eye.start.ok) g.inconclusive.push(`eye contact not available: ${g.eye.start.reason}`);
    else {
      env.startSampler();
      const base = env.gpuMemMB(); g.baselineMiB = Number.isFinite(base) ? base : null;
      const since = env.now(); reset();
      const lm = await env.loadModel('B', specFor(arm, star)); g.loadMs = lm.ms; g.onGpu = lm.onGpu;
      const post = env.gpuMemMB(); g.postLoadMiB = Number.isFinite(post) ? post : null;
      g.riseMiB = g.postLoadMiB !== null && g.baselineMiB !== null ? g.postLoadMiB - g.baselineMiB : null;
      g.warmMs = await env.warmup('B');
      const items = rosters.b1.ids.slice(0, GATE_N).map((id) => ({ mode: 'NAT', roster: 'b1', id }));
      const res = await env.runItems('B', items, ctx);
      g.peakMiB = env.gpuPeakMB(since); g.effectState = env.effectState(); g.eye.end = g.effectState;
      g.n = res.records.length; g.statuses = res.records.map((r) => r.status); g.firstWordMs = res.records.map((r) => r.ttft ?? null); g.guardFires = res.guardFires ?? 0;
      const notOk = g.statuses.filter((s) => s !== 'ok').length;
      if (g.onGpu !== true) g.fail.push('load check: weights not fully on the GPU (onGpu false)');
      if (!Number.isFinite(g.peakMiB)) g.inconclusive.push('peak GPU memory not measured (sampler logged nothing)');
      else if (g.peakMiB > GATE_MAX_MIB) g.fail.push(`peak ${g.peakMiB} MiB > ${GATE_MAX_MIB}`);
      else if (g.postLoadMiB === null || g.peakMiB < g.postLoadMiB || (g.baselineMiB !== null && g.peakMiB < g.baselineMiB + A.minRiseMiB)) g.inconclusive.push(`sampler-incomplete: peak ${g.peakMiB} MiB vs post-load ${g.postLoadMiB} and baseline ${g.baselineMiB} + ${A.minRiseMiB}`);
      if (g.effectState !== 'on') g.inconclusive.push(`Broadcast effect state ${g.effectState} at the end (eye contact not confirmed on)`);
      if (res.voided) g.inconclusive.push(`block void: ${res.voided.kind}-${res.voided.cause ?? ''}`);
      else if (res.records.length !== GATE_N) g.inconclusive.push(`${res.records.length} records, expected ${GATE_N}`);
      else if (notOk) g.fail.push(`${notOk} of ${res.records.length} requests not ok (status)`);
    }
  } catch (e) { g.inconclusive.push(`error: ${String(e.message).slice(0, 200)}`); }
  finally { try { await env.stopBonsai(); } catch { /* best effort */ } }   // the GPU sampler is a night-long stream: never stopped inside a unit (review 1)
  g.verdict = g.fail.length ? 'FAIL' : g.inconclusive.length ? 'INCONCLUSIVE' : 'PASS';
  g.reasons = [...g.fail, ...g.inconclusive]; g.endedAt = new Date(env.now()).toISOString();
  return g;
}

export async function runGate({ env, outDir, arm, rosters, star }) {
  const f = gateFile(outDir, arm), old = readJson(f);
  if (gateFinal(old)) return { ...old, skipped: true };
  const attempts = [];
  for (let i = 0; i < GATE_ATTEMPTS; i++) {
    const a = await attemptGate({ env, arm, rosters, star }); attempts.push(a);
    env.log?.(`${a.endedAt} gate ${a.gate} attempt ${i + 1} ${a.verdict} peak=${a.peakMiB ?? 'n/a'} base=${a.baselineMiB ?? 'n/a'} rise=${a.riseMiB ?? 'n/a'} onGpu=${a.onGpu} effect=${a.effectState ?? 'n/a'}${a.reasons.length ? ' ' + a.reasons.join('; ') : ''}`);
    env.writeEvent?.({ type: 'gate', arm, attempt: i + 1, verdict: a.verdict, peakMiB: a.peakMiB ?? null, riseMiB: a.riseMiB ?? null, eye: a.eye?.start?.state ?? null, effectEnd: a.effectState ?? null });
    if (a.verdict !== 'INCONCLUSIVE') break;
  }
  const last = attempts.at(-1);
  const g = { ...last, pass: last.verdict === 'PASS', attempts: attempts.map((a) => ({ verdict: a.verdict, reasons: a.reasons })) };
  delete g.fail; delete g.inconclusive;
  fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(f, JSON.stringify(g, null, 1));
  return g;
}
