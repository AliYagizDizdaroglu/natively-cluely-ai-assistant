// ram.mjs: RAM metrics, the S1 no-regression check and the deterministic flag selection (PREREG rev1 S1). Pure functions, no machine access.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const NIGHT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const R = await import(pathToFileURL(path.join(NIGHT, 'ram.mjs')).href);
const C = await import(pathToFileURL(path.join(NIGHT, 'config.mjs')).href);

// rows every 2 s: pre window 60 s (30 rows) before spawnAt=100000, then the request window
const mkRows = ({ spawnAt = 100000, pre = 30, preSys = 12000, win = 50, winSys = (i) => 9000 - i, skipPre = 0, skipWin = 0 }) => {
  const rows = [];
  for (let i = 0; i < pre - skipPre; i++) rows.push({ t: spawnAt - 60000 + i * 2000, availMB: preSys, freeMB: preSys / 2, standbyMB: preSys / 2, sysMB: preSys, pageReads: 5, pagesIn: 5, wsMB: 0, privMB: 0, modMB: 10 });
  for (let i = 0; i < win - skipWin; i++) rows.push({ t: spawnAt + 20000 + i * 2000, availMB: winSys(i), freeMB: winSys(i) / 2 - 100, standbyMB: winSys(i) / 2 + 100, sysMB: winSys(i), pageReads: i, pagesIn: i, wsMB: 800 + i, privMB: 900 + i, modMB: 20 });
  return { rows, spawnAt, firstStart: spawnAt + 20000, lastEnd: spawnAt + 20000 + (win - 1) * 2000 + 1999 };
};

test('sys cost = median (free+standby) over the 60 s pre window - 10th percentile over the request window; proc cost = median working set', () => {
  const m = R.ramMetrics(mkRows({}));   // 50 values 9000..8951; nearest-rank p10 = 5th smallest = 8955
  assert.equal(m.valid, true); assert.equal(m.preSysMedian, 12000); assert.equal(m.p10Sys, 8955); assert.equal(m.sysCost, 12000 - 8955);
  assert.equal(m.procCost, 824.5);                       // median of 800..849
  assert.equal(m.wsMax, 849); assert.equal(m.privMax, 949); assert.equal(m.minAvail, 8951);
  assert.ok(Number.isFinite(m.freeDrop)); assert.ok(Number.isFinite(m.readsP90)); assert.ok(Number.isFinite(m.pagesInP90)); assert.equal(m.modMedian, 20);
});
test('free-only drop is reported beside the sys cost (standby relabelling shows as a gap)', () => {
  const r = mkRows({}); r.rows.forEach((x) => { if (x.t >= r.firstStart) { x.freeMB = 100; x.standbyMB = x.sysMB - 100; } else { x.freeMB = 6000; x.standbyMB = 6000; } });
  const m = R.ramMetrics(r); assert.ok(m.freeDrop > m.sysCost + 1000);
});
test('PREREG-amend1: a window with < 50% of the expected samples makes the metric INVALID; exactly 50% is valid', () => {
  const E = R.ramMetrics(mkRows({})); const pe = E.preExpected, we = E.winExpected;
  const preOkMax = pe - Math.ceil(0.5 * pe), winOkMax = 50 - Math.ceil(0.5 * we);   // mkRows writes 50 window rows
  assert.equal(R.ramMetrics(mkRows({ skipPre: preOkMax })).valid, true);
  const bad = R.ramMetrics(mkRows({ skipPre: preOkMax + 1 })); assert.equal(bad.valid, false); assert.match(bad.reasons.join(' '), /pre/); assert.equal(bad.sysCost, null);
  assert.equal(R.ramMetrics(mkRows({ skipWin: winOkMax })).valid, true); assert.equal(R.ramMetrics(mkRows({ skipWin: winOkMax + 1 })).valid, false);
});
test('rows with a null available/sys value do not count as samples', () => {
  const x = mkRows({}); const pe = R.ramMetrics(x).preExpected; let n = 0;
  for (const r of x.rows) { if (n > pe - Math.ceil(0.5 * pe)) break; if (r.t < x.spawnAt) { r.sysMB = null; n++; } }
  assert.equal(R.ramMetrics(x).valid, false);
});
test('per-run S3 summary: private growth start->end and page reads p90 (reported, not deciding)', () => {
  const s = R.ramRunSummary(mkRows({})); assert.equal(s.privGrowth, 49); assert.ok(s.sysCost > 0); assert.ok(Number.isFinite(s.readsP90));
});
test('pressure leg validity: >= 80% of request-window samples with Available <= 3,584 MB (edge 80% valid, 79% not)', () => {
  const mk = (nLow, n) => { const rows = Array.from({ length: n }, (_, i) => ({ t: 1000 + i * 2000, availMB: i < nLow ? 3000 : 5000 })); return { rows, firstStart: 1000, lastEnd: 1000 + n * 2000 }; };
  assert.equal(R.pressureValid(mk(40, 50)).valid, true); assert.equal(R.pressureValid(mk(39, 50)).valid, false);
  const at = { rows: [{ t: 1, availMB: 3584 }], firstStart: 0, lastEnd: 10 }; assert.equal(R.pressureValid(at).valid, true);
  assert.equal(R.pressureValid({ rows: [{ t: 1, availMB: 3585 }], firstStart: 0, lastEnd: 10 }).valid, false);
});

