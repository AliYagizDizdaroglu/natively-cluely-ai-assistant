// q4-1209 night: S1 RAM measurement and selection (PREREG rev1 S1). The pure functions (metrics, no-regression, selection, parsers) are unit-tested;
// startRamSampler is the real sampler, calibrated read-only on the live machine 2026-12-09 (REPORT-build.md):
//   system counters  = ONE `typeperf` process, 8 counters, exact 2.0 s cadence (Get-Counter drifted to ~2.35 s/sample = < 90% of the expected samples).
//                      Calibration: Available MBytes (15,304) = free (3,874) + Standby Normal (7,308) + Reserve (3,975) + Core (148) MB, to the MB.
//   process memory   = one long-running PowerShell loop over Get-Process (llama-server under natively-models: WorkingSet64 + PrivateMemorySize64, MB;
//                      Ollama's own llama-server is excluded by path).
// A node timer ticks every 2 s and writes one row from the latest value of each stream (null if a stream is silent > staleMs).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { S1, S1P, COUNTERS, S1_CANDIDATES } from './config.mjs';
import { pct, median } from './harness.mjs';

const MB = 1048576;
const fin = (x) => typeof x === 'number' && Number.isFinite(x);
const medianOf = (a) => (a.length ? median(a) : null);
const maxOf = (a) => (a.length ? Math.max(...a) : null);

