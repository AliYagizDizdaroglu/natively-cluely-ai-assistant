// q4-1209 night S1 (PREREG rev1.1): RAM test on GSQ Q2_K_XL. Four fresh idle loads R0, R1, R2, R0b, the same 20 prompts each (guard active), sampled every
// 2 s from 60 s before the spawn to 10 s after the last request; then the S1-P pressure leg (R0-P, then F*-P if the provisional F* is not R0) with the
// harness-owned hog. Eye contact is checked (and restored once) before each load; failing = that unit INCONCLUSIVE and it is never loaded. A load error /
// void retries that unit once. S1 never stops the night.
import fs from 'node:fs';
import path from 'node:path';
import { S1, S1P, S1_CONFIGS, S1_ORDER, S1_GGUF } from './config.mjs';
import { median, pct } from './harness.mjs';
import { ensureEyeContact } from './eye.mjs';
import { makeCtx } from './ctx.mjs';
import { ramMetrics, selectFlags, noRegression, absoluteCaps, pressureValid, availReport } from './ram.mjs';
import { fwOf, mean, readJson } from './common.mjs';

export function s1ItemsFromRoster(rosters, ids) {
  return ids.map((id) => {
    const hit = Object.keys(rosters).filter((r) => rosters[r].ids.includes(id));
    if (hit.length !== 1) throw new Error(`REFUSED: S1 id ${id} found in ${hit.length} rosters (${id})`);
    return { mode: 'NAT', roster: hit[0], id };
  });
}

const unitFile = (outDir, name) => path.join(outDir, `s1-${name}.json`);
const final = (u) => u?.status === 'DONE' || u?.status === 'INCONCLUSIVE' || u?.status === 'UNTESTED';

function summarize(records, lm, warmMs) {
  const fw = records.map(fwOf), tps = records.map((r) => r.tokPerS).filter(Number.isFinite);
  const big = records.filter((r) => r.promptTokens > S1.cacheHitTokens && r.promptMs > 0).map((r) => (r.promptTokens / r.promptMs) * 1000);
  return {
    loadMs: lm.ms, warmMs, onGpu: lm.onGpu, n: records.length, allOk: records.every((r) => r.status === 'ok'), notOk: records.filter((r) => r.status !== 'ok').length,
    guardFires: records.filter((r) => r.guard?.fired).length, fw: fw.map((x) => x), fwP50: median(fw), fwP90: pct(fw, 0.9), fwMax: Math.max(...fw),
    cacheHit: records.filter((r) => r.promptTokens != null && r.promptTokens <= S1.cacheHitTokens).length, tpsMean: tps.length ? mean(tps) : NaN, prefillTpsP50: big.length ? median(big) : null,
    requestStatuses: records.map((r) => r.status),
  };
}

// one attempt of one unit; pressure = the S1-P leg (hog after load + warm-up)
async function attempt({ env, outDir, name, flagsName, items, pressure }) {
  const { ctx, reset } = makeCtx(env, { model: 'B' });
  const spec = { name, gguf: S1_GGUF, flags: S1_CONFIGS[flagsName], fileBytes: S1.loadFileBytes };
  while (env.wowRunning()) { env.log?.(`${new Date(env.now()).toISOString()} wait-wow`); await env.sleep(60000); }
  await env.stopBonsai(); const foreign = await env.unloadOllama?.(); if (foreign?.length) env.writeEvent?.({ type: 'foreign-unloaded', models: foreign });
  const eye = { start: await ensureEyeContact(env, { unit: `s1-${name}` }) };   // Broadcast first, then the model
  if (!eye.start.ok) return { status: 'REFUSED-EYE', reason: `eye contact not available: ${eye.start.reason}`, eye };
  const ram = env.startRam(path.join(outDir, `ramlog-${name}.csv`));
  let rows = null, hog = null, hogInfo = null;
  try {
    await env.sleep(S1.preWindowMs);            // nothing resident, 60 s of baseline
    reset(); const spawnAt = env.now();
    const lm = await env.loadModel('B', spec);
    const warmMs = await env.warmup('B');
    if (pressure) {
      hog = env.startHog(); const t0 = env.now(); let reached = false;
      for (;;) { const st = hog.status(); if (st && (st.availMB <= S1P.growAboveMB || st.sizeMB >= S1P.capMB)) { reached = true; break; } if (env.now() - t0 >= S1P.reachBandMs) break; await env.sleep(2000); }
      hogInfo = { reached, reachedAfterMs: env.now() - t0 };   // not reached in 120 s: the prompts start anyway and the validity rule decides
    }
    const firstStart = env.now();
    let res, hogPeakMB = null;
    try { res = await env.runItems('B', items, ctx); hogPeakMB = hog?.status()?.sizeMB ?? null; } finally { if (hog) { hog.stop(); hog = null; } }
    const lastEnd = env.now();
    await env.sleep(S1.postWindowMs);
    rows = ram.stop() ?? ram.rows;
    eye.end = env.effectState();
    if (res.voided) return { status: 'VOID', reason: `block void: ${res.voided.kind}-${res.voided.cause ?? ''}`, eye };
    if (res.records.length !== items.length) return { status: 'VOID', reason: `${res.records.length} records, expected ${items.length}`, eye };
    if (eye.end === 'off') return { status: 'VOID', reason: 'Broadcast eye contact off at the unit end', eye };
    const m = ramMetrics({ rows, spawnAt, firstStart, lastEnd });
    const u = { status: 'DONE', name, flagsName, ...summarize(res.records, lm, warmMs), ramValid: m.valid, sysCost: m.sysCost, procCost: m.procCost, metrics: m, eye };
    if (pressure) u.pressure = { ...pressureValid({ rows, firstStart, lastEnd }), ...availReport({ rows, firstStart, lastEnd }), hogMaxMB: hogPeakMB, ...hogInfo, readsP90: m.readsP90 };
    return u;
  } finally { if (hog) hog.stop(); if (rows === null) { try { ram.stop(); } catch { /* best effort */ } } try { await env.stopBonsai(); } catch { /* best effort */ } }
}