// ---- no regression (paired rules) ----
const fw = (v) => Array.from({ length: 20 }, () => v);
const unit = (o = {}) => ({ status: 'DONE', allOk: true, fw: fw(1000), tpsMean: 70, loadMs: 8000, onGpu: true, ramValid: true, cacheHit: 10, sysCost: 8000, procCost: 12000, ...o });
const withDiff = (base, d, n) => base.map((x, i) => (i < n ? x + d : x));   // n of the 20 ids shifted by d
test('paired median diff bar: max(0.15 x p50_ref, 100): edge passes, +1 fails; the shift must move the MEDIAN (11 of 20 ids)', () => {
  const ref = unit();
  assert.equal(R.noRegression(unit({ fw: withDiff(fw(1000), 150, 11) }), ref).pass, true);
  const f = R.noRegression(unit({ fw: withDiff(fw(1000), 151, 11) }), ref); assert.equal(f.pass, false); assert.match(f.fails.join(), /paired/);
});
test('paired median diff: a tail move of 9 ids does NOT move the median (the p50 statistic would swing); the tail rule catches big ones', () => {
  const ref = unit(); assert.equal(R.noRegression(unit({ fw: withDiff(fw(1000), 500, 9) }), ref).pass, true);
});
test('paired median floor: p50_ref 400 -> limit 100 ms (floor), edge passes, +1 fails', () => {
  const ref = unit({ fw: fw(400) });
  assert.equal(R.noRegression(unit({ fw: withDiff(fw(400), 100, 11) }), ref).pass, true); assert.equal(R.noRegression(unit({ fw: withDiff(fw(400), 101, 11) }), ref).pass, false);
});
test('tail rule: max first word <= max(1.5 x max_ref, max_ref + 1,000) (edge passes, +1 fails)', () => {
  const ref = unit({ fw: [...fw(1000).slice(0, 19), 3000] });   // max_ref 3000 -> limit max(4500, 4000) = 4500
  assert.equal(R.noRegression(unit({ fw: [...fw(1000).slice(0, 19), 4500] }), ref).pass, true);
  const f = R.noRegression(unit({ fw: [...fw(1000).slice(0, 19), 4501] }), ref); assert.equal(f.pass, false); assert.match(f.fails.join(), /max first word/);
  const ref2 = unit({ fw: [...fw(1000).slice(0, 19), 1200] });   // max_ref 1200 -> limit max(1800, 2200) = 2200
  assert.equal(R.noRegression(unit({ fw: [...fw(1000).slice(0, 19), 2200] }), ref2).pass, true); assert.equal(R.noRegression(unit({ fw: [...fw(1000).slice(0, 19), 2201] }), ref2).pass, false);
});
test('tail rule: never above 8,333 ms (absolute cap beats the relative limit)', () => {
  const ref = unit({ fw: [...fw(1000).slice(0, 19), 7000] });   // relative limit 10,500
  assert.equal(R.noRegression(unit({ fw: [...fw(1000).slice(0, 19), 8333] }), ref).pass, true); assert.equal(R.noRegression(unit({ fw: [...fw(1000).slice(0, 19), 8334] }), ref).pass, false);
});
test('cache-hit share must be within 2 requests of the reference (2 passes, 3 fails)', () => {
  assert.equal(R.noRegression(unit({ cacheHit: 8 }), unit()).pass, true); assert.equal(R.noRegression(unit({ cacheHit: 12 }), unit()).pass, true);
  const f = R.noRegression(unit({ cacheHit: 7 }), unit()); assert.equal(f.pass, false); assert.match(f.fails.join(), /cache-hit/);
});
test('mean tok/s bar: >= 0.95 x ref (edge passes, just under fails)', () => {
  assert.equal(R.noRegression(unit({ tpsMean: 66.5 }), unit()).pass, true); assert.equal(R.noRegression(unit({ tpsMean: 66.49 }), unit()).pass, false);
});
test('load bar relative: <= min(60,000, max(1.5 x ref, ref + 5,000)) (ref 8,000 -> 13,000; ref 50,000 -> 60,000)', () => {
  assert.equal(R.noRegression(unit({ loadMs: 13000 }), unit()).pass, true); assert.equal(R.noRegression(unit({ loadMs: 13001 }), unit()).pass, false);
  const ref = unit({ loadMs: 50000 }); assert.equal(R.noRegression(unit({ loadMs: 60000 }), ref).pass, true); assert.equal(R.noRegression(unit({ loadMs: 60001 }), ref).pass, false);
});
test('20/20 ok, onGpu and a valid RAM metric are each required; skipRam (S1-P) ignores only the RAM metric', () => {
  assert.equal(R.noRegression(unit({ allOk: false }), unit()).pass, false); assert.equal(R.noRegression(unit({ onGpu: false }), unit()).pass, false);
  assert.equal(R.noRegression(unit({ ramValid: false }), unit()).pass, false); assert.equal(R.noRegression(unit({ ramValid: false }), unit(), { skipRam: true }).pass, true);
});
test('a first word of +Infinity on one id (guard fire) is a tail failure, not a NaN pass; Infinity on both sides is a zero diff', () => {
  const ref = unit({ fw: [...fw(1000).slice(0, 19), Infinity] });
  assert.equal(R.noRegression(unit({ fw: [...fw(1000).slice(0, 19), Infinity] }), ref).pass, false);   // max Infinity > cap
  assert.equal(R.noRegression(unit({ fw: [...fw(1000).slice(0, 19), 1900] }), unit()).pass, true);
});

