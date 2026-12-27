// q4-1210 night: step 1 RAM / commit sampling (PREREG 1.2) and the per-unit derived numbers. Adapted from q4-1209/night/ram.mjs (read, not edited): the
// same single-typeperf design (exact 2.0 s cadence; Get-Counter drifted), now with the commit counters; a PowerShell loop for process memory.
//   system counters  = ONE `typeperf`: \Memory\Available MBytes, \Memory\% Committed Bytes In Use, \Memory\Committed Bytes, \Memory\Commit Limit,
//                      \Paging File(_Total)\% Usage, \Memory\Page Reads/sec, \Memory\Pages Input/sec.
//   process memory   = one PowerShell loop: llama-server (under natively-models) working set + private, and the PRIVATE bytes of the Natively / Chrome /
//                      Claude groups (names + MB only, never command lines).
//   GPU              = the long-running nvidia-smi stream (sampler.mjs): memory.used, memory.total.
// A node timer ticks every 2 s and writes one row from the latest value of each stream (null when a stream is silent > staleMs).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { STEP1 } from './config.mjs';
import { pct } from './harness.mjs';
import { fin } from './common.mjs';

const MB = 1048576;
export const COUNTERS = ['\\Memory\\Available MBytes', '\\Memory\\% Committed Bytes In Use', '\\Memory\\Committed Bytes', '\\Memory\\Commit Limit',
  '\\Paging File(_Total)\\% Usage', '\\Memory\\Page Reads/sec', '\\Memory\\Pages Input/sec'];
const STALE_MS = 6000;   // a counter stream silent this long gives no value for that tick (infra setting)
const med = (a) => (a.length ? pct(a, 0.5) : null);

