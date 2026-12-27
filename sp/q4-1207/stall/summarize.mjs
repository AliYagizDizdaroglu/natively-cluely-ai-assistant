// Merges results-run1.json (V0,V3; V1/V2 there failed on flag names) + results2.json (V1,V2,V4) into results.json and prints per-load tables.
import fs from 'node:fs';
import { percentile } from './lib.mjs';
const r1 = JSON.parse(fs.readFileSync('results-run1.json', 'utf8')), r2 = JSON.parse(fs.readFileSync('results2.json', 'utf8'));
const loads = [...r1.loads.map((l) => ({ ...l, run: 1 })), ...r2.loads.map((l) => ({ ...l, run: 2 }))].filter((l) => l.ok);
const failedFlagLoads = r1.loads.filter((l) => !l.ok).length;
const mb = (x) => Math.round(x / 1048576);
const rows = [];
for (const v of ['V0', 'V1', 'V2', 'V3', 'V4']) {
  const L = loads.filter((l) => l.variant === v);
  const first = L.map((l) => l.requests[0].firstTokenMs);
  const firstUncached = L.map((l) => l.requests[0]).filter((r) => r.cachedTokens === 0 || r.promptTokens > 4000);
  const later = L.flatMap((l) => l.requests.slice(1));
  const laterBig = later.filter((r) => r.promptTokens > 4000).map((r) => r.firstTokenMs), laterSmall = later.filter((r) => r.promptTokens <= 4000).map((r) => r.firstTokenMs);
  rows.push({
    v, n: L.length, first, firstP50: percentile(first, 50), firstMax: Math.max(...first),
    laterP50: percentile(later.map((r) => r.firstTokenMs), 50), laterBigP50: percentile(laterBig, 50), laterBigN: laterBig.length, laterSmallP50: percentile(laterSmall, 50),
    warmMs: L.map((l) => l.warm.firstTokenMs), warmP50: percentile(L.map((l) => l.warm.firstTokenMs), 50),
    loadMs: L.map((l) => l.loadMs), loadP50: percentile(L.map((l) => l.loadMs), 50),
    wsAfterLoadMB: L.map((l) => mb(l.afterLoad.ws)), wsAfterFirstMB: L.map((l) => mb(l.requests[0].after.ws)),
    faults1: L.map((l) => l.requests[0].pageFaultsDelta), faults1P50: percentile(L.map((l) => l.requests[0].pageFaultsDelta), 50),
    pagesIn1: L.map((l) => l.requests[0].pagesInputDelta), faultsLaterP50: percentile(L.flatMap((l) => l.requests.slice(1).map((r) => r.pageFaultsDelta)), 50),
    gpuRise: L.map((l) => l.gpuRiseMB), freeBefore: L.map((l) => l.freeRamBeforeMB), freeAfterFirst: L.map((l) => Math.round(l.requests[0].after.sysFreeMB)),
    tokps: percentile(L.flatMap((l) => l.requests.map((r) => r.tokPerSec)), 50),
    retried: L.flatMap((l) => l.requests).filter((r) => r.retried).length,
    errors: L.flatMap((l) => l.requests).filter((r) => r.status !== 'ok').length,
    firstPrompt: L.map((l) => `${l.requests[0].promptTokens}/${l.requests[0].cachedTokens}/${l.requests[0].promptMs}`),
  });
}
fs.writeFileSync('results.json', JSON.stringify({ meta: { run1: r1.meta, run2: r2.meta, note: `run 1 scheduled V1/V2 with --no-mmap/--mlock, which b13016 rejects (exit 1, ${failedFlagLoads} loads dropped); run 2 re-ran V1,V2 with -lm none / -lm mmap+mlock plus V4 -lzm off`, firstEverLoad: 'results-run1 load 1 (V0)' }, rows, loads }, null, 1));
console.log(JSON.stringify(rows, null, 0).replace(/\},\{/g, '},\n{'));
console.log('--- per-load (variant,run,loadMs,warmMs,first/promptMs/cached/ptok,faults1,pagesIn1,wsAfterLoad,wsAfterFirst,freeBefore,freeAfterFirst,later ttft)');
for (const l of loads) { const q = l.requests[0]; console.log([l.variant, l.run + '#' + l.loadIndex, l.loadMs, l.warm.firstTokenMs, q.firstTokenMs, q.promptMs, q.cachedTokens, q.promptTokens, q.pageFaultsDelta, q.pagesInputDelta, mb(l.afterLoad.ws), mb(q.after.ws), l.freeRamBeforeMB, Math.round(q.after.sysFreeMB), l.requests.slice(1).map((r) => `${r.firstTokenMs}(${r.promptTokens}/${r.cachedTokens})`).join(' ')].join(',')); }