// a unit: attempt, retry once on void / thrown error (and, for a pressure leg, on an invalid leg); eye contact unavailable = INCONCLUSIVE at once
async function unit({ env, outDir, name, flagsName, items, pressure = false }) {
  const f = unitFile(outDir, name), old = readJson(f);
  if (final(old)) { env.log?.(`skip s1-${name} (final)`); return old; }
  let u = null, reason = '';
  for (let i = 0; i < 2; i++) {
    try { u = await attempt({ env, outDir, name, flagsName, items, pressure }); } catch (e) { u = { status: 'VOID', reason: `error: ${String(e.message).slice(0, 160)}` }; }
    if (u.status === 'DONE' && pressure && !u.pressure.valid) { reason = `pressure leg invalid (${u.pressure.inBandPct}% of samples in band)`; u = { status: 'VOID', reason, partial: u }; }
    env.writeEvent?.({ type: 's1-attempt', name, attempt: i + 1, status: u.status, reason: u.reason ?? null, eye: u.eye?.start?.state ?? null, effectEnd: u.eye?.end ?? null });
    if (u.status === 'DONE' || u.status === 'REFUSED-EYE') break;
    reason = u.reason;
  }
  let out;
  if (u.status === 'REFUSED-EYE') out = { status: 'INCONCLUSIVE', name, reason: u.reason, eye: u.eye };
  else if (u.status !== 'DONE') out = pressure ? { status: 'UNTESTED', name, reason: `voided twice: ${reason}`, last: u.partial?.pressure ?? null } : { status: 'INCONCLUSIVE', name, reason: `voided twice: ${reason}` };
  else out = u;
  fs.writeFileSync(f, JSON.stringify(out, null, 1));
  env.log?.(`${new Date(env.now()).toISOString()} s1 ${name} ${out.status} sys=${out.sysCost ?? 'n/a'} proc=${out.procCost ?? 'n/a'} fwP50=${out.fwP50 ?? 'n/a'} tps=${out.tpsMean?.toFixed?.(1) ?? 'n/a'} load=${out.loadMs ?? 'n/a'}`);
  return out;
}

// the pressure decision: provisional F* stands only if R0-P and F*-P are both tested and F*-P passes no-regression against R0-P (RAM cost not used) + the absolute caps
export function decidePressure({ sel, r0p, fp }) {
  if (sel.chosen === 'R0') return { chosen: 'R0', pressure: sel.unstable ? 'not-decided (RAM metric unstable)' : 'only R0-P ran (provisional F* = R0)', fellBack: false };
  if (!r0p || r0p.status !== 'DONE' || !fp || fp.status !== 'DONE') return { chosen: 'R0', pressure: 'untested: F* = R0', fellBack: false };
  const nr = noRegression(fp, r0p, { skipRam: true }), caps = absoluteCaps(fp), fails = [...nr.fails, ...caps.fails.filter((x) => !nr.fails.includes(x))];
  return fails.length ? { chosen: 'R0', pressure: `F* fell back to R0 under pressure: ${fails.join('; ')}`, fellBack: true } : { chosen: sel.chosen, pressure: 'F*-P held against R0-P', fellBack: false };
}

export async function runS1({ env, outDir, items }) {
  fs.mkdirSync(outDir, { recursive: true });
  const units = {};
  for (const name of S1_ORDER) units[name] = await unit({ env, outDir, name, flagsName: name, items });
  const sel = selectFlags(units);
  const r0p = await unit({ env, outDir, name: 'R0-P', flagsName: 'R0', items, pressure: true });
  const fp = sel.chosen !== 'R0' && !sel.unstable ? await unit({ env, outDir, name: 'Fstar-P', flagsName: sel.chosen, items, pressure: true }) : null;
  const dec = decidePressure({ sel, r0p, fp });
  const r = { ...sel, provisional: sel.chosen, chosen: dec.chosen, concernOpen: dec.chosen === 'R0', pressureOutcome: dec.pressure, fellBack: dec.fellBack, units, pressure: { r0p, fp }, at: new Date(env.now()).toISOString() };
  fs.writeFileSync(path.join(outDir, 's1.json'), JSON.stringify(r, null, 1));
  return r;
}