// ---- selection ----
test('selection: R1 chosen when sys AND proc cost are each exactly 2,048 MB below min(R0, R0b) (pass edge); 2,047 (fail edge)', () => {
  const r0 = unit({ sysCost: 8000, procCost: 12000 }), r0b = unit({ sysCost: 8200, procCost: 12100 });
  assert.equal(R.selectFlags({ R0: r0, R0b: r0b, R1: unit({ sysCost: 5952, procCost: 9952 }) }).chosen, 'R1');
  assert.equal(R.selectFlags({ R0: r0, R0b: r0b, R1: unit({ sysCost: 5953, procCost: 9952 }) }).chosen, 'R0');   // sys 2,047 below
  assert.equal(R.selectFlags({ R0: r0, R0b: r0b, R1: unit({ sysCost: 5952, procCost: 9953 }) }).chosen, 'R0');   // proc 2,047 below
});
test('selection: the bar is against min(R0, R0b), not the mean or the first', () => {
  const r0 = unit({ sysCost: 9000, procCost: 12000 }), r0b = unit({ sysCost: 8200, procCost: 12000 });
  assert.equal(R.selectFlags({ R0: r0, R0b: r0b, R1: unit({ sysCost: 6152, procCost: 9000 }) }).chosen, 'R1');
  assert.equal(R.selectFlags({ R0: r0, R0b: r0b, R1: unit({ sysCost: 6153, procCost: 9000 }) }).chosen, 'R0');
});
test('selection: R1 must pass no-regression against BOTH R0 and R0b', () => {
  const r0 = unit(), r0b = unit({ tpsMean: 80 }); // R1 70 tok/s is < 0.95 x 80 = 76
  assert.equal(R.selectFlags({ R0: r0, R0b: r0b, R1: unit({ sysCost: 0, procCost: 0 }) }).chosen, 'R0');
});
test('selection: R2 replaces R1 only when each of its costs is 2,048 MB below F* (R1) too', () => {
  const r0 = unit({ sysCost: 8000, procCost: 12000 }), r0b = unit({ sysCost: 8000, procCost: 12000 }), r1 = unit({ sysCost: 5000, procCost: 9000 });
  assert.equal(R.selectFlags({ R0: r0, R0b: r0b, R1: r1, R2: unit({ sysCost: 2952, procCost: 6952 }) }).chosen, 'R2');
  assert.equal(R.selectFlags({ R0: r0, R0b: r0b, R1: r1, R2: unit({ sysCost: 2953, procCost: 6952 }) }).chosen, 'R1');
  assert.equal(R.selectFlags({ R0: r0, R0b: r0b, R1: r1, R2: unit({ sysCost: 2952, procCost: 6953 }) }).chosen, 'R1');
});
test('selection: R1 failing no-regression is skipped, R2 is then compared with min(R0, R0b)', () => {
  const r = R.selectFlags({ R0: unit(), R0b: unit(), R1: unit({ tpsMean: 60, sysCost: 0, procCost: 0 }), R2: unit({ sysCost: 5952, procCost: 9952 }) });
  assert.equal(r.chosen, 'R2'); assert.equal(r.concernOpen, false);
});
test('selection: R0 vs R0b sys costs > 1,024 MB apart = UNSTABLE: F* = R0 and the concern stays open (1,024 apart is stable)', () => {
  const r = R.selectFlags({ R0: unit({ sysCost: 8000 }), R0b: unit({ sysCost: 9025 }), R1: unit({ sysCost: 0, procCost: 0 }) });
  assert.equal(r.unstable, true); assert.equal(r.chosen, 'R0'); assert.equal(r.concernOpen, true);
  assert.equal(R.selectFlags({ R0: unit({ sysCost: 8000 }), R0b: unit({ sysCost: 9024 }), R1: unit({ sysCost: 0, procCost: 0 }) }).unstable, false);
});
test('selection: R0 or R0b not 20/20 ok = UNSTABLE (rev1.1)', () => {
  assert.equal(R.selectFlags({ R0: unit({ allOk: false }), R0b: unit(), R1: unit({ sysCost: 0, procCost: 0 }) }).unstable, true);
  assert.equal(R.selectFlags({ R0: unit(), R0b: unit({ allOk: false }), R1: unit({ sysCost: 0, procCost: 0 }) }).chosen, 'R0');
});
test('S1-P absolute caps: 20/20 ok and max first word <= 8,333 (edge)', () => {
  assert.equal(R.absoluteCaps(unit({ fw: [...fw(1000).slice(0, 19), 8333] })).pass, true); assert.equal(R.absoluteCaps(unit({ fw: [...fw(1000).slice(0, 19), 8334] })).pass, false); assert.equal(R.absoluteCaps(unit({ allOk: false })).pass, false);
});
test('R0-P availability report: Available p50 and share of samples < 2,560 MB', () => {
  const rows = [1000, 2000, 3000, 4000].map((a, i) => ({ t: i, availMB: a })); const r = R.availReport({ rows, firstStart: 0, lastEnd: 10 });
  assert.equal(r.availP50, 2000); assert.equal(r.shareBelow2560, 0.5);
});
test('selection: R0 or R0b missing / INCONCLUSIVE / RAM-invalid = UNSTABLE, F* = R0', () => {
  assert.equal(R.selectFlags({ R0: { status: 'INCONCLUSIVE' }, R0b: unit(), R1: unit({ sysCost: 0, procCost: 0 }) }).unstable, true);
  assert.equal(R.selectFlags({ R0: unit(), R0b: { status: 'INCONCLUSIVE' }, R1: unit({ sysCost: 0, procCost: 0 }) }).chosen, 'R0');
  assert.equal(R.selectFlags({ R0: unit({ ramValid: false }), R0b: unit(), R1: unit({ sysCost: 0, procCost: 0 }) }).unstable, true);
});
test('selection: an INCONCLUSIVE R1 is excluded, R2 still considered; none qualifies -> R0 + concern open', () => {
  const r = R.selectFlags({ R0: unit(), R0b: unit(), R1: { status: 'INCONCLUSIVE' }, R2: unit({ sysCost: 5952, procCost: 9952 }) });
  assert.equal(r.chosen, 'R2'); assert.deepEqual(r.excluded, ['R1']);
  const n = R.selectFlags({ R0: unit(), R0b: unit(), R1: unit({ loadMs: 70000 }), R2: unit({ allOk: false }) }); assert.equal(n.chosen, 'R0'); assert.equal(n.concernOpen, true);
});
test('thresholds come from config.mjs, not literals', () => {
  assert.equal(C.S1.ramGainMB, 2048); assert.equal(C.S1.unstableMB, 1024); assert.equal(C.S1.cacheHitTokens, 4000); assert.deepEqual(C.S1_ORDER, ['R0', 'R1', 'R2', 'R0b']);
});