// "time","avail MB","free B","standby normal B","standby reserve B","standby core B","modified B","reads/s","pages input/s"
export function parseTypeperfLine(line) {
  const m = /^"[^"]*"((?:,"-?[\d.]+"){8})\s*$/.exec(String(line).trim());
  if (!m) return null;
  const v = m[1].split(',').slice(1).map((x) => Number(x.replace(/"/g, '')));
  if (v.length !== 8 || !v.every(fin)) return null;
  const [availMB, free, sn, sr, sc, mod, pageReads, pagesIn] = v;
  return { availMB, freeMB: free / MB, standbyMB: (sn + sr + sc) / MB, modMB: mod / MB, pageReads, pagesIn };
}
export function parseProcLine(line) {
  const m = /^(\d+),(\d+)\s*$/.exec(String(line).trim());
  return m ? { wsMB: Number(m[1]), privMB: Number(m[2]) } : null;
}
export function makeRow({ now, avail, proc }, staleMs = S1.staleMs) {
  const a = avail?.v && now - avail.t <= staleMs ? avail.v : null, p = proc?.v && now - proc.t <= staleMs ? proc.v : null;
  return { t: now, availMB: a?.availMB ?? null, freeMB: a?.freeMB ?? null, standbyMB: a?.standbyMB ?? null, sysMB: a ? a.freeMB + a.standbyMB : null, modMB: a?.modMB ?? null, pageReads: a?.pageReads ?? null, pagesIn: a?.pagesIn ?? null, wsMB: p?.wsMB ?? null, privMB: p?.privMB ?? null };
}

// rows: [{t, availMB, freeMB, standbyMB, sysMB, modMB, pageReads, pagesIn, wsMB, privMB}]. Pre window = the 60 s before spawnAt; request window = first request start .. last request end.
// Sys cost = median(free+standby) pre - p10(free+standby) over the request window. Proc cost = median llama-server working set over the request window.
export function ramMetrics({ rows, spawnAt, firstStart, lastEnd }, cfg = S1) {
  const pre = rows.filter((r) => r.t >= spawnAt - cfg.preWindowMs && r.t < spawnAt), win = rows.filter((r) => r.t >= firstStart && r.t <= lastEnd);
  const preExpected = Math.floor(cfg.preWindowMs / cfg.sampleMs), winExpected = Math.max(1, Math.floor((lastEnd - firstStart) / cfg.sampleMs));
  const ok = (r) => fin(r.availMB) && fin(r.sysMB), preOk = pre.filter(ok), winOk = win.filter(ok);
  const reasons = [];
  if (preOk.length < cfg.minSampleFrac * preExpected) reasons.push(`pre window ${preOk.length} of ${preExpected} samples`);
  if (winOk.length < cfg.minSampleFrac * winExpected) reasons.push(`request window ${winOk.length} of ${winExpected} samples`);
  const valid = reasons.length === 0, col = (k, rs = win) => rs.map((r) => r[k]).filter(fin);
  const preSys = medianOf(preOk.map((r) => r.sysMB)), p10Sys = winOk.length ? pct(winOk.map((r) => r.sysMB), cfg.ramCostPercentile) : null;
  const preFree = medianOf(col('freeMB', preOk)), p10Free = winOk.length ? pct(col('freeMB', winOk), cfg.ramCostPercentile) : null;
  return {
    valid, reasons, preN: preOk.length, preExpected, winN: winOk.length, winExpected,
    preSysMedian: preSys, p10Sys, sysCost: valid ? preSys - p10Sys : null, freeDrop: valid && fin(preFree) && fin(p10Free) ? preFree - p10Free : null,
    procCost: valid ? medianOf(col('wsMB')) : null, wsMedian: medianOf(col('wsMB')), wsMax: maxOf(col('wsMB')), privMedian: medianOf(col('privMB')), privMax: maxOf(col('privMB')),
    minAvail: winOk.length ? Math.min(...winOk.map((r) => r.availMB)) : null,
    readsP50: col('pageReads').length ? pct(col('pageReads'), 0.5) : null, readsP90: col('pageReads').length ? pct(col('pageReads'), 0.9) : null,
    pagesInP50: col('pagesIn').length ? pct(col('pagesIn'), 0.5) : null, pagesInP90: col('pagesIn').length ? pct(col('pagesIn'), 0.9) : null, modMedian: medianOf(col('modMB')),
  };
}

// S3 per-run RAM report (not deciding, no validity rule): sys cost over whatever pre rows exist, private growth, page reads p90
export function ramRunSummary({ rows, spawnAt, firstStart, lastEnd }) {
  const pre = rows.filter((r) => r.t < spawnAt && fin(r.sysMB)), win = rows.filter((r) => r.t >= firstStart && r.t <= lastEnd);
  const sys = win.map((r) => r.sysMB).filter(fin), priv = win.map((r) => r.privMB).filter(fin), reads = win.map((r) => r.pageReads).filter(fin);
  return {
    rows: rows.length, preN: pre.length, sysCost: pre.length >= 3 && sys.length ? medianOf(pre.map((r) => r.sysMB)) - pct(sys, S1.ramCostPercentile) : null,
    privStart: priv.length ? priv[0] : null, privEnd: priv.length ? priv.at(-1) : null, privGrowth: priv.length ? priv.at(-1) - priv[0] : null, readsP90: reads.length ? pct(reads, 0.9) : null,
    minAvail: win.map((r) => r.availMB).filter(fin).length ? Math.min(...win.map((r) => r.availMB).filter(fin)) : null,
  };
}

// S1-P leg validity: >= 80% of request-window samples have Available <= 3,584 MB
export function pressureValid({ rows, firstStart, lastEnd }) {
  const win = rows.filter((r) => r.t >= firstStart && r.t <= lastEnd && fin(r.availMB));
  const inBand = win.filter((r) => r.availMB <= S1P.validAvailMaxMB).length;
  return { valid: win.length > 0 && inBand >= S1P.validFrac * win.length, inBandPct: win.length ? +((100 * inBand) / win.length).toFixed(1) : 0, n: win.length };
}

// ---- no-regression (PREREG S1 rev1) -----------------------------------------------------------------------------------------------------
// cfg/ref: {allOk, fw:[ms per id, +Infinity = none], tpsMean, loadMs, onGpu, ramValid, cacheHit:(requests with promptTokens <= 4,000)}
const diff = (a, b) => (a === b ? 0 : a - b);   // Infinity - Infinity = 0 (both missed)
export function noRegression(c, r, { skipRam = false } = {}, cfg = S1) {
  const fails = [], p50ref = median(r.fw), maxRef = Math.max(...r.fw), maxC = Math.max(...c.fw);
  if (!c.allOk) fails.push('not 20/20 ok');
  const d = median(c.fw.map((x, i) => diff(x, r.fw[i]))), dLim = Math.max(cfg.pairedMedianRel * p50ref, cfg.pairedMedianFloorMs);
  if (!(d <= dLim)) fails.push(`paired first-word median diff ${d} > ${dLim}`);
  const mLim = Math.min(Math.max(cfg.maxFwRel * maxRef, maxRef + cfg.maxFwAddMs), cfg.maxFwAbsMs);   // <= max(1.5 x max_ref, max_ref + 1,000) AND <= 8,333
  if (!(maxC <= mLim)) fails.push(`max first word ${maxC} > ${mLim}`);
  if (!(Math.abs(c.cacheHit - r.cacheHit) <= cfg.cacheHitSlack)) fails.push(`cache-hit share ${c.cacheHit} vs ${r.cacheHit} (> ${cfg.cacheHitSlack} apart)`);
  if (!(c.tpsMean >= cfg.tpsMinFrac * r.tpsMean)) fails.push(`mean tok/s ${c.tpsMean} < ${cfg.tpsMinFrac} x ${r.tpsMean}`);
  const lLim = Math.min(cfg.loadMaxMs, Math.max(cfg.loadRel * r.loadMs, r.loadMs + cfg.loadAddMs));
  if (!(c.loadMs <= lLim)) fails.push(`load ${c.loadMs} ms > ${lLim}`);
  if (c.onGpu !== true) fails.push('onGpu false');
  if (!skipRam && c.ramValid !== true) fails.push('RAM metric invalid');
  return { pass: fails.length === 0, fails };
}

// units: {R0, R1, R2, R0b}; each null/{status:'INCONCLUSIVE'} or {status:'DONE', allOk, fw, tpsMean, loadMs, onGpu, ramValid, cacheHit, sysCost, procCost}.
// Provisional F* = R0; R1 then R2 replace it if they pass no-regression against BOTH R0 and R0b AND sys and proc cost are each >= 2,048 MB below
// min(R0, R0b), AND (when F* is already R1) each >= 2,048 MB below F*'s. R0/R0b invalid, failed, not 20/20 ok, or sys costs > 1,024 MB apart = UNSTABLE: F* = R0.
export function selectFlags(units, cfg = S1) {
  const out = { chosen: 'R0', concernOpen: true, unstable: false, s1Inconclusive: false, excluded: [], notes: [] };
  const r0 = units.R0, r0b = units.R0b, good = (u) => u && u.status === 'DONE' && u.allOk === true && u.ramValid === true && fin(u.sysCost) && fin(u.procCost);
  if (!good(r0) || !good(r0b)) { out.unstable = true; out.s1Inconclusive = !r0 || r0.status !== 'DONE'; out.notes.push('R0 or R0b missing, failed, not 20/20 ok or RAM-invalid: RAM metric UNSTABLE, F* = R0, RAM concern open'); return out; }
  if (Math.abs(r0.sysCost - r0b.sysCost) > cfg.unstableMB) { out.unstable = true; out.notes.push(`|sys cost R0 ${r0.sysCost} - R0b ${r0b.sysCost}| > ${cfg.unstableMB} MB: RAM metric UNSTABLE, F* = R0, RAM concern open`); return out; }
  const sysRef = Math.min(r0.sysCost, r0b.sysCost), procRef = Math.min(r0.procCost, r0b.procCost);
  let star = null;
  for (const name of S1_CANDIDATES) {
    const u = units[name];
    if (!u || u.status !== 'DONE') { out.excluded.push(name); out.notes.push(`${name} excluded (INCONCLUSIVE twice)`); continue; }
    const n0 = noRegression(u, r0, {}, cfg), nb = noRegression(u, r0b, {}, cfg);
    if (!n0.pass || !nb.pass) { out.notes.push(`${name} regresses: ${[...n0.fails, ...nb.fails].join('; ')}`); continue; }
    const g = cfg.ramGainMB, okSys = u.sysCost <= sysRef - g, okProc = u.procCost <= procRef - g, okStar = !star || (u.sysCost <= star.sysCost - g && u.procCost <= star.procCost - g);
    if (okSys && okProc && okStar) { out.chosen = name; star = u; out.notes.push(`${name} provisional (sys ${u.sysCost}, proc ${u.procCost} MB)`); }
    else out.notes.push(`${name} passes no-regression but sys ${u.sysCost} / proc ${u.procCost} is not >= ${g} MB below ${star ? 'F* and ' : ''}min(R0, R0b) (${sysRef} / ${procRef})`);
  }
  out.concernOpen = out.chosen === 'R0';
  return out;
}

// ---- the real sampler -------------------------------------------------------------------------------------------------------------------
// ends when its parent (the night process) is gone, so a crash leaves no PowerShell loop behind (review 9)
export const procPs = (parentPid) => `$ErrorActionPreference='SilentlyContinue'
while (Get-Process -Id ${Number(parentPid)}) { $ws=0; $pv=0
  Get-Process -Name llama-server | Where-Object { $_.Path -like '*\\natively-models\\*' } | ForEach-Object { $ws += $_.WorkingSet64; $pv += $_.PrivateMemorySize64 }
  '{0},{1}' -f [int]($ws/1MB), [int]($pv/1MB)
  Start-Sleep -Milliseconds 1900 }
`;
const HEADER = 'time,availMB,freeMB,standbyMB,modifiedMB,pageReadsPerSec,pagesInputPerSec,llamaWsMB,llamaPrivMB\n';
export function startRamSampler({ file, now = Date.now } = {}) {
  const rows = []; let avail = null, proc = null; const procFile = path.join(os.tmpdir(), 'q4-1209-procmem.ps1');
  fs.writeFileSync(procFile, procPs(process.pid));   // ASCII, in the temp dir: no non-ASCII path reaches PowerShell
  const lines = (child, fn) => { let buf = ''; child.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { fn(buf.slice(0, i)); buf = buf.slice(i + 1); } }); };
  const tp = spawn('typeperf', [...COUNTERS, '-si', String(S1.sampleMs / 1000)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  const ps = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', procFile], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  lines(tp, (l) => { const v = parseTypeperfLine(l); if (v) avail = { v, t: now() }; });
  lines(ps, (l) => { const v = parseProcLine(l); if (v) proc = { v, t: now() }; });
  if (file) fs.writeFileSync(file, '﻿' + HEADER);
  const n = (x) => (x == null ? '' : Math.round(x * 10) / 10);
  const tick = setInterval(() => {
    const r = makeRow({ now: now(), avail, proc }); rows.push(r);
    if (file) fs.appendFileSync(file, `${new Date(r.t).toISOString()},${n(r.availMB)},${n(r.freeMB)},${n(r.standbyMB)},${n(r.modMB)},${n(r.pageReads)},${n(r.pagesIn)},${n(r.wsMB)},${n(r.privMB)}\n`);
  }, S1.sampleMs);
  return { rows, pids: () => [tp.pid, ps.pid], stop: () => { clearInterval(tick); tp.kill(); ps.kill(); spawn('taskkill', ['/F', '/T', '/PID', String(tp.pid)], { windowsHide: true }); return rows; } };
}

// S1-P absolute caps for F*-P (PREREG rev1.1): 20/20 ok and max first word <= 8,333 ms, whatever the reference did
export const absoluteCaps = (u, cfg = S1) => {
  const fails = [...(u.allOk === true ? [] : ['not 20/20 ok']), ...(Math.max(...u.fw) <= cfg.maxFwAbsMs ? [] : [`max first word ${Math.max(...u.fw)} ms > ${cfg.maxFwAbsMs}`])];
  return { pass: fails.length === 0, fails };
};
// R0-P is reported with its natural Available (can sit below the hog band): p50 and the share of samples < 2,560 MB
export function availReport({ rows, firstStart, lastEnd }) {
  const a = rows.filter((r) => r.t >= firstStart && r.t <= lastEnd && fin(r.availMB)).map((r) => r.availMB);
  return { n: a.length, availP50: a.length ? pct(a, 0.5) : null, shareBelow2560: a.length ? +(a.filter((x) => x < S1P.freeBelowMB).length / a.length).toFixed(3) : null };
}
