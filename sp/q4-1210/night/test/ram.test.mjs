// Step 1 sampling parsers and the per-unit derived numbers (PREREG 1.2) and the hog-calibration reading (1.3).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTypeperfLine, parseProcLine, parseSmiLine4, makeRow, unitMetrics, calibrationReading, COUNTERS, procPs } from '../ram.mjs';
import { HOG } from '../config.mjs';

const MB = 1048576;
test('ram: the typeperf line has the 7 PREREG counters; a short, non-numeric or malformed line is null', () => {
  assert.equal(COUNTERS.length, 7);
  for (const c of ['Available MBytes', '% Committed Bytes In Use', 'Committed Bytes', 'Commit Limit', 'Paging File(_Total)\\% Usage', 'Page Reads/sec', 'Pages Input/sec']) assert.ok(COUNTERS.some((x) => x.endsWith(c)), c);
  const v = parseTypeperfLine(`"12/10/2026 09:00:00.000","9000","41.5","${30000 * MB}","${60000 * MB}","3.2","12.5","7"`);
  assert.deepEqual(v, { availMB: 9000, commitPct: 41.5, committedMB: 30000, commitLimitMB: 60000, pagingPct: 3.2, pageReads: 12.5, pagesIn: 7 });
  assert.equal(parseTypeperfLine('"t","1","2"'), null); assert.equal(parseTypeperfLine('"t","a","b","c","d","e","f","g"'), null); assert.equal(parseTypeperfLine('garbage'), null);
  assert.equal(parseTypeperfLine('"t"," ","1","1","1","1","1","1"'), null);
});
test('ram: process line = llama ws, llama private, then the Natively / Chrome / Claude group private MB; GPU line = used, total, temp', () => {
  assert.deepEqual(parseProcLine('11,16000,900,3000,1500'), { llamaWsMB: 11, llamaPrivMB: 16000, nativelyMB: 900, chromeMB: 3000, claudeMB: 1500 }); assert.equal(parseProcLine('1,2'), null);
  assert.deepEqual(parseSmiLine4('2026/12/10 09:00:00.000, 14000, 16376, 61'), { memMB: 14000, totalMB: 16376, tempC: 61 }); assert.equal(parseSmiLine4('a,b,c,d'), null); assert.equal(parseSmiLine4('1,2,3'), null);
});
test('ram: a row takes the latest value of each stream; a stream silent > 6 s gives nulls for that tick (not a stale number)', () => {
  const avail = { v: { availMB: 5000, commitPct: 50, committedMB: 30000, commitLimitMB: 60000, pagingPct: 1, pageReads: 2, pagesIn: 3 }, t: 100000 }, proc = { v: { llamaWsMB: 1, llamaPrivMB: 2, nativelyMB: 3, chromeMB: 4, claudeMB: 5 }, t: 100000 };
  const r = makeRow({ now: 101000, avail, proc, gpu: { memMB: 100, totalMB: 200, t: 100500 } }); assert.equal(r.headroomMB, 30000); assert.equal(r.llamaPrivMB, 2); assert.equal(r.gpuUsedMB, 100);
  const s = makeRow({ now: 110000, avail, proc, gpu: null }); assert.equal(s.availMB, null); assert.equal(s.headroomMB, null); assert.equal(s.llamaPrivMB, null); assert.equal(s.gpuUsedMB, null);
});
const rowsAt = (t0, n, f) => Array.from({ length: n }, (_, i) => ({ t: t0 + i * 2000, availMB: 8000, commitPct: 50, committedMB: 30000, commitLimitMB: 60000, headroomMB: 30000, pagingPct: 1, pageReads: 10, pagesIn: 1, llamaPrivMB: 16000, gpuUsedMB: 14000, gpuTotalMB: 16376, ...f(i) }));
test('ram: unit metrics: Available min / p10 / p50 and commit headroom min / p10 over the loaded phase (spawn on), % committed max, VRAM headroom', () => {
  const from = 0, spawnAt = 120000, end = 120000 + 200000;
  const rows = rowsAt(0, 161, (i) => ({ availMB: i < 60 ? 12000 : 9000 - (i % 10) * 100, headroomMB: i < 60 ? 40000 : 20000 - (i % 10) * 500, commitPct: i === 100 ? 88.8 : 50, gpuUsedMB: i === 90 ? 15000 : 14000 }));
  const m = unitMetrics({ rows, from, spawnAt, end });
  assert.equal(m.valid, true); assert.equal(m.availMin, 8100); assert.equal(m.availP10, 8200); assert.ok(m.availP50 >= 8500 && m.availP50 <= 8700); assert.equal(m.headroomMin, 15500); assert.equal(m.commitPctMax, 88.8);
  assert.equal(m.gpuPeakMB, 15000); assert.equal(m.vramHeadroomMB, 16376 - 15000);
  assert.ok(m.availMin >= 8100, 'pre-spawn baseline rows are excluded from min');
});
test('ram: < 50% of the expected samples with Available and commit numbers = RAM metrics INVALID (exactly 50% is valid)', () => {
  const end = 100000, mk = (n) => rowsAt(0, n, () => ({})).slice(0, n);
  assert.equal(unitMetrics({ rows: mk(24), from: 0, spawnAt: 20000, end }).valid, false); assert.equal(unitMetrics({ rows: mk(25), from: 0, spawnAt: 20000, end }).valid, true);
  const holes = rowsAt(0, 50, (i) => (i % 2 ? { availMB: null, headroomMB: null } : {}));   // 25 of 50 usable = exactly 50%
  assert.equal(unitMetrics({ rows: holes, from: 0, spawnAt: 20000, end }).valid, true);
  const fewer = unitMetrics({ rows: rowsAt(0, 50, (i) => (i < 30 ? { commitPct: null } : {})), from: 0, spawnAt: 20000, end }); assert.equal(fewer.valid, false); assert.match(fewer.reasons[0], /of 50 samples/);
});
test('ram: pagefile growth = max allocated - first allocated (from the 60-s probes); page reads p50 / p90; llama private at 5-min marks', () => {
  const rows = rowsAt(0, 700, (i) => ({ pageReads: i, llamaPrivMB: 1000 + i }));
  const m = unitMetrics({ rows, from: 0, spawnAt: 0, end: 1398000, minutes: [{ pagefile: { allocMB: 16000 } }, { pagefile: { allocMB: 16000 } }, { pagefile: { allocMB: 24576 } }, { pagefile: { allocMB: 20000 } }] });
  assert.equal(m.pagefileGrowthMB, 8576); assert.equal(m.pagefileStartMB, 16000); assert.equal(m.pagefileMaxMB, 24576);
  assert.equal(m.readsP50, 349); assert.equal(m.readsP90, 629); assert.equal(m.llamaPrivStartMB, 1000); assert.equal(m.llamaPrivEveryFiveMin[0], 1150); assert.equal(m.llamaPrivEndMB, 1699);
  assert.equal(unitMetrics({ rows, from: 0, spawnAt: 0, end: 1398000 }).pagefileGrowthMB, null);
});
test('ram: hog calibration (1.3): valid only if Committed rose >= 1,800 AND Available fell < 300 (medians of the 10 s before and the last 10 s); each edge', () => {
  const c = HOG.calibrate, mk = (rise, fall) => ({ rows: [...rowsAt(0, 5, () => ({ committedMB: 30000, availMB: 9000 })), ...rowsAt(40000, 16, (i) => ({ committedMB: 30000 + rise, availMB: 9000 - fall }))], hogStart: 10000, hogEnd: 70000 });
  assert.equal(calibrationReading(mk(2048, 100), c).valid, true);
  assert.equal(calibrationReading(mk(1800, 299), c).valid, true);
  assert.equal(calibrationReading(mk(1799, 100), c).valid, false);
  assert.equal(calibrationReading(mk(2048, 300), c).valid, false);   // the hog touched its pages: RAM fell with the commit
  const r = calibrationReading(mk(2048, 100), c); assert.equal(r.commitRiseMB, 2048); assert.equal(r.availFallMB, 100);
  assert.equal(calibrationReading({ rows: [], hogStart: 1, hogEnd: 2 }, c).valid, false);
});
test('ram: the process-memory loop ends with its parent and never prints a command line', () => { const s = procPs(1234); assert.match(s, /Get-Process -Id 1234/); assert.equal(/CommandLine/i.test(s), false); });