// ---- sampler line parsing (calibrated on the live machine 2026-12-09) ----
test('typeperf CSV lines parse (8 counters, bytes -> MB, standby = three counters); header and footer are ignored', () => {
  assert.equal(R.parseTypeperfLine('"(PDH-CSV 4.0)","\\\\MSI-SOTKA\\Memory\\Available MBytes"'), null);
  const v = R.parseTypeperfLine('"12/09/2026 05:34:51.652","15305.000000","4062470144.000000","7663292416.000000","4168577024.000000","154812416.000000","245944320.000000","0.996130","0.996130"');
  assert.equal(v.availMB, 15305); assert.equal(Math.round(v.freeMB), 3874); assert.equal(Math.round(v.standbyMB), 7308 + 3975 + 148); assert.ok(Math.abs(v.freeMB + v.standbyMB - 15305) <= 1);   // live: free + standby = Available
  assert.equal(R.parseTypeperfLine('Exiting, please wait...'), null); assert.equal(R.parseTypeperfLine('"t","-1.#IND","1","1","1","1","1","1","1"'), null);
});
test('process line "ws,priv" parses', () => { assert.deepEqual(R.parseProcLine('891,1020'), { wsMB: 891, privMB: 1020 }); assert.equal(R.parseProcLine('garbage'), null); });
test('the tick builder gives null for a stream silent longer than staleMs', () => {
  const row = R.makeRow({ now: 100000, avail: { v: { availMB: 5, freeMB: 2, standbyMB: 3, modMB: 1, pageReads: 1, pagesIn: 1 }, t: 99000 }, proc: { v: { wsMB: 1, privMB: 2 }, t: 90000 } }, 6000);
  assert.equal(row.availMB, 5); assert.equal(row.sysMB, 5); assert.equal(row.wsMB, null); assert.equal(row.privMB, null);
});