// "time","avail MB","commit %","committed B","limit B","paging %","reads/s","pages in/s"
export function parseTypeperfLine(line) {
  const m = /^"[^"]*"((?:,"-?[\d.]+"){7})\s*$/.exec(String(line).trim());
  if (!m) return null;
  const v = m[1].split(',').slice(1).map((x) => Number(x.replace(/"/g, '')));
  if (v.length !== 7 || !v.every(fin)) return null;
  const [availMB, commitPct, committed, limit, pagingPct, pageReads, pagesIn] = v;
  return { availMB, commitPct, committedMB: committed / MB, commitLimitMB: limit / MB, pagingPct, pageReads, pagesIn };
}
// "llamaWS,llamaPriv,natively,chrome,claude" (MB)
export function parseProcLine(line) {
  const m = /^(\d+),(\d+),(\d+),(\d+),(\d+)\s*$/.exec(String(line).trim());
  return m ? { llamaWsMB: +m[1], llamaPrivMB: +m[2], nativelyMB: +m[3], chromeMB: +m[4], claudeMB: +m[5] } : null;
}
// "timestamp, used MiB, total MiB, temp C"
export function parseSmiLine4(line) {
  const p = String(line).split(',').map((s) => s.trim()); if (p.length < 4) return null;
  const memMB = Number(p[1]), totalMB = Number(p[2]), tempC = Number(p[3]);
  return Number.isFinite(memMB) && Number.isFinite(totalMB) && Number.isFinite(tempC) ? { memMB, totalMB, tempC } : null;
}

export function makeRow({ now, avail, proc, gpu }, staleMs = STALE_MS) {
  const a = avail?.v && now - avail.t <= staleMs ? avail.v : null, p = proc?.v && now - proc.t <= staleMs ? proc.v : null, g = gpu && now - gpu.t <= 3 * staleMs ? gpu : null;
  return {
    t: now, availT: a ? avail.t : null, availMB: a?.availMB ?? null, commitPct: a?.commitPct ?? null, committedMB: a?.committedMB ?? null, commitLimitMB: a?.commitLimitMB ?? null,
    headroomMB: a ? a.commitLimitMB - a.committedMB : null, pagingPct: a?.pagingPct ?? null, pageReads: a?.pageReads ?? null, pagesIn: a?.pagesIn ?? null,
    llamaWsMB: p?.llamaWsMB ?? null, llamaPrivMB: p?.llamaPrivMB ?? null, nativelyMB: p?.nativelyMB ?? null, chromeMB: p?.chromeMB ?? null, claudeMB: p?.claudeMB ?? null,
    gpuUsedMB: g?.memMB ?? null, gpuTotalMB: g?.totalMB ?? null,
  };
}

// ---- the derived numbers of one unit (PREREG 1.2 "Derived per unit") -----------------------------------------------------------------------
// rows: sampler rows; from = 120 s before spawn; spawnAt; end = end of the tail. RAM metrics are INVALID when < 50% of the expected samples carry both
// Available and the commit numbers (amend1). minutes = the 60-s probe records [{t, pagefile:{allocMB, usedMB}, cFreeGB}].
export function unitMetrics({ rows, from, spawnAt, end, minutes = [] }, cfg = STEP1) {
  const win = rows.filter((r) => r.t >= from && r.t <= end), run = win.filter((r) => r.t >= spawnAt);
  const expected = Math.max(1, Math.floor((end - from) / cfg.sampleMs)), good = win.filter((r) => fin(r.availMB) && fin(r.commitPct) && fin(r.headroomMB));
  const reasons = []; if (good.length < cfg.minSampleFrac * expected) reasons.push(`${good.length} of ${expected} samples (< ${cfg.minSampleFrac * 100}%)`);
  const col = (k, rs = run) => rs.map((r) => r[k]).filter(fin), pcts = (xs, q) => (xs.length ? pct(xs, q) : null);
  const avail = col('availMB'), head = col('headroomMB'), reads = col('pageReads'), priv = run.filter((r) => fin(r.llamaPrivMB));
  const alloc = minutes.map((m) => m.pagefile?.allocMB).filter(fin), gpuUsed = col('gpuUsedMB'), gpuTot = col('gpuTotalMB');
  const privAt = (ms) => { const r = priv.find((x) => x.t >= spawnAt + ms); return r ? r.llamaPrivMB : null; };
  return {
    valid: reasons.length === 0, reasons, n: good.length, expected,
    availMin: avail.length ? Math.min(...avail) : null, availP10: pcts(avail, 0.1), availP50: pcts(avail, 0.5),
    headroomMin: head.length ? Math.min(...head) : null, headroomP10: pcts(head, 0.1),
    commitPctMax: col('commitPct').length ? Math.max(...col('commitPct')) : null,
    pagefileStartMB: alloc.length ? alloc[0] : null, pagefileMaxMB: alloc.length ? Math.max(...alloc) : null, pagefileGrowthMB: alloc.length ? Math.max(...alloc) - alloc[0] : null,
    readsP50: pcts(reads, 0.5), readsP90: pcts(reads, 0.9),
    llamaPrivStartMB: priv.length ? priv[0].llamaPrivMB : null, llamaPrivEveryFiveMin: [5, 10, 15, 20, 25].map((m) => privAt(m * 60000)).filter((x) => x != null), llamaPrivEndMB: priv.length ? priv.at(-1).llamaPrivMB : null,
    gpuPeakMB: gpuUsed.length ? Math.max(...gpuUsed) : null, gpuTotalMB: gpuTot.length ? Math.max(...gpuTot) : null,
    vramHeadroomMB: gpuUsed.length && gpuTot.length ? Math.max(...gpuTot) - Math.max(...gpuUsed) : null,
    medianOf: med,
  };
}

// samples of the hog calibration: medians of Committed (MB) and Available over the 10 s before the hog and the LAST 10 s of its hold (PREREG 1.3)
export function calibrationReading({ rows, hogStart, hogEnd }, c) {
  const before = rows.filter((r) => r.t >= hogStart - c.windowMs && r.t < hogStart), last = rows.filter((r) => r.t > hogEnd - c.windowMs && r.t <= hogEnd);
  const m = (rs, k) => med(rs.map((r) => r[k]).filter(fin));
  const commitRiseMB = m(last, 'committedMB') !== null && m(before, 'committedMB') !== null ? m(last, 'committedMB') - m(before, 'committedMB') : null;
  const availFallMB = m(last, 'availMB') !== null && m(before, 'availMB') !== null ? m(before, 'availMB') - m(last, 'availMB') : null;
  const valid = commitRiseMB !== null && availFallMB !== null && commitRiseMB >= c.minCommitRiseMB && availFallMB < c.maxAvailFallMB;
  return { valid, commitRiseMB, availFallMB, nBefore: before.length, nLast: last.length };
}

// ---- the real sampler -------------------------------------------------------------------------------------------------------------------
// ends when its parent (the night process) is gone, so a crash leaves no PowerShell loop behind
export const procPs = (parentPid) => `$ErrorActionPreference='SilentlyContinue'
while (Get-Process -Id ${Number(parentPid)}) { $ws=0; $pv=0; $nat=0; $chr=0; $cla=0
  Get-Process | ForEach-Object {
    $n=$_.ProcessName; $p=$null; try { $p=$_.Path } catch {}
    if ($n -eq 'llama-server' -and $p -like '*\\natively-models\\*') { $ws += $_.WorkingSet64; $pv += $_.PrivateMemorySize64 }
    elseif ($n -eq 'chrome') { $chr += $_.PrivateMemorySize64 }
    elseif ($n -eq 'claude') { $cla += $_.PrivateMemorySize64 }
    elseif ($p -like '*\\natively-cluely-ai-assistant\\*' -or $n -eq 'Natively') { $nat += $_.PrivateMemorySize64 } }
  '{0},{1},{2},{3},{4}' -f [int]($ws/1MB), [int]($pv/1MB), [int]($nat/1MB), [int]($chr/1MB), [int]($cla/1MB)
  Start-Sleep -Milliseconds 1500 }
`;
const HEADER = 'time,availMB,commitPct,committedMB,commitLimitMB,pagingPct,pageReadsPerSec,pagesInputPerSec,llamaWsMB,llamaPrivMB,nativelyMB,chromeMB,claudeMB,gpuUsedMB,gpuTotalMB\n';
export function startRamSampler({ file, now = Date.now, gpuLatest = () => null } = {}) {
  const rows = []; let avail = null, proc = null; const procFile = path.join(os.tmpdir(), 'q4-1210-procmem.ps1');
  fs.writeFileSync(procFile, procPs(process.pid));   // ASCII, in the temp dir: no non-ASCII path reaches PowerShell
  const lines = (child, fn) => { let buf = ''; child.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { fn(buf.slice(0, i)); buf = buf.slice(i + 1); } }); };
  const tp = spawn('typeperf', [...COUNTERS, '-si', String(STEP1.sampleMs / 1000)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  const ps = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', procFile], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  lines(tp, (l) => { const v = parseTypeperfLine(l); if (v) avail = { v, t: now() }; });
  lines(ps, (l) => { const v = parseProcLine(l); if (v) proc = { v, t: now() }; });
  if (file) fs.writeFileSync(file, '﻿' + HEADER);
  const n = (x) => (x == null ? '' : Math.round(x * 10) / 10);
  const tick = setInterval(() => {
    const r = makeRow({ now: now(), avail, proc, gpu: gpuLatest() }); rows.push(r);
    if (file) fs.appendFileSync(file, `${new Date(r.t).toISOString()},${[r.availMB, r.commitPct, r.committedMB, r.commitLimitMB, r.pagingPct, r.pageReads, r.pagesIn, r.llamaWsMB, r.llamaPrivMB, r.nativelyMB, r.chromeMB, r.claudeMB, r.gpuUsedMB, r.gpuTotalMB].map(n).join(',')}\n`);
  }, STEP1.sampleMs);
  return { rows, latest: () => rows.at(-1) ?? null, pids: () => [tp.pid, ps.pid], stop: () => { clearInterval(tick); tp.kill(); ps.kill(); spawn('taskkill', ['/F', '/T', '/PID', String(tp.pid)], { windowsHide: true }); /* pin-ok: our own typeperf */ return rows; } };
}

// M3: `typeperf "\GPU Process Memory(*)\Dedicated Usage" -sc 1` -> [{pid, mb}] (bytes summed per pid over its instances). nvidia-smi gives [N/A] per process on this WDDM machine.
export function parseGpuProcMem(text) {
  const lines = String(text ?? '').split(String.fromCharCode(10)).map((l) => l.trim()).filter((l) => l.startsWith('"'));
  if (lines.length < 2) return [];
  const cells = (l) => l.slice(1, -1).split('","'), head = cells(lines[0]), vals = cells(lines[1]), by = new Map();
  head.forEach((h, i) => { const m = /pid_(\d+)/.exec(h), v = Number(vals[i]); if (m && Number.isFinite(v)) by.set(Number(m[1]), (by.get(Number(m[1])) ?? 0) + v); });
  return [...by].map(([pid, b]) => ({ pid, mb: Math.round(b / 1048576) }));
}
